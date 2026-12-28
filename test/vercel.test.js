import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";

test("Vercel publishes a static homepage without the local server or test files", () => {
  assert.ok(existsSync("vercel.json"), "Missing Vercel build configuration");
  const config = JSON.parse(readFileSync("vercel.json", "utf8"));
  assert.equal(config.buildCommand, "npm run build");
  execFileSync(process.execPath, ["build.js"]);
  const dir = config.outputDirectory;
  assert.deepEqual(readdirSync(dir).sort(), ["client.js", "index.html", "limits.js"]);
  assert.match(readFileSync(dir + "/index.html", "utf8"), /src="\.\/client\.js"/);
});

const host = "ratecheck-test.vercel.app";
const origin = "https://" + host;

async function invoke(t, name, input, options = {}) {
  const file = "../api/" + name + ".js";
  assert.ok(existsSync(new URL(file, import.meta.url)), "Missing function " + name);
  const {default:handler} = await import(file);
  const server = http.createServer((req, res) => {
    if (options.parsed) req.body = input;
    return handler(req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const response = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname:"127.0.0.1", port:server.address().port, method:"POST", path:"/api/" + name,
      headers:{host, origin:options.origin ?? origin, "Content-Type":"application/json"}
    }, resolve);
    req.on("error", reject);
    req.end(options.parsed ? undefined : JSON.stringify(input));
  });
  let text = "";
  for await (const chunk of response) text += chunk;
  return {status:response.statusCode, code:text && JSON.parse(text).errorCode};
}

test("check-ip handles parsed Vercel bodies and rejects cross-origin submissions", async t => {
  const parsed = await invoke(t, "check-ip", {proxy:"192.0.2.1"}, {parsed:true});
  assert.deepEqual(parsed, {status:400, code:"proxyFormat"});
  assert.equal((await invoke(t, "check-ip", {}, {origin:"https://other.test"})).status, 403);
});

test("checks reads JSON streams on a deployed host and requires a key", async t => {
  const data = {type:"openai", endpoint:"https://demo.openai.azure.com", models:["test"]};
  assert.deepEqual(await invoke(t, "checks", data), {status:400, code:"needKey"});
});

test("cloud functions block private proxies and non-Azure endpoints before connecting", async t => {
  const data = {type:"openai", endpoint:"https://example.test", models:["test"], key:"test", noProxy:true};
  assert.equal((await invoke(t, "checks", data)).code, "cloudEndpoint");
  assert.equal((await invoke(t, "check-ip", {proxy:"127.0.0.1:7890"})).code, "cloudProxy");
});
