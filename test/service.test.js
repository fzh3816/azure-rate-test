import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { tmpdir } from "node:os";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { parseProxy, request } from "../network.js";
import { validate } from "../checks.js";

const input = {
  type:"openai", models:["test-model"], key:"test-key",
  endpoint:"https://azure.test/openai/v1/chat/completions?api-version=2025-01-01"
};
const credentials = "Basic " + Buffer.from("alice:p@ss:word").toString("base64");
let service, tls, child;
const calls = [], tunnels = [];
const dir = mkdtempSync(join(tmpdir(), "ratecheck-test-"));
const cert = join(dir, "cert.pem"), key = join(dir, "key.pem");

before(async () => {
  // Only the test process trusts this temporary certificate. All tunnels end locally.
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-keyout", key, "-out", cert, "-subj", "/CN=azure.test",
    "-addext", "subjectAltName=DNS:api.ip.sb,DNS:azure.test,IP:127.0.0.1"
  ], {stdio:"pipe"});
  tls = {key:readFileSync(key), cert:readFileSync(cert)};
  child = spawn(process.execPath, ["server.js"], {
    env:{...process.env, PORT:"0", NODE_EXTRA_CA_CERTS:cert},
    windowsHide:true, stdio:["ignore","pipe","inherit"]
  });
  const [output] = await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => { throw new Error("Server exited"); })
  ]);
  service = output.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
});

after(() => {
  child?.kill();
  if (tls) {
    unlinkSync(cert);
    unlinkSync(key);
  }
  rmdirSync(dir);
});

async function listen(t, server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return "127.0.0.1:" + server.address().port;
}

async function post(data, path = "/api/checks") {
  const response = await fetch(service + path, {
    method:"POST", headers:{"Content-Type":"application/json", Origin:service},
    body:JSON.stringify(data), signal:AbortSignal.timeout(5000)
  });
  const text = await response.text();
  assert.doesNotMatch(text, /test-key|alice|p@ss/);
  return text.trim().split("\n").map(line => JSON.parse(line));
}

function target(exitIp = () => "127.0.0.1") {
  calls.length = tunnels.length = 0;
  return https.createServer(tls, async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push({headers:req.headers, url:req.url, body:body && JSON.parse(body)});
    if (req.url === "/ip/") return res.end(exitIp() + "\n");
    if (req.url === "/openai/v1/chat/completions") return res.writeHead(404).end();
    if (req.url === "/anthropic/v1/messages") {
      res.setHeader("anthropic-ratelimit-input-tokens-limit", "1000");
      return res.end(JSON.stringify({content:[{type:"text",text:"OK"}]}));
    }
    res.writeHead(429, {
      "x-ms-region":"test-region", "x-ratelimit-limit-tokens":"20000",
      "x-ratelimit-limit-requests":"120", "x-ratelimit-remaining-requests":"0",
      "x-ratelimit-key":input.key, "x-ratelimit-abusepenalty-active":"true"
    });
    res.end(JSON.stringify({error:{message:"limited " + input.key}}));
  });
}

async function connectProxy(t, secure = false, exitIp) {
  const upstream = await listen(t, target(exitIp));
  const proxy = secure ? https.createServer(tls) : http.createServer();
  proxy.on("connect", (req, client) => {
    tunnels.push(req.url);
    assert.equal(req.headers["api-key"], undefined);
    if (req.headers["proxy-authorization"] !== credentials) {
      return client.end("HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n");
    }
    const socket = net.connect(Number(upstream.split(":")[1]), "127.0.0.1");
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    client.pipe(socket).pipe(client);
  });
  return await listen(t, proxy);
}

test("proxy syntax, explicit ports and automatic IP extraction", () => {
  const proxy = parseProxy("socks5://alice:p%40ss%3Aword@proxy.test:1080");
  assert.equal(proxy.protocol, "socks5:");
  assert.equal(decodeURIComponent(proxy.password), "p@ss:word");
  assert.equal(validate({proxy:"192.0.2.1:80"}, true).proxyIp, "192.0.2.1");
  assert.equal(validate({proxy:"[2001:db8::1]:80"}, true).proxyIp, "2001:db8::1");
  for (const value of ["127.0.0.1","127.1:80","localhost:0","localhost:65536","ftp://localhost:80","localhost:80:user"]) {
    assert.throws(() => parseProxy(value));
  }
});

for (const protocol of ["http", "https"]) {
  test(protocol + " proxy authenticates IP, Azure v1 and deployment fallback", async t => {
    const address = await connectProxy(t, protocol === "https");
    const proxy = protocol === "http" ? address + ":alice:p@ss:word" : "https://alice:p%40ss%3Aword@" + address;
    const flow = await post({...input, proxy});
    assert.deepEqual(flow.map(item => item.event), ["ip","start","result","done"]);
    assert.equal(flow[0].matched, true);
    assert.deepEqual(tunnels, ["api.ip.sb:443","azure.test:443","azure.test:443"]);
    assert.equal(calls[0].headers["api-key"], undefined);
    assert.equal(calls[0].body, "");
    for (const call of calls) assert.equal(call.headers["proxy-authorization"], undefined);
    for (const call of calls.slice(1)) assert.equal(call.headers["api-key"], input.key);
    assert.equal(calls[1].body.model, "test-model");
    assert.equal(calls[2].url, "/openai/deployments/test-model/chat/completions?api-version=2025-01-01");
    const {result} = flow[2];
    assert.equal(result.status, 429);
    assert.equal(result.tpm, "20000");
    assert.equal(result.rpm, "120");
    assert.equal(result.azure.remainingRequests, "0");
    assert.equal(result.azure.penalty, "True");
    assert.equal(result.message, "limited ***");
  });
}

test("manual check never calls Azure and a later mismatch blocks the batch", async t => {
  let exitIp = "127.0.0.1";
  const proxy = (await connectProxy(t, false, () => exitIp)) + ":alice:p@ss:word";
  const manual = await post({proxy}, "/api/check-ip");
  assert.equal(manual[0].matched, true);
  exitIp = "203.0.113.7";
  const batch = await post({...input, proxy});
  assert.equal(batch[0].matched, false);
  assert.equal(batch[0].proxyIp, "127.0.0.1");
  assert.equal(batch[0].actualIp, exitIp);
  assert.deepEqual(tunnels, ["api.ip.sb:443","api.ip.sb:443"]);
  assert.deepEqual(calls.map(x => x.url), ["/ip/", "/ip/"]);
});

// A loopback SOCKS5 fixture with username/password authentication. No external routing.
async function socksProxy(t, upstream) {
  const server = net.createServer(async client => {
    async function read(n) {
      let data;
      while (!(data = client.read(n))) await once(client, "readable");
      return data;
    }
    const methods = await read(2);
    assert.equal(methods[0], 5);
    assert.ok((await read(methods[1])).includes(2));
    client.write(Buffer.from([5, 2]));
    const auth = await read(2);
    assert.equal(auth[0], 1);
    assert.equal((await read(auth[1])).toString(), "alice");
    assert.equal((await read((await read(1))[0])).toString(), "p@ss:word");
    client.write(Buffer.from([1, 0]));
    const connect = await read(4);
    assert.equal(connect[1], 1);
    const host = connect[3] === 3
      ? (await read((await read(1))[0])).toString()
      : (await read(4)).join(".");
    tunnels.push(host + ":" + (await read(2)).readUInt16BE());
    const socket = net.connect(Number(upstream.split(":")[1]), "127.0.0.1");
    client.write(Buffer.from([5,0,0,1,127,0,0,1,0,80]));
    client.pipe(socket).pipe(client);
  });
  return await listen(t, server);
}

test("SOCKS5H sends both hostnames through the proxy and returns Anthropic limits", async t => {
  const address = await socksProxy(t, await listen(t, target()));
  const proxy = "socks5h://alice:p%40ss%3Aword@" + address;
  const flow = await post({...input, proxy, type:"anthropic"});
  assert.deepEqual(tunnels, ["api.ip.sb:443", "azure.test:443"]);
  assert.equal(calls[0].headers["x-api-key"], undefined);
  assert.equal(calls[1].headers["x-api-key"], input.key);
  assert.equal(calls[1].headers["anthropic-version"], "2023-06-01");
  assert.equal(flow[2].result.inputTpm, "1000");
  assert.equal(flow[2].result.ok, true);
});

test("SOCKS5 uses proxy authentication with a locally resolved destination", async t => {
  tunnels.length = 0;
  const upstream = await listen(t, http.createServer((req, res) => res.end("ok")));
  const address = await socksProxy(t, upstream);
  const proxy = parseProxy("socks5://alice:p%40ss%3Aword@" + address);
  const response = await request(new URL("http://127.0.0.1:12345/"), {
    proxy, signal:new AbortController().signal, timeout:3000
  });
  assert.deepEqual(tunnels, ["127.0.0.1:12345"]);
  assert.equal(response.text, "ok");
});

test("407, missing proxy and mismatched origin do not send a model request", async t => {
  const proxy = (await connectProxy(t)) + ":alice:wrong";
  assert.equal((await post({...input, proxy}))[0].errorCode, "proxyRejected");
  assert.equal((await post(input))[0].errorCode, "needProxy");
  const response = await fetch(service + "/api/checks", {
    method:"POST", headers:{Origin:"https://other.test", "Content-Type":"application/json"},
    body:JSON.stringify({...input, proxy})
  });
  assert.equal(response.status, 403);
  assert.deepEqual(tunnels, ["api.ip.sb:443"]);
  assert.equal(calls.length, 0);
});

test("explicit direct mode skips probing, handles each model and never follows redirects", async t => {
  const paths = [];
  const address = await listen(t, http.createServer((req, res) => {
    paths.push(req.url);
    res.writeHead(307, {Location:"/other"}).end();
  }));
  const flow = await post({...input, endpoint:"http://" + address, models:["a","b"], noProxy:true});
  assert.deepEqual(flow.map(x => x.event), ["start","result","start","result","done"]);
  assert.deepEqual(paths, ["/openai/v1/chat/completions","/openai/v1/chat/completions"]);
  assert.equal(flow[1].result.status, 307);
});

test("closing the response cancels the in-flight request and skips remaining models", {timeout:4000}, async t => {
  let count = 0, started, closed;
  const first = new Promise(resolve => { started = resolve; });
  const stopped = new Promise(resolve => { closed = resolve; });
  const address = await listen(t, http.createServer((req, res) => {
    count++;
    res.once("close", closed);
    started();
  }));
  const controller = new AbortController();
  const response = await fetch(service + "/api/checks", {
    method:"POST", headers:{"Content-Type":"application/json"}, signal:controller.signal,
    body:JSON.stringify({...input, endpoint:"http://" + address, noProxy:true, models:["a","b"]})
  });
  await first;
  assert.equal(response.status, 200);
  controller.abort();
  await stopped;
  assert.equal(count, 1);
});

test("a stalled proxy handshake times out without retrying directly", {timeout:4000}, async t => {
  let count = 0;
  const server = http.createServer();
  server.on("connect", (req, socket) => {
    count++;
    socket.resume();
    socket.on("end", () => socket.destroy());
  });
  const proxy = parseProxy(await listen(t, server));
  await assert.rejects(request(new URL("https://azure.test/"), {
    proxy, signal:new AbortController().signal, timeout:150
  }), /timeout/);
  assert.equal(count, 1);
});
