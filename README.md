# RateCheck · Azure 模型限额检测

浏览器显示表单和结果。Node.js 服务负责通过指定代理检测出口 IP，随后逐个调用 Azure OpenAI 或 Anthropic。支持本机运行和 Vercel 部署。

## 启动

使用 Node.js 22.x。在 Windows 上双击 `start.cmd`，首次使用时会通过 npm 安装依赖。窗口保持打开，服务启动后会打开默认浏览器。

也可以在本目录执行以下命令。

```powershell
npm ci --ignore-scripts --registry=https://registry.npmjs.org
npm start
```

依赖已安装时只需运行 `npm start`。访问 [http://127.0.0.1:3000/](http://127.0.0.1:3000/)，用 Ctrl+C 停止服务。端口占用时，在 PowerShell 中先执行 `$env:PORT = "3100"`，再运行 `npm start`，以终端输出的地址为准。直接打开 HTML 文件会显示启动提示。

## 部署到 Vercel

将项目根目录作为 Root Directory，Framework Preset 选 Other。仓库内的 `vercel.json` 已指定构建和输出目录，控制台可关闭相应的 Override。手动填写时使用以下值。

| 设置 | 值 |
| --- | --- |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm ci` |
| Node.js Version | `22.x` |

部署包含 `api/`、`handler.js`、`build.js`、`vercel.json` 和锁文件的新提交。构建会将页面及两个浏览器脚本复制到 `dist/`。Vercel 另外打包 `/api/check-ip` 和 `/api/checks` 两个 Node.js 函数。只上传 `dist/` 会缺少接口。启动命令 `npm start` 仅供本机使用。

建议启用 Vercel Deployment Protection，限制站点和接口的访问者。云端检测时，密钥和代理凭据会发送到部署的函数，网络请求从 Vercel 发出。请仅在自己信任的部署上输入凭据。

云端只接受公网 IP 代理，不能连接你电脑上的本地代理。Azure 地址需使用默认 HTTPS 端口和资源域名，例如 `https://资源名.openai.azure.com`、`https://资源名.services.ai.azure.com` 或 `https://资源名.cognitiveservices.azure.com`。自定义网关和本地代理可继续使用本机版。函数每批最多运行 300 秒，多模型检测超时时可分批运行。

部署后先打开首页，再验证 API。若遇到 `FUNCTION_INVOCATION_FAILED`，在 Vercel 项目 Logs 按请求 ID 或时间查找运行时异常。Build Logs 中的 npm 安装警告无法定位运行时错误。

## 代理与出口 IP

| 代理类型 | 填写示例 |
| --- | --- |
| HTTP，无认证 | `192.0.2.10:8080` |
| HTTP，带认证 | `192.0.2.10:8080:user:pass` 或 `http://user:pass@192.0.2.10:8080` |
| HTTPS | `https://user:pass@192.0.2.10:8443` |
| SOCKS5，本机解析目标域名 | `socks5://user:pass@192.0.2.10:1080` |
| SOCKS5H，代理解析目标域名 | `socks5h://user:pass@192.0.2.10:1080` |

以上是示例地址，请换成实际代理。端口必填，省略协议时默认使用 HTTP。代理 URL 的账号、密码中有特殊字符时请使用百分号编码，例如 `@` 写成 `%40`，`%` 写成 `%25`。HTTP 和 HTTPS 代理需要支持 CONNECT。

1. 填写代理，点“检测 IP”即可单独检查，不需要 Azure 密钥。服务通过该代理访问 `https://api.ip.sb/ip/`。
2. 服务自动提取代理地址中的 IPv4 或 IPv6，与实际出口 IP 核对。本机版使用域名时可以查看实际出口，但无法核对 IP，服务会跳过 Azure 请求。
3. 填写可信的 Azure HTTPS 资源地址、API Key，选择模型或输入实际部署名。点“开始检测”会再次核对出口 IP。核对失败或不匹配时整批跳过。只有勾选“无需代理”才会跳过 IP 检测并直连。
4. 每个模型会发送一条简短的测试消息，可能产生 Azure 用量。OpenAI v1 返回 400、404 或 405 时，服务会通过相同的代理配置尝试部署接口。即使响应为 429，仍会读取可用的限流响应头。

每批只在开始时校验一次。IP 检查和 Azure 请求使用不同连接，轮换代理可能分配不同出口。需要固定出口时，请使用固定 IP 或能保持同一出口的代理会话。

## 数据与安全

本机服务只监听 `127.0.0.1`。应用不保存 API Key 或代理凭据，不跟随上游重定向。服务仅在调用模型时向填写的接口转发 API Key。请使用可信的 HTTPS 接口，普通 HTTP 会明文传送密钥。HTTP 和 SOCKS5 代理的认证本身没有传输加密，请使用可信网络。页面只保存语言偏好，导出的 CSV 包含检测结果。

## 测试

安装依赖和 OpenSSL 3 后运行 `npm test`。测试使用本地代理、临时 TLS 证书和模拟接口，不需要 Azure 账号，也不会请求外部服务。正常运行服务不需要另行安装 OpenSSL。
