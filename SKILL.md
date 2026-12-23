---
name: ai-node-checker
description: >-
  AI 工具代理节点体检、批量筛选与证据驱动型连接故障排查。基于内嵌的零依赖 gcheck 引擎，
  从 Google / YouTube / Gemini / Claude / ChatGPT 真实视角检测节点可用性、出口 IP 纯净度、
  跨区分流分叉及 IPv6/DNS 泄漏，支持对接 Clash/Mihomo/Surge 分组批量筛节点、启动本地网页
  体检面板，并按“五层排查流程 + 各家官方排错规范”定位 Codex/ChatGPT/Claude/Antigravity
  等工具的疑难连接问题。Use whenever the user asks to check AI proxy nodes, diagnose
  ChatGPT/Codex/Claude/Gemini/Antigravity connection issues, test IPv6/DNS/WebRTC leaks,
  launch the node-check web dashboard, or sweep Clash/Surge groups for reliable AI nodes.
---

# AI 节点体检与连接排错（ai-node-checker）

基于内嵌的零依赖 `gcheck` 引擎（[LICENSE](./scripts/gcheck/LICENSE)），采用**“五层证据驱动完整排查流程 + 各家官方文档校准规则”**双层架构，提供从日常体检、批量筛节点到疑难故障定位的完整闭环。

## Prerequisites（环境与依赖）

- **跨平台支持**：Windows 10/11、macOS、Linux（无需 `npm install`）。
- **前置依赖**：
  - **Node.js ≥ 18**（脚本入口会自动预检，缺失或版本过低时给出提示）
  - **系统自带 `curl`**（Windows 10 1803+ / macOS / 大多数 Linux 默认自带）
- **核心入口**：[run_check.mjs](./scripts/run_check.mjs)（相对路径自定位内嵌 `gcheck` 引擎，可直接跨机复制整个 Skill 目录）。

## 安全与只读边界（必守）

1. **默认只读**：日常链路体检与日志/配置核查均不修改系统或代理软件设置。
2. **批量扫描自动还原**：调用 Clash / Mihomo / Surge 控制器批量测分组时，内嵌引擎会在 `finally` 阶段自动切回原节点；执行前应简短告知用户会短暂切换测试并自动恢复。
3. **修改前先确认**：查明问题后先展示证据链与最小干预建议，**严禁擅自永久修改代理分组/配置文件，也严禁擅自强杀客户端进程**（如 Codex / ChatGPT / Claude / Clash）。
4. **隐私红线**：排查本地代理配置或日志时，仅提取必要字段与脱敏错误签名；**严禁在回复中输出任何订阅 URL、节点密码、UUID、Cookie 或 API secret**。

## 交互式选项卡询问规范（必守）

- **凡遇不确定项或操作确认，一律使用交互式选项卡提问**：当出现以下任一情况时，**必须调用宿主 Agent 原生的交互式选择题/选项卡工具（如 `ask_question` / `AskUserQuestion`）**让用户点选，不要在后台盲猜，也不要只丢一段纯文字让用户手打回复：
  - 任务目标模糊（如：仅测当前链路 vs 批量筛分组 vs 排查特定客户端报错）；
  - 发现多个候选代理客户端或监听端口，不确定以哪个为准；
  - 存在多个候选策略组（如同时有 `AI`、`Google`、`Main Proxy`、`GLOBAL`），不确定要扫描或切换哪个；
  - 排错过程中需要在多个单变量对照实验间做选择；
  - 已查明根因，准备执行任何修改或重启操作（如 `--switch --verify` 一键切节点、清理环境变量死端口、重启客户端）。
- **选项卡编写要求**：每次聚焦最关键的决策（推荐单次 1 题）；把基于证据判断出的最优方案放在第一项并标注 `(Recommended)`，用大白话写清每个选项会做什么及影响。
- **跨平台降级保底**：仅当宿主平台确实不提供原生交互式选择题工具时，才退化为清晰的编号单选列表（1 / 2 / 3）。

## 核心工作流

先确认用户需求属于以下哪种模式；涉及命令路径时，以实际定位到的本 Skill 目录替换 `<skill_dir>`。

### 模式 A：当前链路快速 / 深度体检

适用场景：用户想了解当前节点是否适合 AI 工具、是否送中、存在跨区分流分叉或 IPv6/DNS 泄漏。

1. 执行深度体检（推荐带 `--env`，需要二次结构化分析时加 `--json`）：
   ```bash
   node "<skill_dir>/scripts/run_check.mjs" --env
   ```
   仅需快速确认可用性时可改用 `--fast`；指定本地代理端口时可加 `--proxy http://127.0.0.1:7890`。
2. 对照 [official-guides-and-rules.md](./references/official-guides-and-rules.md) 解读报告并汇报：
   - 出口 IP 地区与类型（住宅/商宽 ISP vs 机房）；
   - Google / YouTube / Gemini / Claude / ChatGPT 各平台真实视角状态；
   - 是否存在**跨区分流分叉**、**IPv6 双栈泄漏**或 **DNS 泄漏**；
   - 明确的可操作修复建议。

### 模式 B：跨客户端环境发现与批量筛选最优 AI 节点

适用场景：不确定用户装的是哪种代理软件，或想自动扫出当前最稳、无分叉、支持 AI 的节点。

1. **先只读发现环境与能力分级**（不假设用户一定使用 Clash，自动兼容 Clash/Mihomo 系、Surge、sing-box、Hiddify、V2RayN、Nekoray、Shadowsocks、定制客户端及商业 VPN）：
   ```bash
   node "<skill_dir>/scripts/run_check.mjs" --discover
   ```
2. **根据分级分流**：
   - **Tier 1（API 可控：Clash 系 / sing-box `clash_api` / Hiddify / Surge）**：
     - 先用 `--groups` 只读列出策略组与当前节点（密钥仅在内存中读取，绝不回显）；
     - 若存在多个候选策略组且用户未指定，先用**交互式选项卡**让用户点选要扫描的分组（同时说明会短暂切换测试并自动还原），确认后再运行：
       ```bash
       node "<skill_dir>/scripts/run_check.mjs" --sweep --group "<group_name>" --json
       ```
     - 过滤港/澳/大陆及失败/分叉节点，优先推荐**无分流分叉、住宅/商宽 ISP、延迟低、协议稳定（如 VLESS/Trojan/SS/VMess）**的节点排序。
   - **Tier 2（V2RayN / Nekoray / 定制客户端等）**：无外部切节点 API，按实测端口执行 `--proxy` 体检；引导用户在客户端手动切节点后复测，或用 `--web` 开启「监听切换自动测」。
   - **Tier 3（商业 VPN / WARP / 企业代理）**：直接执行模式 A 体检，给出地区切换与证书/环境变量层建议。

### 确认后一键修复与跨客户端自适应（Tier 1 / Tier 2 / Tier 3）

遵循**「先取证汇报 → 交互式选项卡请用户点选确认 → 执行最小修复并自动复测」**原则（严禁未确认擅自改动配置或强杀进程）：

- **Tier 1 一键切节点并自动复测**：用户明确确认后，直接运行（无需用户手动翻代理界面）：
  ```bash
  node "<skill_dir>/scripts/run_check.mjs" --switch --group "<group_name>" --node "<node_name>" --verify
  ```
- **Tier 2 / Tier 3 可代劳项**：经用户确认后，可协助清理/修正环境变量死端口（如 `~/.codex/.env`）、配置官方兼容变量（如 `NODE_EXTRA_CA_CERTS` / `CODEX_CA_CERTIFICATE` / `GODEBUG=tlsmlkem=0`）或重启僵死客户端并复测。
- **仍需用户手动完成的边界**：操作系统 UAC 管理员提权弹窗（服务模式/网卡驱动/UWP 工具保存）、Cloudflare 真人验证框、以及账号重新登录授权。

### 模式 C：AI 工具连接与疑难故障排查（核心五层流程）

适用场景：ChatGPT / Codex / Claude / Antigravity 网页或桌面端打不开、卡灰屏、流量 `0.00 B/s`、TLS/证书报错、环境变量残留或 WebSocket 断流。

**务必先读取** [diagnostic-workflow.md](./references/diagnostic-workflow.md)（完整方法论）与 [official-guides-and-rules.md](./references/official-guides-and-rules.md)（四家官方依据与速查表），严格按 **Layer 0 → Layer 4** 自底向上取证，不跳步盲猜：

1. **Layer 0（定界与状态页）**：区分影响范围（全局/仅 AI/单家）与端侧（网页/桌面/CLI），先核查对应厂商官方状态页。
2. **Layer 1（环境与接管层）**：核查系统时钟同步、代理环境变量/私有 `.env` 死端口残留，以及系统代理/TUN/UWP 接管状态。
3. **Layer 2（出口与协议层）**：运行模式 A 体检，结合代理软件 `Connections` 与 `Logs` 核实命中规则与传输层特征（HTTPS / WebSocket 长连接 / QUIC UDP 443）。
4. **Layer 3（官方诊断与日志）**：优先调用官方内置诊断（如 `claude doctor`、`agy --print "diagnose"`、`codex --verbose`），只读提取本地日志中的精确错误签名。
5. **Layer 4（特殊/未知问题动态升级闭环）**：对不在常见规则表内或常规方法无效的问题，执行「提取脱敏错误签名 → 定向检索官方文档与官方 GitHub Issues → 设计单变量 A/B 对照实验 → 汇总证据链与最小改动方案待用户确认」。

### 模式 D：启动本地可视化网页体检面板

适用场景：用户想在图形界面手动体检、查看原始证据或测浏览器 WebRTC/时区泄漏。

1. 先运行预检确认环境正常：
   ```bash
   node "<skill_dir>/scripts/run_check.mjs" --preflight
   ```
2. 启动本地网页服务（可后台运行或提示用户在终端启动）：
   ```bash
   node "<skill_dir>/scripts/run_check.mjs" --web
   ```
3. 告知用户打开浏览器访问 `http://127.0.0.1:7888` 使用（停止该服务即可关闭）。

## 验证与输出要求

- 遇到运行异常或环境疑问时，先执行 `node "<skill_dir>/scripts/run_check.mjs" --preflight`。
- 最终回复统一用**简洁中文**按「**结论与根因判断 → 关键证据（探测/日志/官方依据） → 下一步最小建议**」组织，不倾倒无关原始日志。
