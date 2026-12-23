# ai-node-checker

> 自包含、零第三方依赖、跨平台的 **AI 工具代理节点体检、跨客户端自动发现与五层证据驱动排错 Agent Skill**。
> 兼容 **Antigravity / Claude Code / Cursor / Codex / Gemini CLI** 等主流支持 `SKILL.md` 的 Agent 平台。

---

## 核心能力

1. **5 平台 AI 真实视角体检**：从 **Google**（是否跳 `.hk`）、**YouTube**（是否送中）、**Gemini**、**Claude**、**ChatGPT** 真实视角检测出口地区、住宅/商宽 ISP 类型、CF 盾状态，以及**跨区分流分叉**、**IPv6 双栈泄漏**与 **DNS 出口泄漏**。
2. **跨代理客户端自动发现（不绑定 Clash）**：通过 `--discover` 自动识别本机代理/VPN 客户端并分级适配：
   - **Tier 1（API 可控）**：Clash / Mihomo 系、sing-box（`clash_api`）、Hiddify、Surge —— 支持读分组、批量扫描与确认后一键切节点复测。
   - **Tier 2（本地端口型）**：V2RayN / v2rayA / Nekoray / Shadowsocks / 机场定制客户端 —— 按实际监听端口体检，配合手动切换复测或网页端监听自动测。
   - **Tier 3（TUN / 商业 VPN / 企业代理）**：直接检测当前链路，重点排查路由接管、地区与证书/TLS 兼容性。
3. **批量筛选最优 AI 节点（自动还原）**：`--sweep` 遍历指定策略组，结束后在 `finally` 阶段自动还原原节点，按「无分叉 + 住宅/商宽 + 低延迟 + 协议稳」推荐排名。
4. **确认后一键切节点 + 自动复测**：经用户确认后执行 `--switch --group "<组>" --node "<节点>" --verify`，切换并自动复测闭环。
5. **五层证据驱动排查流程 + 官方依据**：内置 [diagnostic-workflow.md](./references/diagnostic-workflow.md)（Layer 0 → Layer 4 完整 SOP）与 [official-guides-and-rules.md](./references/official-guides-and-rules.md)（OpenAI / Anthropic / Google Antigravity / 主流代理客户端官方文档依据与高频速查表）。
6. **内置本地可视化网页体检面板**：通过 `--web` 启动本地图形界面（默认 `http://127.0.0.1:7888`），支持在浏览器查看完整报告、原始证据、WebRTC 与时区泄漏。
7. **交互式选项卡询问**：遇到多候选客户端/端口/分组、对照实验选择或修复确认时，优先调用宿主原生选择题工具让用户点选，不盲猜不擅改。

---

## 前置依赖

- **操作系统**：Windows 10/11、macOS、Linux
- **Node.js ≥ 18**（零第三方 npm 依赖，无需 `npm install`）
- **系统自带 `curl`**（Windows 10 1803+ / macOS / 大多数 Linux 默认自带）

---

## 快速安装

根目录即标准 Skill 结构（含 `SKILL.md`、`references/`、`scripts/`），支持任意主流 Agent 平台直接使用。

### 方式一：发给你的 AI 一键安装（推荐）

直接复制下面整段指令发给你正在使用的 AI Agent（Antigravity / Claude Code / Cursor / Codex 等）：

```text
请帮我安装这个 Agent Skill：https://github.com/written-egg/ai-node-checker
请将其克隆到你当前平台的全局 skills 目录（ai-node-checker 文件夹），完成后运行 scripts/run_check.mjs --preflight 验证运行环境。
```

### 方式二：命令行手动安装

```bash
# 跨平台通用（安装到当前项目，主流 Agent 均可自动识别）
git clone https://github.com/written-egg/ai-node-checker.git .agents/skills/ai-node-checker

# 或安装到全局（将 <skills_dir> 替换为下表中你所用工具的全局目录）
git clone https://github.com/written-egg/ai-node-checker.git "<skills_dir>/ai-node-checker"
```

**各主流 Agent 全局 `skills` 目录对照表：**

| Agent 平台 | 全局 `skills` 目录（`<skills_dir>`） |
| :--- | :--- |
| **Antigravity / Gemini CLI** | `~/.gemini/config/skills`（Windows：`%USERPROFILE%\.gemini\config\skills`） |
| **Claude Code** | `~/.claude/skills` |
| **Codex** | `~/.codex/skills` |
| **Cursor** | `~/.cursor/skills` |

---

## 常用命令参考

平时在对话中直接用自然语言触发即可（如“*帮我检查一下当前 AI 节点有没有分流分叉*”、“*Codex 打不开了帮我查一下*”）。也可以直接运行统一入口脚本 [run_check.mjs](./scripts/run_check.mjs)：

```bash
# 运行环境预检（Node / curl / 内嵌引擎完整度）
node scripts/run_check.mjs --preflight

# 只读发现本机代理/VPN 客户端与能力分级（Tier 1/2/3）
node scripts/run_check.mjs --discover

# 当前链路深度体检（含 IP 类型 / IPv6 / DNS 泄漏）
node scripts/run_check.mjs --env

# 只读列出所有策略组与当前选中节点（仅 Tier 1）
node scripts/run_check.mjs --groups

# 批量扫描指定分组并自动还原原节点（仅 Tier 1）
node scripts/run_check.mjs --sweep --group "<group_name>"

# 一键切换策略组节点并自动复测（仅在确认后使用）
node scripts/run_check.mjs --switch --group "<group_name>" --node "<node_name>" --verify

# 启动本地可视化网页体检面板（默认 http://127.0.0.1:7888）
node scripts/run_check.mjs --web
```

---

## 安全与隐私声明

- **默认只读**：日常体检、环境发现、列分组与日志排查均不修改任何系统或代理配置。
- **修改前必确认**：不擅自永久修改代理分组/配置文件，不擅自强杀客户端进程。
- **零密钥泄露**：控制器鉴权 `secret` 仅在内存中读取并用于本机请求，所有输出（含 `--json`）绝不打印订阅 URL、密码、UUID、Cookie 或 API secret。

---

## 致谢与许可

- 本项目整体基于 **MIT License** 开源，详见 [LICENSE](./LICENSE)。
- 内嵌的零依赖检测引擎源自 [Telecon-jp/gcheck-for-windows](https://github.com/Telecon-jp/gcheck-for-windows)（MIT License），原许可文件完整保留于 [scripts/gcheck/LICENSE](./scripts/gcheck/LICENSE)。
