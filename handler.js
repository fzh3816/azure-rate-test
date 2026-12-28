import ipaddr from "ipaddr.js";
import { validate, runChecks } from "./checks.js";
import { CheckError } from "./network.js";

const maxBody = 128 * 1024;

async function readInput(req) {
  if (Number(req.headers["content-length"]) > maxBody) throw new CheckError("invalidRequest");
  try {
    // Vercel may already have consumed the stream and provided a parsed body.
    const body = req.body;
    if (body !== undefined) {
      if (typeof body === "string" || Buffer.isBuffer(body)) return JSON.parse(body.toString());
      return body;
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > maxBody) throw new CheckError("invalidRequest");
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new CheckError("invalidRequest");
  }
}

// A hosted deployment must not expose the local tool's arbitrary network destinations.
function validateCloudRoute({azure, proxy, proxyIp}) {
  if (azure) {
    const url = new URL(azure.endpoint);
    const allowed = /\.(?:openai|services\.ai|cognitiveservices)\.azure\.(?:com|us|cn)$/.test(url.hostname);
    if (!allowed || url.protocol !== "https:" || url.port) throw new CheckError("cloudEndpoint");
  }
  if (proxy && (!proxyIp || ipaddr.process(proxyIp).range() !== "unicast")) {
    throw new CheckError("cloudProxy");
  }
}

export async function handleChecks(req, res, {ipOnly, cloud = false}) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.writeHead(405, {Allow:"POST"}).end();
  if (cloud && req.headers.origin !== "https://" + req.headers.host) {
    return res.writeHead(403).end();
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
    if (cloud) validateCloudRoute(config);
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
}
