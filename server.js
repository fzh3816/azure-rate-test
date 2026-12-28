import http from "node:http";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { validate, runChecks } from "./checks.js";
import { CheckError } from "./network.js";

const page = "azure_gpt_tpom_rpm_limit_check.html";
const files = new Map([page, "client.js", "limits.js"].map(name => [
  "/" + name, readFileSync(new URL(name, import.meta.url))
]));
files.set("/", files.get("/" + page));

async function readInput(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 128 * 1024) throw new CheckError("invalidRequest");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new CheckError("invalidRequest"); }
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  const {host, origin} = req.headers;
  const port = req.socket.localPort;
  if (!["127.0.0.1:" + port, "localhost:" + port].includes(host) ||
      (origin !== undefined && origin !== "http://" + host)) {
    return res.writeHead(403).end();
  }
  if (req.method === "GET" && files.has(req.url)) {
    const mime = req.url.endsWith(".js") ? "text/javascript" : "text/html";
    return res.writeHead(200, {"Content-Type":mime + "; charset=utf-8"}).end(files.get(req.url));
  }
  const ipOnly = req.url === "/api/check-ip";
  if (req.method !== "POST" || (!ipOnly && req.url !== "/api/checks")) {
    return res.writeHead(404).end();
  }
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    return res.writeHead(415).end();
  }

  const controller = new AbortController();
  res.on("close", () => controller.abort());
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  const line = event => JSON.stringify(event) + "\n";
  try {
    const config = validate(await readInput(req), ipOnly);
    for await (const event of runChecks(config, controller.signal)) {
      if (res.destroyed) return;
      res.write(line(event));
    }
    res.end(line({event:"done"}));
  } catch (err) {
    if (res.destroyed) return;
    if (!res.headersSent) res.statusCode = err instanceof CheckError ? 400 : 500;
    // Raw errors can include proxy credentials, request headers or user input.
    res.end(line({event:"error", errorCode:err instanceof CheckError ? err.message : "serviceFailed"}));
  }
});

const port = Number(process.env.PORT ?? 3000);
server.on("error", err => {
  console.error(err.code === "EADDRINUSE" ? "Port " + port + " is already in use. Set PORT to another number." : err.code);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  const address = "http://127.0.0.1:" + server.address().port + "/";
  console.log("RateCheck  " + address);
  if (process.platform === "win32" && process.argv.includes("--open")) {
    execFile("explorer.exe", [address], {windowsHide:true});
  }
});
