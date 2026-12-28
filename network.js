import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { HttpsProxyAgent } from "https-proxy-agent";
import { SocksProxyAgent } from "socks-proxy-agent";

export class CheckError extends Error {}

export function parseProxy(value) {
  const input = typeof value === "string" ? value.trim() : "";
  if (/[\r\n]/.test(input)) throw new CheckError("oneProxy");
  if (!input) throw new CheckError("needProxy");
  const scheme = input.match(/^([a-z][\w+.-]*):\/\//i);
  const protocol = scheme ? scheme[1].toLowerCase() : "http";
  if (!["http","https","socks5","socks5h"].includes(protocol)) throw new CheckError("proxyScheme");
  const address = input.slice(scheme?.[0].length || 0).replace(/\/$/, "");
  const target = /^(\[[\da-f:.]+\]|[a-z\d.-]+):(\d{1,5})$/i;
  const at = address.lastIndexOf("@");
  let hostPort = address, credentials;
  if (at >= 0 && target.test(address.slice(at + 1)) && !/^(?:\d{1,3}\.){3}\d{1,3}:\d+@/.test(address)) {
    hostPort = address.slice(at + 1);
    credentials = address.slice(0, at);
  } else {
    const suffix = address.match(/^(\[[\da-f:.]+\]:\d+|[a-z\d.-]+:\d+)[:@](.*)$/i);
    if (suffix) [,hostPort,credentials] = suffix;
  }
  const match = target.exec(hostPort);
  if (!match) throw new CheckError("proxyFormat");
  const port = Number(match[2]);
  if (port < 1 || port > 65535) throw new CheckError("proxyPort");
  let host;
  try { host = new URL("http://" + match[1]).hostname; }
  catch { throw new CheckError("proxyFormat"); }
  // URL parsing can expand shorthand such as 127.1 to a different address.
  if (isIP(host) === 4 && match[1] !== host) throw new CheckError("invalidIp");
  let auth = "";
  if (credentials !== undefined) {
    const colon = credentials.indexOf(":");
    if (colon < 1 || colon === credentials.length - 1) throw new CheckError("proxyAuth");
    const encode = part => {
      try { return encodeURIComponent(decodeURIComponent(part)); }
      catch { return encodeURIComponent(part); }
    };
    auth = encode(credentials.slice(0, colon)) + ":" + encode(credentials.slice(colon + 1)) + "@";
  }
  return new URL(protocol + "://" + auth + host + ":" + port);
}

export function canonicalIp(value) {
  if (isIP(value) === 4) return value;
  if (isIP(value) === 6 && !value.includes("%")) {
    return new URL("http://[" + value + "]").hostname.slice(1, -1);
  }
  return null;
}

// Scope each agent to one outbound request, including the proxy handshake.
// agent:false also keeps direct mode independent of global proxy settings.
function agentFor(proxy, signal, timeout) {
  if (!proxy) return false;
  if (proxy.protocol === "socks5:" || proxy.protocol === "socks5h:") {
    return new SocksProxyAgent(proxy, {timeout, socketOptions:{signal}});
  }
  return new HttpsProxyAgent(proxy, {timeout, signal});
}

export async function request(url, {proxy, signal, headers, payload, timeout, maxBytes = 1024 * 1024}) {
  const deadline = AbortSignal.timeout(timeout);
  const cancel = AbortSignal.any([signal, deadline]);
  cancel.throwIfAborted();
  const agent = agentFor(proxy, cancel, timeout);
  const transport = url.protocol === "https:" ? https : http;
  const body = payload ? JSON.stringify(payload) : undefined;
  const options = {
    agent, signal:cancel, method:body ? "POST" : "GET",
    headers:{
      "User-Agent":"RateCheck/1.0",
      "Cache-Control":"no-store",
      ...headers,
      ...(body && {"Content-Type":"application/json", "Content-Length":Buffer.byteLength(body)})
    }
  };
  try {
    // Node's HTTP client does not follow redirects. Never forward keys to a new location.
    const response = await new Promise((resolve, reject) => {
      const req = transport.request(url, options, resolve);
      req.on("error", reject);
      req.end(body);
    });
    if (proxy && response.statusCode === 407) {
      response.destroy();
      throw new CheckError("proxyRejected");
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of response) {
      length += chunk.length;
      if (length > maxBytes) throw new CheckError("responseTooLarge");
      chunks.push(chunk);
    }
    return {
      status:response.statusCode,
      ok:response.statusCode >= 200 && response.statusCode < 300,
      headers:new Headers(response.headers),
      text:Buffer.concat(chunks).toString("utf8")
    };
  } catch (err) {
    if (deadline.aborted) throw new CheckError("timeout");
    throw err;
  } finally {
    if (agent) agent.destroy();
  }
}
