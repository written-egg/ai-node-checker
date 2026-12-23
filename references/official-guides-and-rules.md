# 各家官方排错依据与常见规则速查

本文档整理自各厂商公开文档、支持中心与内核排错规范，供 `ai-node-checker` 在完成 [diagnostic-workflow.md](./diagnostic-workflow.md) 取证后对照使用。

---

## 一、各家官方文档排错依据

### 1. OpenAI（ChatGPT Desktop & Codex CLI / App）
- **官方状态页**：`https://status.openai.com`
- **官方网络放行域名（TCP 443，含 HTTPS 与 WSS）**：
  - `*.openai.com`、`*.chatgpt.com`
  - `*.auth.openai.com`、`auth0.openai.com`
  - `cdn.platform.openai.com`、`desktop.chat.openai.com`
- **Windows 客户端官方标准恢复步骤**：
  1. 先在任务管理器彻底结束残留的 ChatGPT / Codex 后台进程；
  2. 打开 Windows `设置` → `应用` → `已安装的应用` → 找到 **ChatGPT** → `高级选项`；
  3. 依次尝试 **终止（Terminate）→ 修复（Repair）→ 重置（Reset）**（重置仅清理本地缓存与登录态，云端会话历史不会丢失）。
- **Codex 代理与证书官方规范**：
  - Codex **不会自动读取**浏览器插件代理或 PAC/WPAD 脚本；
  - 显式指定代理时使用 `HTTP_PROXY` / `HTTPS_PROXY`（需以 `http://` 开头，流式请求不支持裸 `socks5://`）与 `NO_PROXY="localhost,127.0.0.1"`；若密码含特殊字符（如 `@`、`:`、`/`）需做 URL 编码；
  - 遇到无限 `Reconnecting` 或 `os error 10061` 时，重点检查 `%USERPROFILE%\.codex\.env`（macOS/Linux 为 `~/.codex/.env`）是否残留指向已关闭端口的旧代理变量；
  - 企业 TLS 拦截环境通过 `CODEX_CA_CERTIFICATE` 指向 PEM 根证书文件。
- **常见本地日志位置（只读）**：
  - Windows 桌面端纯文本日志：`%LOCALAPPDATA%\Codex\Logs\**\*.log`（优先排查）
  - 核心配置与会话目录：`%USERPROFILE%\.codex\`（注意其中的 `logs_*.sqlite` 为 SQLite 数据库，勿直接按纯文本读取）

### 2. Anthropic（Claude Desktop & Claude Code）
- **官方状态页**：`https://status.claude.com`
- **官方首选内置诊断**：在终端执行 `claude doctor`（自动检测安装状态、代理变量、网络连通性与常见配置问题）。
- **官方网络放行域名（TCP 443，含 HTTPS 与 WSS）**：
  - `*.anthropic.com`（含 `api.anthropic.com`）
  - `statsig.anthropic.com`、`downloads.claude.ai`
- **代理与 TLS 官方规范**：
  - 遵循 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`；
  - 企业 TLS 拦截导致 `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` 时，设置 `NODE_EXTRA_CA_CERTS` 指向企业 CA PEM 文件；
  - 代理/网关必须支持 **TLS 1.3 与 P-384（`secp384r1`）曲线**，且不得剥离中间证书。
- **官方三端日志路径**：
  - Windows：`%LOCALAPPDATA%\Claude-3p\Logs\main.log`
  - macOS：`~/Library/Logs/Claude-3p/main.log`
  - Linux：`~/.config/Claude-3p/logs/main.log`

### 3. Google（Gemini & Antigravity）
- **官方状态页**：`https://status.cloud.google.com`；**支持页**：`https://antigravity.google/support`
- **官方防火墙放行域名（TCP 443）**：
  - `antigravity.google`
  - `accounts.google.com`、`oauth2.googleapis.com`、`auth.cloud.google.com`、`sts.googleapis.com`
  - `businessaicode.googleapis.com`（及区域端点 `businessaicode.us.rep.googleapis.com`、`businessaicode.eu.rep.googleapis.com`、`businessaicode.mtls.googleapis.com`）
  - `aiplatform.googleapis.com` / `*-aiplatform.googleapis.com`
- **已知代理与 TLS 排错方案**：
  - 若处于需要用户名/密码认证的企业正向代理后，部分桌面端/CLI 请求传输层可能无法原生透传认证；
  - **后量子 TLS 大包丢弃**：部分企业防火墙或老旧路由器会丢弃 Go 的后量子 TLS 握手包导致连接重置，可设置环境变量 `GODEBUG=tlsmlkem=0` 验证是否恢复（PowerShell：`$env:GODEBUG="tlsmlkem=0"`）。
- **官方诊断日志收集**：
  - 桌面端 / IDE：执行命令 `Antigravity: Download Logs for Support`（自动导出脱敏诊断包）；
  - CLI：执行 `agy --print "diagnose" --log-file agy.log`。

### 4. 主流代理 / VPN 客户端分类与通用排错规范

不要假设用户一定使用 Clash；先运行 `--discover` 确认客户端类别与能力等级，再按对应规范排查：

#### 类别 A：Clash / Mihomo 内核系 & sing-box / Hiddify（开启 `clash_api` · Tier 1）
- **TUN 模式**：需确保 **Service Mode（服务模式）** 正常运行；网卡兼容异常可在 `gvisor`（默认安全）、`mixed`、`system` 三种栈间对照切换；多网卡并存时建议指定主出口物理网卡。
- **DNS 与 Fake-IP**：推荐 `enhanced-mode: fake-ip` 降低 DNS 污染与延迟；局域网设备或系统校时域名被误劫持时，将其加入 `fake-ip-filter`。
- **QUIC（UDP 443）阻断回退**：运营商对 UDP 限速或节点未开 `udp: true` 时，会导致 Google / YouTube / AI 流式间歇卡顿；排查无果时可在规则中拦截 UDP 443，迫使客户端稳定回退至 TCP（HTTP/2）。
- **WebSocket 长连接**：本机时间偏差超过 90 秒会导致 TLS/WS 握手失败；套 CDN 或部分线路协议（如不稳定的 `AnyTLS` 节点）易触发 `unexpected_eof`，优先换用 `VLESS / Trojan / SS / VMess` 稳定线路。
- **Windows UWP 环回隔离**：微软商店应用默认无法直连本地系统代理端口，官方推荐方案为**开启 TUN 模式**，或在 `设置 → UWP 工具` 中解除对应应用的环回限制。
- **官方黄金定位法**：切忌盲改配置——先看 `Connections` 确认目标域名命中的策略组、节点与 Fake-IP，再将 `Log Level` 临时调至 `info`/`debug` 看 `Logs` 中的精确报错。

#### 类别 B：Surge（macOS / iOS · Tier 1）
- **控制接口**：开启 `http-api`（含 `X-Key` 鉴权）后支持通过本 Skill 的 `--groups` / `--sweep` / `--switch` 自动化读取与切换 `select` 类型策略组。
- **接管模式**：遇到桌面端或 CLI 不走代理时，核对是否启用 **Enhanced Mode（VIF 虚拟网卡）** 或导出正确本地 HTTP 代理端口（常见 `6152`）。
- **分流排查**：先对照 `Rule-Based Proxy` 与 `Global Proxy` 验证是否为规则漏网，再在 Surge Dashboard / `Recent Requests` 中查看命中的规则与策略。

#### 类别 C：V2RayN / v2rayA / Nekoray / Shadowsocks 等本地端口型客户端（Tier 2）
- **系统代理 vs TUN**：区分「自动配置系统代理 / 绕过大陆」与「全局 / TUN 模式」；未开 TUN 时微软商店应用（UWP）与部分 CLI 工具可能不会走系统代理。
- **本地监听端口核对**：常见 HTTP/SOCKS 端口如 `10808`、`10809`、`20171` 等（以 `--discover` 或客户端实际显示为准）；CLI 工具若需手动设环境变量，流式接口通常要求 `HTTPS_PROXY=http://127.0.0.1:<http_port>`，勿盲填裸 `socks5://`。
- **切换配合方式**：这类客户端通常未开放外部切节点 API，由用户在客户端内点选切换节点后交由 Agent 一键复测，或启动 `--web` 使用网页版的「监听切换自动测」。

#### 类别 D：商业 VPN / Tailscale / Cloudflare WARP / 企业正向代理（Tier 3）
- **接管与出口**：无策略组概念，重点核查虚拟网卡路由是否接管目标域名、出口国家/地区是否在 AI 厂商支持列表内、以及是否存在 IPv6/DNS 泄漏。
- **企业代理与证书**：遵循各厂商官方文档配置 `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`；遇到 TLS 拦截或自签名证书报错配置 `NODE_EXTRA_CA_CERTS` / `CODEX_CA_CERTIFICATE`；防火墙丢弃后量子 TLS 大包时对照测试 `GODEBUG=tlsmlkem=0`。

---

## 二、常见问题精简解决规则速查表

| 高频症状 | 关键判定依据 | 优先标准解法 |
| :--- | :--- | :--- |
| **Google 跳 `.hk` / YouTube 送中** | `gcheck` 显示 `跳香港 x/3` 或 `GL=CN` | 更换非港澳/大陆地区节点，优先住宅/商宽 ISP |
| **跨区分流分叉告警** | 如 `IP库=US / Claude=TW / ChatGPT=TW` | 先统一 `AI`、`Google` 与默认代理组到同一地区节点；若已统一仍出现 IPv6 跨区漂移，可在代理设置中关闭 IPv6 后复测 |
| **IPv6 双栈泄漏** | IPv4 为海外，但 IPv6 暴露 `CN` | 在代理软件设置中关闭 IPv6，或确保代理已接管 IPv6 流量 |
| **DNS 泄漏** | 递归 DNS 出口落在中国大陆 | 检查并启用代理软件的远端 DNS / Fake-IP 模式 |
| **桌面端灰屏 + 流量 `0.00 B/s`** | 网页外网正常但桌面端不走流量 | ① 重开 TUN 或点亮系统代理；② 未开 TUN 时检查 UWP 环回豁免；③ 仍卡死则按官方流程终止→修复→重置客户端 |
| **网页可开但桌面端反复断流** | 日志报 `websocket_error` / `unexpected_eof` | ① 临时切全局并换用 `VLESS/Trojan/SS/VMess` 非港澳节点；② 对照测试关闭 TUN 仅用系统代理；③ 确认本地时钟已同步 |
| **CLI / 桌面端报 `os error 10061`** | 私有 `.env` 或环境变量指向死端口 | 只读检查 `HTTP_PROXY`/`HTTPS_PROXY` 及 `~/.codex/.env`，经确认后修正或清理残留变量 |
| **TLS 握手失败 / 证书不受信任** | 报 `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` 或握手被重置 | 企业代理环境按官方指引配置 `NODE_EXTRA_CA_CERTS` / `CODEX_CA_CERTIFICATE`；防火墙丢包场景对照测试 `GODEBUG=tlsmlkem=0` |

> 若症状不在上表内，或按标准解法无效，请**立即回到 [diagnostic-workflow.md](./diagnostic-workflow.md) 的 Layer 4**，基于脱敏错误签名检索官方文档/GitHub Issues 并做单变量对照实验。
