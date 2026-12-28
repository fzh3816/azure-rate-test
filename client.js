import { rateHeaders, singleHeader, azureLimits } from "./limits.js";

const $ = id => document.getElementById(id);
const allowedHeaders = new Set([...Object.values(rateHeaders), "x-ms-region"]);
const providers = {
  openai: {
    defaults: ["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6-sol"],
    optional: ["gpt-6-astra", "gpt-5.6-sol", "gpt-5.5"]
  },
  anthropic: {
    defaults: [
      "claude-fable-5.2", "claude-fable-5.1",
      "claude-opus-5-6", "claude-opus-5-5",
      "claude-sonnet-5-6", "claude-sonnet-5-5", "claude-haiku-5-5"
    ],
    optional: []
  }
};

// Labels are kept separate from model names, credentials and provider responses.
const messages = {
  title: ["Azure 模型限额检测", "Azure Model Rate Limits"],
  connection: ["连接配置", "Connection"],
  provider: ["Azure 模型提供商", "Azure model provider"],
  endpoint: ["Azure 接口地址", "Azure endpoint URL"],
  endpointHint: ["https://资源名.services.ai.azure.com", "https://resource-name.services.ai.azure.com"],
  keyHint: ["输入 API 密钥", "Enter your API key"],
  proxy: ["代理地址", "Proxy address"],
  noProxy: ["无需代理", "No proxy"],
  skipCheck: ["Node.js 将直接请求 Azure，跳过出口 IP 核对。", "Node.js will connect directly to Azure without checking the exit IP."],
  proxyHint: ["IP:端口:账号:密码 或代理 URL", "IP:port:user:pass or proxy URL"],
  checkIp: ["检测 IP", "Check IP"],
  proxyHelp: ["支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H。通过代理访问 api.ip.sb，出口 IP 与代理地址中的 IP 一致后才请求 Azure。", "Supports HTTP, HTTPS, SOCKS5 and SOCKS5H. Azure checks start only when the exit IP reported by api.ip.sb matches the IP in the proxy address."],
  ipPending: ["出口 IP 待验证", "IP not checked"],
  checkingIp: ["正在核对出口 IP…", "Checking exit IP…"],
  ipMatched: ["出口 IP 匹配", "Exit IP matched"],
  proxyIp: ["代理 IP：{0}", "Proxy IP: {0}"],
  actualIp: ["实际出口：{0}", "Actual: {0}"],
  match: ["匹配", "Match"],
  mismatch: ["出口不匹配，未请求 Azure。", "Mismatch. Azure was not contacted."],
  noIp: ["无法核对域名。请在代理地址中使用 IP。", "Use an IP address instead of a hostname to verify the proxy."],
  ipFailed: ["出口 IP 验证失败", "IP check failed"],
  checkFailed: ["无法通过代理从 api.ip.sb 获取出口 IP。请检查代理地址、协议和认证信息。未请求 Azure。", "Could not reach api.ip.sb through the proxy or read a valid IP. Check the address, protocol and credentials. Azure was not contacted."],
  checkTimeout: ["通过代理检测出口 IP 超时（12 秒），未请求 Azure。", "The proxy IP check timed out after 12 seconds. Azure was not contacted."],
  proxyRejected: ["代理认证失败（407），请检查账号和密码。", "Proxy authentication failed (407). Check your username and password."],
  probeStopped: ["已取消 IP 核对，未发送模型请求。", "IP check cancelled. No model requests were sent."],
  needProxy: ["请输入代理地址及端口，或勾选「无需代理」。", "Enter the proxy address and port, or select “No proxy”."],
  invalidIp: ["请填写有效的 IP 地址。", "Enter a valid IP address."],
  oneProxy: ["一次请只填一个代理地址。", "Enter one proxy address at a time."],
  selection: ["选择模型", "Models"],
  selectAll: ["全选", "Select all"],
  clear: ["清空", "Clear"],
  modelGroup: ["模型或部署名称", "Models or deployments"],
  customModel: ["自定义模型或部署名", "Custom model or deployment name"],
  customHint: ["模型或部署名，用逗号分隔", "Model or deployment"],
  add: ["添加", "Add"],
  results: ["检测结果", "Results"],
  download: ["导出 CSV", "Export CSV"],
  resultsTable: ["模型限额检测结果", "Model rate limits"],
  modelName: ["模型名称", "Model"],
  status: ["状态", "Status"],
  region: ["区域", "Region"],
  elapsed: ["耗时", "Time"],
  inputLimit: ["输入 {0}", "In {0}"],
  outputLimit: ["输出 {0}", "Out {0}"],
  rateKey: ["限流标识", "Rate limit key"],
  remainingLimit: ["剩余 / 上限", "Remaining / Limit"],
  renewal: ["重置周期", "Reset period"],
  seconds: ["{0} 秒", "{0} s"],
  penalty: ["滥用惩罚", "Abuse penalty"],
  pasteHeaders: ["粘贴响应头", "Paste response headers"],
  pastedHeaders: ["已导入响应头", "Headers imported"],
  headerHelp: ["此响应缺少部分限流字段。可以粘贴同一模型的 Azure 响应头来补充数据。仅在本页解析，未粘贴的字段会保留。", "Some rate limit fields are missing. Paste Azure response headers for this model to fill them in. Parsing is local and keeps fields you omit."],
  invalidHeaders: ["未找到有效的 Azure 限流响应头。", "No valid Azure rate limit headers found."],
  differentModel: ["响应头中的 x-ratelimit-key 与此模型不一致。", "The x-ratelimit-key does not match this model."],
  cancelHeaders: ["取消", "Cancel"],
  applyHeaders: ["更新限额", "Update limits"],
  reply: ["回复 / 错误信息", "Reply / Error"],
  empty: ["请选择或添加要检测的模型。", "Select or add a model to check."],
  privacy: ["当前站点的 Node.js 服务会处理密钥和代理凭据，请仅在可信站点使用。", "This site’s Node.js server processes your API key and proxy credentials. Only use a trusted deployment."],
  showKey: ["显示 API Key", "Show API key"],
  hideKey: ["隐藏 API Key", "Hide API key"],
  selected: ["已选 {0}", "{0} selected"],
  start: ["开始检测", "Run checks"],
  stop: ["停止检测", "Stop checks"],
  stopping: ["正在停止…", "Stopping…"],
  pending: ["待检测", "Pending"],
  running: ["检测中", "Checking"],
  skipped: ["已跳过", "Skipped"],
  ok: ["成功", "Passed"],
  fail: ["失败", "Failed"],
  checking: ["检测中 {0} / {1}", "Checking {0} of {1}"],
  stopped: ["已停止 · ", "Stopped · "],
  summary: ["{0} 成功 · {1} 失败", "{0} passed · {1} failed"],
  needName: ["请输入模型名称或 Azure 部署名。", "Enter a model name or an Azure deployment name."],
  needModel: ["请至少选择一个模型。", "Select at least one model."],
  invalidUrl: ["请填写不含账号、密码和片段的 HTTP(S) 接口地址。", "Enter an HTTP or HTTPS endpoint without credentials or a URL fragment."],
  invalidQuery: ["接口地址只支持 api-version 查询参数。", "Only the api-version query parameter is supported."],
  needKey: ["请输入 API Key。", "Enter your API key."],
  networkFailed: ["请求失败，请检查 Azure 接口地址、代理及网络连接。", "Request failed. Check your Azure endpoint, proxy and network connection."],
  invalidRequest: ["检测参数无效，请检查输入内容。", "Invalid check parameters. Check your input."],
  serviceFailed: ["服务连接中断或响应异常，请检查服务运行日志。", "The service disconnected or returned an invalid response. Check the server logs."],
  cloudEndpoint: ["云端仅支持 Azure 的 HTTPS 资源地址，请使用默认端口。", "Use an Azure HTTPS resource URL on the default port for hosted checks."],
  cloudProxy: ["云端代理地址需使用公网 IP 和端口。", "Enter a public proxy IP and port for hosted checks."],
  responseTooLarge: ["响应超过 1 MiB，已停止读取。", "The response exceeded 1 MiB."],
  invalidReply: ["响应格式异常，未找到聊天回复。", "No chat reply found. Check the endpoint and response format."],
  proxyScheme: ["代理协议仅支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H。", "Use HTTP, HTTPS, SOCKS5 or SOCKS5H for the proxy."],
  proxyFormat: ["代理必须包含端口，例如 IP:端口、IP:端口:账号:密码 或 协议://账号:密码@主机:端口。", "Include a port. Use IP:port, IP:port:user:pass or protocol://user:pass@host:port."],
  proxyPort: ["代理端口应在 1 到 65535 之间。", "The proxy port must be between 1 and 65535."],
  proxyAuth: ["请同时填写代理账号和密码。", "Enter both the proxy username and password."],
  timeout: ["请求超时（60 秒）", "Request timed out after 60 seconds."],
};
let language = "en";
try {
  if (localStorage.getItem("ratecheck.language") === "zh") language = "zh";
} catch { /* Storage can be disabled for local files. */ }

function t(key, ...values) {
  const label = messages[key][language === "en" ? 1 : 0];
  return label.replace(/\{(\d+)\}/g, (_, index) => values[index]);
}

const toggleKey = document.querySelector('[data-for="key"]');
function updateKeyVisibility() {
  const hidden = $("key").type === "password";
  toggleKey.setAttribute("aria-label", t(hidden ? "showKey" : "hideKey"));
  toggleKey.querySelector("use").setAttribute("href", hidden ? "#eye" : "#hide");
}

function renderLanguage() {
  document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  document.title = t("title") + " · RateCheck";
  for (const button of document.querySelectorAll("[data-lang]")) {
    button.setAttribute("aria-pressed", button.dataset.lang === language);
  }
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-placeholder]")) node.placeholder = t(node.dataset.placeholder);
  for (const node of document.querySelectorAll("[data-aria]")) node.setAttribute("aria-label", t(node.dataset.aria));
  updateKeyVisibility();
  renderConnection(connectionState, ipComparison);
  $("count").textContent = t("selected", selected().length);
  error(errorKey);
  updateRunLabel();
  updateProgress();
  for (const row of rows) paint(row);
}

for (const button of document.querySelectorAll("[data-lang]")) {
  button.onclick = () => {
    language = button.dataset.lang;
    renderLanguage();
    try { localStorage.setItem("ratecheck.language", language); } catch { /* Session only. */ }
  };
}

// A small decorative signal, independent of the measurement data.
for (let row = 0; row < 9; row++) {
  const wave = document.createElementNS("http://www.w3.org/2000/svg", "path");
  let path = "";
  for (let x = 0; x < 470; x += 2) {
    const t = x / 470;
    const y = 65 + (row - 4) * 4 + Math.sin(t * 15 + row * .32) * Math.sin(t * Math.PI) * 26;
    path += (x ? "L" : "M") + x + " " + y.toFixed(1);
  }
  wave.setAttribute("d", path);
  wave.setAttribute("fill", "none");
  wave.setAttribute("stroke", "#477ef0");
  wave.setAttribute("stroke-width", "2.6");
  wave.setAttribute("stroke-linecap", "round");
  wave.setAttribute("stroke-dasharray", ".1 7.3");
  wave.setAttribute("opacity", .55 - Math.abs(4 - row) * .08);
  $("signal").append(wave);
}
$("signal").style.maskImage = "linear-gradient(90deg,transparent,#000 46%,#000 82%,transparent)";
toggleKey.onclick = () => {
  $("key").type = $("key").type === "password" ? "text" : "password";
  updateKeyVisibility();
};
const provider = () => $("form").elements.provider.value;
let errorKey = "";
function error(key = "") {
  errorKey = key;
  $("error").textContent = key ? t(key) : "";
  $("error").hidden = !key;
  if (key) $("error").scrollIntoView({block:"nearest"});
}
$("form").oninput = () => error();

const modelStates = new Map();
const boxes = new Map();
function addModel(name, checked) {
  if (!boxes.has(name)) {
    const label = document.createElement("label");
    label.className = "model";
    const box = document.createElement("input");
    box.type = "checkbox";
    label.append(box, name);
    $("models").append(label);
    boxes.set(name, box);
  }
  boxes.get(name).checked = checked;
}
const selected = () => [...boxes.keys()].filter(name => boxes.get(name).checked);
function selectionChanged() {
  const names = selected();
  $("count").textContent = t("selected", names.length);
  $("all").disabled = names.length === boxes.size;
  $("clear").disabled = !names.length;
  error();
  if (!rows.some(row => row.result)) preview(names);
}
function addCustom() {
  const names = $("custom").value.split(/[\s,，;；、]+/).filter(Boolean);
  if (!names.length) {
    $("custom").focus();
    error("needName");
    return;
  }
  for (const name of names) addModel(name, true);
  $("custom").value = "";
  selectionChanged();
}
$("models").onchange = selectionChanged;
$("add").onclick = addCustom;
$("custom").onkeydown = event => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    addCustom();
  }
};
for (const id of ["all","clear"]) {
  $(id).onclick = () => {
    for (const box of boxes.values()) box.checked = id === "all";
    selectionChanged();
  };
}

let rows = [];
let running = false, stopping = false;
let progress = null;
let connectionState = "ipPending", ipComparison = null;
let activeRequest = null;

function renderConnection(state, comparison = null) {
  connectionState = $("noProxy").checked ? "noProxy" : state;
  ipComparison = comparison;
  $("mode").dataset.state = connectionState;
  $("mode").textContent = t(connectionState);
  const status = $("ipStatus");
  status.dataset.state = connectionState;
  status.hidden = !comparison && connectionState !== "checkingIp";
  status.textContent = connectionState === "checkingIp" ? t("checkingIp") : "";
  if (!comparison) return;
  const {proxyIp, actualIp} = comparison;
  const proxy = document.createElement("span");
  const actual = document.createElement("span");
  const result = document.createElement("strong");
  proxy.textContent = t("proxyIp", proxyIp || "—");
  actual.textContent = t("actualIp", actualIp);
  result.textContent = t(!proxyIp ? "noIp" : state === "ipMatched" ? "match" : "mismatch");
  status.append(proxy, actual, result);
}

function updateProgress() {
  if (!progress) {
    $("progress").textContent = "";
    return;
  }
  const {done, passed} = progress;
  $("progress").textContent = running && done < rows.length
    ? t("checking", done + 1, rows.length)
    : (done < rows.length ? t("stopped") : "") + t("summary", passed, done - passed);
}
function preview(names) {
  $("results").replaceChildren();
  $("empty").hidden = !!names.length;
  $("downloadButton").disabled = true;
  progress = null;
  updateProgress();
  rows = names.map(name => {
    const row = { name, tr: $("results").insertRow() };
    paint(row, "pending");
    return row;
  });
}
function limit(value) {
  return /^\d+$/.test(value) ? BigInt(value).toLocaleString("en-US") : value;
}
function tokenLimit(result, format = limit) {
  if (result.tpm != null) return format(result.tpm);
  const split = [];
  if (result.inputTpm != null) split.push(t("inputLimit", format(result.inputTpm)));
  if (result.outputTpm != null) split.push(t("outputLimit", format(result.outputTpm)));
  return split.join("\n");
}
function resultMessage(result) {
  const prefix = !result.ok && result.status ? "HTTP " + result.status + "  " : "";
  return prefix + (result.errorCode ? t(result.errorCode) : result.message || "");
}
function quotaCell(cell, remaining, cap) {
  cell.className = "quota";
  const left = document.createElement("span");
  left.textContent = limit(remaining) ?? "—";
  const slash = document.createElement("span");
  slash.className = "slash";
  slash.textContent = "/";
  const right = document.createElement("span");
  right.className = "cap";
  right.textContent = cap || "—";
  cell.replaceChildren(left, " ", slash, " ", right);
  if (remaining == null && !cap) cell.classList.add("dim");
}
function paint(row, state = row.state) {
  row.state = state;
  const r = row.result || {};
  const azure = r.azure || {};
  row.tr.replaceChildren();
  function cell(field, value, label = t(field)) {
    const td = row.tr.insertCell();
    td.dataset.field = field;
    td.dataset.label = label;
    td.textContent = value || "—";
    if (td.textContent === "—") td.className = "dim";
    return td;
  }
  function period(field) {
    const seconds = azure[field];
    cell(field, seconds == null ? "—" : t("seconds", seconds), t("renewal"));
  }
  cell("modelName", row.name);
  const badge = document.createElement("span");
  badge.className = "badge " + state;
  badge.textContent = t(state);
  const status = cell("status", t(state));
  status.replaceChildren(badge);

  const tokens = cell("tpm", undefined, "TPM\n" + t("remainingLimit"));
  quotaCell(tokens, azure.remainingTokens, tokenLimit(r));
  if (r.tpm == null && (r.inputTpm != null || r.outputTpm != null)) tokens.classList.add("split-tpm");
  period("tokenPeriod");
  const requests = cell("rpm", undefined, "RPM\n" + t("remainingLimit"));
  quotaCell(requests, azure.remainingRequests, limit(r.rpm));
  period("requestPeriod");

  const penalty = cell("penalty", azure.penalty ?? "—");
  if (azure.penalty != null) penalty.className = azure.penalty === "True" ? "penalty active" : "penalty";
  cell("rateKey", azure.rateKey ?? "—");
  cell("region", r.region ?? "—");
  cell("elapsed", r.elapsed ?? "—");
  const reply = cell("reply", resultMessage(r));
  if (r.canPasteHeaders) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "paste-headers";
    button.textContent = t(r.pastedHeaders ? "pastedHeaders" : "pasteHeaders");
    button.setAttribute("aria-label", button.textContent + " · " + row.name);
    button.onclick = () => openHeaders(row);
    reply.append(button);
  }
}

// Only parse known response fields from raw HTTP, tab-separated or Markdown header rows.
function parseResponseHeaders(text) {
  const headers = new Headers();
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^\|?\s*`?([\w-]+)`?(?:\s*[:|]\s*|\s+)([^|]+?)\s*\|?$/);
    if (!match || !allowedHeaders.has(match[1].toLowerCase())) continue;
    // Markdown tables may include notes outside a highlighted header value.
    const marked = match[2].match(/(`|\*\*)([^*`]+?)\1/);
    const value = (marked ? marked[2] : match[2]).trim();
    headers.append(match[1], value);
  }
  return headers;
}
const headerDialog = $("headerDialog");
$("rawHeaders").oninput = () => { $("headerError").hidden = true; };
function openHeaders(row) {
  $("headerModel").textContent = row.name;
  $("headerError").hidden = true;
  $("applyHeaders").onclick = () => {
    let headers;
    try { headers = parseResponseHeaders($("rawHeaders").value); }
    catch { headers = new Headers(); }
    const r = row.result;
    const limits = azureLimits(headers, $("key").value.trim());
    const wrongModel = limits.rateKey && limits.rateKey !== (r.azure?.rateKey ?? row.name);
    if (wrongModel || !Object.keys(limits).length) {
      $("headerError").textContent = t(wrongModel ? "differentModel" : "invalidHeaders");
      $("headerError").hidden = false;
      return;
    }
    r.azure = {...r.azure, ...limits};
    r.tpm = r.azure.tpm ?? r.tpm;
    r.rpm = r.azure.rpm ?? r.rpm;
    r.region = singleHeader(headers, "x-ms-region") ?? r.region;
    r.pastedHeaders = true;
    closeHeaders();
    paint(row);
  };
  headerDialog.showModal();
}
function closeHeaders() {
  $("rawHeaders").value = "";
  $("applyHeaders").onclick = null;
  headerDialog.close();
}
$("cancelHeaders").onclick = closeHeaders;
headerDialog.oncancel = closeHeaders;

function switchProvider() {
  const previous = $("models").dataset.provider;
  if (previous) {
    modelStates.set(previous, {
      draft: $("custom").value,
      models: Array.from(boxes, ([name, box]) => [name, box.checked])
    });
  }
  const type = provider();
  const current = providers[type];
  const saved = modelStates.get(type);
  $("custom").value = saved?.draft ?? "";
  $("models").dataset.provider = type;
  $("models").replaceChildren();
  boxes.clear();
  rows = [];
  if (saved) {
    for (const [name, checked] of saved.models) addModel(name, checked);
  } else {
    current.defaults.forEach(name => addModel(name, true));
    current.optional.forEach(name => addModel(name, false));
  }
  selectionChanged();
}
document.querySelector(".tabs").onchange = switchProvider;
renderLanguage();
switchProvider();

function updateRouting() {
  const skip = $("noProxy").checked;
  $("skipCheck").hidden = !skip;
  $("proxyTools").hidden = skip;
  renderConnection("ipPending");
  error();
}
$("noProxy").onchange = updateRouting;
$("proxy").oninput = updateRouting;
$("proxy").onkeydown = event => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    $("checkIp").click();
  }
};
$("proxy").onpaste = event => {
  const text = event.clipboardData?.getData("text")?.trim();
  if (text && /[\r\n]/.test(text)) {
    event.preventDefault();
    $("proxy").value = "";
    updateRouting();
    error("oneProxy");
  }
};
$("noProxy").checked = false;
updateRouting();

function updateRunLabel() {
  $("run").querySelector("span").textContent = t(stopping ? "stopping" : running ? "stop" : "start");
}
function setRunning(active) {
  running = active;
  stopping = false;
  $("settings").disabled = active;
  $("run").classList.toggle("stop", active);
  $("run").querySelector("use").setAttribute("href", active ? "#stop" : "#play");
  updateRunLabel();
  $("run").disabled = false;
}

// One stream per batch keeps the exit check and every model on the same server-side route.
async function* events(path, input, signal) {
  const response = await fetch(path, {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(input),
    mode:"same-origin", referrerPolicy:"same-origin", credentials:"same-origin",
    cache:"no-store", redirect:"error", signal
  });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) throw new Error("serviceFailed");
      const lines = (pending + value).split("\n");
      pending = lines.pop();
      for (const line of lines) {
        const item = JSON.parse(line);
        if (item.event === "done") return;
        if (item.event === "error") throw new Error(item.errorCode);
        yield item;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

async function run(ipOnly) {
  if (running) return;
  error();
  const direct = $("noProxy").checked;
  const input = direct ? {noProxy:true} : {proxy:$("proxy").value.trim()};
  if (!ipOnly) {
    if ($("custom").value.trim()) addCustom();
    input.models = selected();
    input.type = provider();
    input.endpoint = $("endpoint").value.trim();
    input.key = $("key").value.trim();
    if (!input.models.length) return error("needModel");
    if (!input.endpoint) return error("invalidUrl");
    if (!input.key) return error("needKey");
  }
  if (!direct && !input.proxy) return error("needProxy");
  if (!ipOnly) preview(input.models);
  if (!direct) renderConnection("checkingIp");
  activeRequest = new AbortController();
  setRunning(true);
  try {
    const path = ipOnly ? "/api/check-ip" : "/api/checks";
    for await (const item of events(path, input, activeRequest.signal)) {
      if (item.event === "ip") {
        renderConnection(item.matched ? "ipMatched" : "ipFailed", item);
        if (!item.matched) $("ipStatus").scrollIntoView({block:"nearest"});
      } else if (item.event === "start") {
        progress ??= {done:0, passed:0};
        paint(rows[progress.done], "running");
        updateProgress();
      } else if (item.event === "result") {
        const row = rows[progress.done++];
        row.result = item.result;
        paint(row, row.result.ok ? "ok" : "fail");
        if (row.result.ok) progress.passed++;
      }
    }
  } catch (err) {
    const checkingIp = connectionState === "checkingIp";
    if (checkingIp) {
      const failed = ["checkFailed","checkTimeout","proxyRejected"].includes(err.message);
      renderConnection(failed ? "ipFailed" : "ipPending");
    }
    if (!stopping) error(Object.hasOwn(messages, err.message) ? err.message : "serviceFailed");
    else if (checkingIp) error("probeStopped");
  } finally {
    if (!ipOnly) {
      for (const row of rows) if (!row.result) paint(row, "skipped");
      $("downloadButton").disabled = !progress?.done;
    }
    activeRequest = null;
    setRunning(false);
    updateProgress();
  }
}

$("checkIp").onclick = () => run(true);
$("form").onsubmit = event => {
  event.preventDefault();
  if (!running) return run(false);
  stopping = true;
  updateRunLabel();
  $("run").disabled = true;
  activeRequest.abort();
};

$("downloadButton").onclick = () => {
  function escapeCell(value) {
    const text = String(value ?? "");
    return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : "") + text.replaceAll('"','""') + '"';
  }
  // Keep the summary columns and export the eight Azure fields separately from provider fallbacks.
  const headings = [t("modelName"), t("status"), "TPM", "RPM", t("region"), t("elapsed"), t("reply"), ...Object.values(rateHeaders)];
  const records = rows.filter(row => row.result).map(({name,result:r}) =>
    [name, t(r.ok ? "ok" : "fail"), tokenLimit(r, value => value), r.rpm, r.region, r.elapsed,
      resultMessage(r), ...Object.keys(rateHeaders).map(field => r.azure?.[field])]);
  const csv = [headings,...records].map(record => record.map(escapeCell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff",csv], {type:"text/csv;charset=utf-8"}));
  link.download = "azure-" + provider() + "-limits.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

$("startup").hidden = true;
$("form").hidden = false;
