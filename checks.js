import { CheckError, canonicalIp, parseProxy, request } from "./network.js";
import { rateHeaders, azureLimits, singleHeader, numericHeader } from "./limits.js";

function azureConfig(input) {
  const {type, models} = input;
  if (!["openai", "anthropic"].includes(type)) throw new CheckError("invalidRequest");
  if (!Array.isArray(models) || !models.length ||
      models.some(name => typeof name !== "string" || !name.trim() || name === "." || name === "..")) {
    throw new CheckError("needModel");
  }
  let url;
  try { url = new URL(input.endpoint); }
  catch { throw new CheckError("invalidUrl"); }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new CheckError("invalidUrl");
  }
  const apiVersion = url.searchParams.get("api-version") || "";
  if (url.search && (url.searchParams.size !== 1 || !/^[\w.-]+$/.test(apiVersion))) {
    throw new CheckError("invalidQuery");
  }
  // Accept resource roots or full Azure deployment URLs without changing the supplied host.
  const path = url.pathname.replace(/\/+$/, "")
    .replace(/\/(?:chat\/completions|messages)$/i, "")
    .replace(/\/(?:openai(?:\/v1|\/deployments\/[^/]+)?|anthropic(?:\/v1)?|v1)$/i, "");
  const key = typeof input.key === "string" ? input.key.trim() : "";
  if (!/^[\x21-\x7e]+$/.test(key)) throw new CheckError("needKey");
  return {type, endpoint:url.origin + path, apiVersion, key, models};
}

export function validate(input, ipOnly) {
  if (!input || typeof input !== "object") throw new CheckError("invalidRequest");
  const azure = ipOnly ? null : azureConfig(input);
  if (!ipOnly && input.noProxy === true && !input.proxy) return {azure, proxy:null};
  if (input.noProxy === true) throw new CheckError("invalidRequest");
  const proxy = parseProxy(input.proxy);
  const proxyIp = canonicalIp(proxy.hostname.replace(/^\[|\]$/g, ""));
  return {proxy, proxyIp, azure};
}

async function verifyExitIp({proxy, proxyIp}, signal) {
  let response;
  try {
    response = await request(new URL("https://api.ip.sb/ip/"), {
      proxy, signal, timeout:12000, maxBytes:1024, headers:{Accept:"text/plain"}
    });
  } catch (err) {
    if (err instanceof CheckError && err.message === "proxyRejected") throw err;
    throw new CheckError(err.message === "timeout" ? "checkTimeout" : "checkFailed");
  }
  const actualIp = canonicalIp(response.text.trim());
  if (!response.ok || !actualIp) throw new CheckError("checkFailed");
  return {proxyIp, actualIp, matched:actualIp === proxyIp};
}

async function checkModel({type, endpoint, key, apiVersion}, model, proxy, signal) {
  const sendRequest = (url, headers, payload) =>
    request(new URL(url), {proxy, signal, timeout:60000, headers, payload});
  const claude = type === "anthropic";
  const messages = [{role:"user", content:"Reply with: OK"}];
  let response;
  if (claude) {
    const headers = {"x-api-key":key, "anthropic-version":"2023-06-01"};
    response = await sendRequest(endpoint + "/anthropic/v1/messages", headers,
      {model, messages, max_tokens:20});
  } else {
    const headers = {"api-key":key};
    const body = {messages, max_completion_tokens:20};
    response = await sendRequest(endpoint + "/openai/v1/chat/completions", headers, {...body, model});
    if ([400,404,405].includes(response.status)) {
      const path = "/openai/deployments/" + encodeURIComponent(model) + "/chat/completions";
      response = await sendRequest(endpoint + path + "?api-version=" + (apiVersion || "2024-10-21"), headers, body);
    }
  }
  // Azure returns the configured limits on the response, including some HTTP 429 responses.
  const h = response.headers;
  const azure = azureLimits(h, key);
  const clean = value => String(value ?? "").replaceAll(key, "***").slice(0, 200);
  if (azure.rateKey) azure.rateKey = clean(azure.rateKey);
  let data;
  try { data = JSON.parse(response.text); } catch { /* Some errors have no JSON body. */ }
  let reply;
  if (claude) {
    if (Array.isArray(data?.content) && (data.content.length || data.stop_reason === "max_tokens")) {
      reply = data.content.filter(block => block?.type === "text").map(block => block.text).join("\n");
    }
  } else if (data?.choices?.[0]?.message) {
    reply = data.choices[0].message.content ?? "";
  }
  const ok = response.ok && typeof reply === "string";
  const errorMessage = data?.error?.message || data?.message;
  return {
    ok, status:response.status, region:clean(singleHeader(h, "x-ms-region")), azure,
    tpm:azure.tpm ?? numericHeader(h, "anthropic-ratelimit-tokens-limit"),
    rpm:azure.rpm ?? numericHeader(h, "anthropic-ratelimit-requests-limit"),
    inputTpm:numericHeader(h, "anthropic-ratelimit-input-tokens-limit"),
    outputTpm:numericHeader(h, "anthropic-ratelimit-output-tokens-limit"),
    canPasteHeaders:(response.ok || response.status === 429) && Object.keys(rateHeaders).some(field => azure[field] == null),
    message:clean(ok ? reply : errorMessage),
    errorCode:!ok && !errorMessage ? "invalidReply" : null
  };
}

// Verify inside each batch, even if the user just ran a manual IP check.
// A failed check cannot reach the Azure loop or change the selected route.
export async function* runChecks(config, signal) {
  const {proxy, azure} = config;
  if (proxy) {
    const ip = await verifyExitIp(config, signal);
    yield {event:"ip", ...ip};
    if (!ip.matched || !azure) return;
  }
  let region;
  for (const model of azure.models) {
    signal.throwIfAborted();
    yield {event:"start"};
    const start = performance.now();
    let result;
    try {
      result = await checkModel(azure, model, proxy, signal);
    } catch (err) {
      signal.throwIfAborted();
      const code = err instanceof CheckError ? err.message : "networkFailed";
      result = {ok:false, errorCode:code};
    }
    if (azure.type === "openai") {
      if (result.region) region = result.region;
      result.region ||= region;
    }
    result.elapsed = Math.round(performance.now() - start) + " ms";
    yield {event:"result", result};
    if (proxy && !result.status) return;
  }
}
