# 五层证据驱动排查流程（Layer 0 – Layer 4）

遇到 AI 工具连接异常、桌面端卡死、节点检测预警或任何特殊未知故障时，**不要凭经验盲猜或反复乱换节点**。按本手册自底向上逐层取证、隔离变量，再对照 [official-guides-and-rules.md](./official-guides-and-rules.md) 采用官方标准解法。

## 核心排查原则

1. **证据优先于猜测**：先拿状态码、日志签名、实时连接记录或 `gcheck` 探测结果，再下结论。
2. **分层二分隔离**：先排除外部宕机，再查本机环境与接管，再查节点出口与协议，最后查客户端自身与特殊回归。
3. **单变量对照实验**：一次只改一个条件（如模式、虚拟网卡、节点协议或网络环境），避免同时改多项导致无法判断根因。
4. **隐私与安全红线**：只读取必要字段与脱敏日志；严禁输出订阅 URL、密码、UUID、Cookie 或 API secret；修改用户配置或终止进程前先征得确认。
5. **不确定项走选项卡**：遇到多候选客户端/端口/分组、需要选择对照实验，或准备落地任何修改/重启前，优先调用宿主原生的交互式选项卡工具（如 `ask_question` / `AskUserQuestion`，推荐项置顶并标注 `(Recommended)`）请用户点选确认；宿主不支持时再退化为编号单选列表。

---

## Layer 0：故障域界定与官方服务状态核查

在动本机任何设置前，用 30 秒划定故障边界：

1. **横向对比（影响范围）**：
   - 所有海外网站（如 Google、GitHub）都打不开？→ 优先查 **Layer 1**（代理接管/环境变量）与 **Layer 2**（基础节点连通性）。
   - 其他外网正常，仅 AI 平台异常？→ 重点查 **Layer 2**（分流规则/地区限制/IP 风控）。
   - 其他 AI 平台正常，仅某一家异常？→ 先查该家官方状态页，再进 **Layer 3**。
2. **纵向对比（端侧差异）**：
   - 浏览器网页版也打不开？→ 排除客户端缓存问题，聚焦网络与代理层。
   - 网页版正常，仅桌面端或 CLI 异常？→ 重点查 **Layer 1.2**（CLI/桌面端环境变量残留）、**Layer 2.3**（WebSocket 长连接断流）与 **Layer 3**（客户端日志/UWP 隔离）。
3. **核查官方服务状态页（排除服务端宕机）**：
   - OpenAI（ChatGPT / API / Codex）：`https://status.openai.com`
   - Anthropic（Claude / Claude Code）：`https://status.claude.com`
   - Google Cloud / Gemini：`https://status.cloud.google.com`

---

## Layer 1：本机环境、环境变量残留与代理接管层核查

### 1.1 系统时钟同步检查
TLS 1.3 与 WebSocket 握手对时间偏差极敏感，本机与服务器时间相差超过 **90 秒** 会直接导致握手失败或频繁断流。确认系统已开启自动同步时间（NTP）。

### 1.2 进程/终端代理环境变量与私有 `.env` 残留检查（只读）
许多桌面端与 CLI 工具不会读取浏览器插件或 PAC 脚本，若残留旧的死端口变量（如 `127.0.0.1:7898`），会导致网页正常但客户端/CLI 无限重连或报 `ECONNREFUSED` / `os error 10061`。

- **Windows（PowerShell）**：
  ```powershell
  Get-ChildItem Env: | Where-Object { $_.Name -match '^(HTTP|HTTPS|ALL|NO)_PROXY$|^NODE_EXTRA_CA_CERTS$|^CODEX_CA_CERTIFICATE$|^GODEBUG$' }
  if (Test-Path "$env:USERPROFILE\.codex\.env") { Get-Content "$env:USERPROFILE\.codex\.env" | Select-String -Pattern 'PROXY|CA_' }
  ```
- **macOS / Linux（POSIX Shell）**：
  ```bash
  env | grep -iE '^(http|https|all|no)_proxy=|^NODE_EXTRA_CA_CERTS=|^CODEX_CA_CERTIFICATE=|^GODEBUG='
  [ -f "$HOME/.codex/.env" ] && grep -iE 'PROXY|CA_' "$HOME/.codex/.env"
  ```

> 注意：若变量中存在指向已关闭端口的地址，或 `HTTPS_PROXY` 使用了裸 `socks5://`（部分 CLI 流式接口要求 `http://`），先记录并在确认后清理或修正。

### 1.3 代理客户端发现与接管状态核查（不假设用户用 Clash）
先执行只读发现命令，自动识别用户当前使用的代理/VPN 客户端类别与可控能力分级（`Tier 1` / `Tier 2` / `Tier 3`）：

```bash
node "<skill_dir>/scripts/run_check.mjs" --discover
```

- **Tier 1（API 可控）**：Clash / Mihomo 系、sing-box（`clash_api`）、Hiddify、Surge 等已开放控制接口 → 后续可直接列分组、自动批量扫描并经确认后一键切换复测。
- **Tier 2（本地端口型）**：V2RayN / v2rayA / Nekoray / Shadowsocks / 机场定制客户端 → 后续按实际监听端口体检，需换节点时引导用户切换或配合 `--web` 监听自动测。
- **Tier 3（TUN / 商业 VPN / 企业代理）**：无本地控制接口 → 直接体检当前链路，重点查路由接管、地区、证书与环境变量层。
- **接管状态核查要点**：确认系统代理已正确指向本地监听端口（无浏览器插件冲突）；确认 TUN 虚拟网卡处于运行状态（若休眠后持续 `0.00 B/s`，视为假死信号）；未开 TUN 时排查 Windows UWP 沙盒环回隔离。

---

## Layer 2：节点出口、分流一致性与传输协议层取证

### 2.1 运行内嵌体检引擎
使用统一入口脚本执行深度检测（支持加 `--json` 便于程序化分析）：

```bash
node "<skill_dir>/scripts/run_check.mjs" --env
```

重点记录 4 类证据：
1. 出口 IP 国家/地区与 IP 类型（住宅/商宽 ISP vs 机房）；
2. Google / YouTube / Gemini / Claude / ChatGPT 各平台真实视角状态；
3. 是否存在**跨区分流分叉**（如 IP 库=US 但 Claude/ChatGPT=TW）；
4. 是否存在 **IPv6 双栈泄漏**（IPv4 海外、IPv6 国内或跨区漂移）与 **DNS 出口泄漏**。

### 2.2 代理内核实时证据核对
切忌只看测速延迟。引导或只读核查代理软件（如 Clash Verge Rev / Mihomo）中的两处实时证据：
- **连接（Connections）面板**：搜索目标域名（如 `openai`、`chatgpt`、`anthropic`、`googleapis`），核实：
  - 请求**有没有进入内核**；
  - 命中了哪条规则、走了哪个策略组与具体节点；
  - 目标地址是否为 Fake-IP（`198.18.x.x`）。
- **日志（Logs）面板**：必要时建议用户临时将 `Log Level` 调至 `info` 或 `debug`，复现故障并观察 `dns failed`、`dial tcp timeout`、`handshake failed` 等直接报错。

### 2.3 传输层协议特征区分
不同连接类型对代理线路的要求完全不同：
- **普通 HTTPS 短连接**：浏览器网页首屏可打开仅能证明此类连接可用。
- **持久 WebSocket 长连接**（如 Codex `rendezvous`、实时语音与流式代理会话）：对节点协议保活和中间链路极敏感，常见现象是“网页版可开，但桌面端持续报 `websocket_error` / `unexpected_eof`”。
- **QUIC（UDP 443 / HTTP/3）**：易受运营商 UDP QoS 丢包或节点未开启 `udp: true` 影响，表现为间歇性转圈或加载停滞。

---

## Layer 3：客户端官方内置诊断与本地日志精准取证

1. **优先运行官方内置诊断工具**：
   - Claude Code：`claude doctor`
   - Google Antigravity CLI：`agy --print "diagnose" --log-file agy.log`（桌面端/IDE 可用命令 `Antigravity: Download Logs for Support`）
   - Codex CLI：`codex --verbose`
2. **只读提取客户端本地日志尾部与错误行**（路径清单见 [official-guides-and-rules.md](./official-guides-and-rules.md)），重点提取**精确错误签名（Error Signature）**，按类别快速分流：

| 错误签名特征 | 所属层与含义 | 后续方向 |
| :--- | :--- | :--- |
| `401 Unauthorized` | 登录态过期或凭据失效 | 重新登录或刷新会话（无需折腾节点） |
| `403 Forbidden` / Cloudflare 拦截 | 地区不支持、出口 IP 风控或 CF 盾 | 核查 Layer 2 地区与分流一致性，切换非港澳干净节点 |
| `407 Proxy Authentication Required` | 企业代理要求鉴权或凭据格式错误 | 检查 `HTTP_PROXY` / `HTTPS_PROXY` 认证信息与 URL 编码 |
| `429 Too Many Requests` | 账号配额耗尽或共享 IP 速率受限 | 区分账号额度与共享节点 IP 限流 |
| `500 / 502 / 503 / 504` | 上游服务故障或本地透明网关异常 | 回查 Layer 0 官方状态页与网关日志 |
| `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` / `self-signed` / TLS reset | 企业 MITM 证书拦截或后量子 TLS 大包被丢弃 | 按官方指引配置 CA 证书环境变量或测试 `GODEBUG=tlsmlkem=0` |
| `websocket_error` / `unexpected_eof` / `read_error` / `ECONNRESET` | WebSocket 长连接被节点协议、TUN 或中间防火墙掐断 | 进入 Layer 4 执行协议与 TUN 单变量对照实验 |
| `ECONNREFUSED` / `os error 10061` | 代理端口未监听或私有 `.env` 残留死端口 | 回查 Layer 1.2 与代理客户端运行状态 |

---

## Layer 4：特殊/未知问题的动态升级闭环

当报错不在常见规则表内，或常规方法未能解决时，严格执行以下 4 步闭环：

1. **提取脱敏错误签名**
   - 剔除时间戳、UUID、本机用户名、项目路径、令牌与隐私文本，提炼为简洁签名：`组件名 + 错误类型 + 原始关键报错短语`。
2. **定向检索官方权威资料**
   - 用该脱敏错误签名，优先检索对应产品的**官方文档 / 帮助中心**及**官方 GitHub Issues**（例如 `openai/codex`、`anthropics/claude-code`、`MetaCubeX/mihomo`、`clash-verge-rev/clash-verge-rev`）。
   - 确认是否属于已知版本回归、操作系统兼容 Bug 或存在官方推荐的环境变量/配置开关。
3. **设计单变量对照实验（A/B Isolation）**
   - 当存在多个可选实验方向时，用交互式选项卡把最可能命中根因的一项标为 `(Recommended)` 供用户点选。
   - 按风险从低到高，**每次只变一个变量**并复现观察错误签名是否消失或变化：
     - **实验 A（排除分流漏网）**：临时由 `规则模式` 切至 `全局模式`。
     - **实验 B（排除虚拟网卡/协议栈冲突）**：关闭 `TUN 模式` 仅开 `系统代理`，或在 `gvisor` / `mixed` / `system` 栈间对照切换。
     - **实验 C（排除单节点或单协议缺陷）**：切换到**不同地区 + 不同底层协议**（如从 `AnyTLS` 换为 `VLESS` 住宅/商宽节点）。
     - **实验 D（排除本地路由器/企业防火墙/ISP 劫持）**：临时切换手机热点进行对照测试。
4. **证据汇总与最小干预确认**
   - 向用户清晰汇报 4 要素：**观测到的日志证据 → 定位出的根因 → 官方依据/对照结果 → 拟执行的最小修改与回滚方案**。
   - 通过交互式选项卡提供具体行动选项（如「立即一键切换并复测 `(Recommended)`」「先保持现状仅看建议」），经用户点选确认后再执行修改、重测闭环；若为官方服务端或客户端版本回归，如实告知临时规避方案与等待修复建议。
