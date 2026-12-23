#!/usr/bin/env node
/**
 * run_check.mjs —— ai-node-checker 跨平台、跨客户端统一入口脚本
 *
 * 特点：
 * - 零第三方 npm 依赖（仅使用 Node.js 标准库与系统自带 curl）
 * - 基于 import.meta.url 相对定位内嵌 gcheck 引擎，跨电脑、跨目录免配置
 * - 不绑定 Clash：自动发现 Clash/Mihomo 系、Surge、sing-box、Hiddify、V2RayN、
 *   Nekoray、Shadowsocks、机场定制客户端及商业 VPN / TUN，并分级适配操作能力
 * - 隐私保护：如需鉴权 secret，仅在内存中读取并用于本机控制器请求，绝不打印或回显
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { discoverAll } from './gcheck/lib/discover.mjs';
import * as ctrl from './gcheck/lib/controller.mjs';
import * as P from './gcheck/lib/probe.mjs';
import * as plat from './gcheck/lib/platform/index.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const GCHECK_DIR = path.join(SCRIPT_DIR, 'gcheck');
const CLI_ENTRY = path.join(GCHECK_DIR, 'bin', 'gcheck.mjs');
const WEB_ENTRY = path.join(GCHECK_DIR, 'server.mjs');

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const argVal = (flag, def = '') => {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')
    ? argv[i + 1]
    : def;
};

function printHelp() {
  console.log(`
ai-node-checker —— AI 工具代理节点体检、跨客户端发现与排错入口

用法：
  node <skill_dir>/scripts/run_check.mjs [命令 / 选项]

内置命令：
  --help, -h                         显示本帮助信息（不触发网络请求）
  --preflight                        仅执行运行环境预检（Node 版本、curl、内嵌文件完整度）
  --discover [--json]                只读发现本机代理/VPN 客户端与控制能力分级（Tier 1/2/3）
  --groups [--json]                  只读列出当前控制器所有策略组与当前节点（仅 Tier 1）
  --sweep --group <组> [--json]      自动发现控制器并批量扫描分组（结束后自动还原原节点）
  --switch --group <组> --node <节点> [--verify]
                                     切换策略组节点，可选 --verify 自动复测（仅在用户确认后调用）
  --web                              启动本地可视化网页体检面板（默认 http://127.0.0.1:7888）

可选控制器覆盖参数（用于 --groups / --sweep / --switch）：
  --controller <url>                 控制器地址，如 http://127.0.0.1:9090
  --type auto|clash|surge            控制器类型（默认 auto）
  --secret <key>                     控制器 API secret（未提供时会尝试在内存中从本机配置读取，绝不回显）

透传给 gcheck CLI 的常用选项（未匹配内置命令时自动透传）：
  (无参数)                           自动检测系统代理或活跃 TUN/VPN 虚拟网卡
  --env                              额外执行 IP 类型 / IPv6 双栈 / DNS 出口泄漏体检
  --fast                             快速模式（1 次采样，跳过重页面）
  --json                             以 JSON 格式输出机器可读报告
  --proxy <url>                      检测指定代理地址，如 http://127.0.0.1:7890
  --proxy-file <p>                   从文本文件批量检测代理列表

安全说明：
  - --discover / --groups / 日常体检保持严格只读。
  - --sweep 在 finally 阶段自动切回原节点。
  - --switch 仅在用户明确确认后由 Agent 调用，绝不在未确认时擅自修改代理。
  - 所有输出（含 --json）均不打印任何 API secret、密码或订阅链接。
`.trim());
}

function checkNodeVersion() {
  const raw = process.versions.node;
  const major = parseInt(raw.split('.')[0], 10);
  return { ok: Number.isFinite(major) && major >= 18, version: raw };
}

function checkCurl() {
  const candidates = process.platform === 'win32' ? ['curl.exe', 'curl'] : ['curl'];
  for (const bin of candidates) {
    const res = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 5000 });
    if (!res.error && res.status === 0) {
      const firstLine = (res.stdout || '').split(/\r?\n/)[0].trim();
      return { ok: true, bin, version: firstLine || 'available' };
    }
  }
  return { ok: false, bin: candidates[0], version: null };
}

function checkEmbeddedFiles() {
  const required = [
    path.join(GCHECK_DIR, 'package.json'),
    CLI_ENTRY,
    WEB_ENTRY,
    path.join(GCHECK_DIR, 'lib', 'discover.mjs'),
    path.join(GCHECK_DIR, 'lib', 'probe.mjs'),
    path.join(GCHECK_DIR, 'lib', 'controller.mjs'),
    path.join(GCHECK_DIR, 'public', 'index.html'),
  ];
  const missing = required.filter((p) => !fs.existsSync(p)).map((p) => path.relative(SCRIPT_DIR, p));
  return { ok: missing.length === 0, missing };
}

function runPreflight(printOk = true) {
  const nodeInfo = checkNodeVersion();
  const curlInfo = checkCurl();
  const filesInfo = checkEmbeddedFiles();

  let hasError = false;

  if (!nodeInfo.ok) {
    hasError = true;
    console.error(`[环境错误] 当前 Node.js 版本为 v${nodeInfo.version}，需要 >= 18。`);
    console.error('  请前往 https://nodejs.org/ 安装或升级 Node.js LTS 版本后重试。');
  } else if (printOk) {
    console.log(`[OK] Node.js: v${nodeInfo.version}`);
  }

  if (!curlInfo.ok) {
    hasError = true;
    console.error(`[环境错误] 未在 PATH 中检测到可用的 curl（已尝试 ${curlInfo.bin}）。`);
    if (process.platform === 'win32') {
      console.error('  Windows 10 1803+ / Windows 11 通常自带 curl.exe，请检查系统环境变量 PATH。');
    } else if (process.platform === 'darwin') {
      console.error('  macOS 通常自带 curl；若缺失可运行：brew install curl');
    } else {
      console.error('  Linux 请先安装 curl，例如：sudo apt install curl');
    }
  } else if (printOk) {
    console.log(`[OK] curl: ${curlInfo.bin} (${curlInfo.version})`);
  }

  if (!filesInfo.ok) {
    hasError = true;
    console.error('[环境错误] 内嵌 gcheck 引擎文件不完整，缺失：');
    filesInfo.missing.forEach((m) => console.error(`  - ${m}`));
  } else if (printOk) {
    console.log('[OK] 内嵌 gcheck 引擎文件完整（CLI + Discover + Controller + Web UI）');
  }

  if (hasError) process.exit(1);
}

/**
 * 仅在内存中从候选配置文件提取控制器地址与 secret（绝不返回到输出对象或日志中）
 */
function extractSecretsFromConfigFiles(controllerFiles = []) {
  const candidates = [];
  const seen = new Set();
  for (const item of controllerFiles) {
    if (!item?.file || !fs.existsSync(item.file)) continue;
    let text = '';
    try {
      text = fs.readFileSync(item.file, 'utf8');
    } catch {
      continue;
    }

    // Clash / Mihomo / sing-box clash_api 风格
    const ecMatch = text.match(/["']?external-controller["']?\s*:\s*["']?([^"'\r\n,}]+)/i);
    const skMatch = text.match(/^\s*["']?secret["']?\s*:\s*["']?([^"'\r\n,}]+?)["']?\s*$/im);
    if (ecMatch) {
      let rawHost = ecMatch[1].trim();
      if (rawHost.startsWith(':')) rawHost = `127.0.0.1${rawHost}`;
      rawHost = rawHost.replace(/^0\.0\.0\.0:/, '127.0.0.1:');
      const base = /^https?:\/\//i.test(rawHost) ? rawHost : `http://${rawHost}`;
      const secret = skMatch ? skMatch[1].trim() : '';
      const key = `clash|${base}|${secret}`;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push({ type: 'clash', base, secret });
      }
    }

    // Surge http-api = password@host:port 风格
    const surgeMatch = text.match(/^\s*http-api\s*=\s*([^\r\n]+)/im);
    if (surgeMatch) {
      const val = surgeMatch[1].trim();
      const atIdx = val.lastIndexOf('@');
      if (atIdx >= 0) {
        const secret = val.slice(0, atIdx).trim();
        const host = val.slice(atIdx + 1).trim();
        const base = /^https?:\/\//i.test(host) ? host : `http://${host}`;
        const key = `surge|${base}|${secret}`;
        if (!seen.has(key)) {
          seen.add(key);
          candidates.push({ type: 'surge', base, secret });
        }
      }
    }
  }
  return candidates;
}

/**
 * 解析本机控制器与内存密钥，并给出跨客户端能力分级
 */
async function resolveEnvironment() {
  const explicitCtrl = argVal('--controller');
  const explicitType = argVal('--type', 'auto');
  const explicitSecret = argVal('--secret');

  const [disc, sysProxy] = await Promise.all([
    discoverAll(),
    plat.detectSystemProxy(),
  ]);

  let controller = null;
  let activeSecret = '';
  let hasSecret = false;

  const tryConnect = async (base, type, secret) => {
    const probe = await ctrl.probeController(base, secret, type);
    if (!probe) return null;
    try {
      await ctrl.listGroups(probe.base, secret, probe.type);
      return probe;
    } catch {
      return null;
    }
  };

  if (explicitCtrl) {
    const hit = await tryConnect(explicitCtrl, explicitType, explicitSecret);
    if (hit) {
      controller = hit;
      activeSecret = explicitSecret;
      hasSecret = !!explicitSecret;
    } else if (!explicitSecret) {
      const fromFiles = extractSecretsFromConfigFiles(disc.controllerFiles);
      for (const c of fromFiles) {
        const h = await tryConnect(explicitCtrl, explicitType === 'auto' ? c.type : explicitType, c.secret);
        if (h) {
          controller = h;
          activeSecret = c.secret;
          hasSecret = !!c.secret;
          break;
        }
      }
    }
  } else {
    // 1) 先尝试无 secret 直接探测 discover 找到的控制器
    if (disc.controller) {
      const hit = await tryConnect(disc.controller.base, disc.controller.type, explicitSecret);
      if (hit) {
        controller = hit;
        activeSecret = explicitSecret;
        hasSecret = !!explicitSecret;
      }
    }
    // 2) 若失败，在内存中从本机配置文件提取 secret 重试（兼容启用了鉴权的 Clash/Mihomo/Surge）
    if (!controller) {
      const fileCandidates = extractSecretsFromConfigFiles(disc.controllerFiles);
      for (const c of fileCandidates) {
        const base = disc.controller?.base || c.base;
        const type = disc.controller?.type || c.type;
        const hit = await tryConnect(base, type, c.secret);
        if (hit) {
          controller = hit;
          activeSecret = c.secret;
          hasSecret = !!c.secret;
          break;
        }
      }
    }
    // 3) 若 discover 找到了未验证的 controller 但鉴权失败，尝试直接用配置文件的 base
    if (!controller && disc.controllerFiles?.length) {
      const fileCandidates = extractSecretsFromConfigFiles(disc.controllerFiles);
      for (const c of fileCandidates) {
        const hit = await tryConnect(c.base, c.type, c.secret);
        if (hit) {
          controller = hit;
          activeSecret = c.secret;
          hasSecret = !!c.secret;
          break;
        }
      }
    }
  }

  let capability = 'none';
  let capabilityLabel = '未检测到活跃代理或 VPN';
  if (controller) {
    capability = 'tier1-api-controllable';
    capabilityLabel = 'Tier 1：支持 API 读分组、批量扫描与确认后一键切节点';
  } else if (sysProxy || disc.ports?.some((p) => p.known)) {
    capability = 'tier2-local-proxy';
    capabilityLabel = 'Tier 2：本地代理端口可用（无外部切节点 API，支持端口体检与手动切换复测）';
  } else if (disc.tun?.active) {
    capability = 'tier3-tun-or-vpn';
    capabilityLabel = 'Tier 3：仅检测到 TUN / VPN 虚拟网卡（支持直测当前链路与环境变量/客户端层排错）';
  }

  const clientNames = [...new Set((disc.clients || []).map((c) => c.name).filter(Boolean))];
  const knownPorts = [...new Set((disc.ports || []).filter((p) => p.known).map((p) => p.port))];

  return {
    disc,
    sysProxy: sysProxy || null,
    controller,
    activeSecret,
    hasSecret,
    capability,
    capabilityLabel,
    clientNames,
    knownPorts,
  };
}

function tierGuidance(env) {
  if (env.capability === 'tier1-api-controllable') {
    return [
      '可直接运行 --groups 查看所有策略组与当前节点。',
      '发现分流分叉或异常节点时，可先用 --sweep --group "<组名>" 自动筛选（结束自动还原），经用户确认后用 --switch 一键切换并 --verify 复测。',
    ];
  }
  if (env.capability === 'tier2-local-proxy') {
    return [
      '当前客户端（如 V2RayN / Nekoray / Shadowsocks / 定制客户端）未开放 Clash/Surge 控制接口，不强行改写其内部配置。',
      '可用无参或 --proxy <端口> 体检当前节点；需换节点时请用户在客户端内点选后由 Agent 复测，或启动 --web 使用「监听切换自动测」。',
    ];
  }
  if (env.capability === 'tier3-tun-or-vpn') {
    return [
      '当前为商业 VPN / WARP / 企业隧道或无端口暴露的 TUN 模式，直接运行默认体检（--env）即可检测出口质量与泄漏。',
      '需切换地区时请在对应 VPN 客户端内操作后由 Agent 复测；证书或 TLS 兼容性问题按官方文档层排查。',
    ];
  }
  return ['未检测到正在运行的代理或 VPN，请先确认代理客户端已启动，或使用 --proxy 手动指定地址。'];
}

function formatProbeSummary(r) {
  const flag = r.level === 'pass' ? '✅' : r.level === 'warn' ? '⚠️' : '❌';
  console.log(`${flag} ${r.label}`);
  const qStr = r.ipQuality?.ok ? ` · ${r.ipQuality.label}` : '';
  const tzStr = r.ip?.timezone ? ` · ${r.ip.timezone}` : '';
  console.log(`   出口 IP     ${r.ip?.ip || '-'}  (${r.ipCountry}${r.ip?.city ? '/' + r.ip.city : ''}${qStr}${tzStr})`);
  console.log(`   Google 视角 ${r.googleSay}   （跳香港 ${r.google.hk}/${r.google.total}）`);
  if (r.youtube && !r.youtube.skipped) console.log(`   YouTube     ${r.youtube.verdict || r.youtube.err || '-'}`);
  if (r.gemini && !r.gemini.skipped && r.gemini.ok) {
    console.log(`   Gemini 页面 HTTP ${r.gemini.code}  ${r.gemini.time.toFixed(1)}s  ${Math.round(r.gemini.bytes / 1024)}KB${r.gemini.blocked ? ' (受限)' : ''}`);
  }
  if (r.claude && !r.claude.skipped) console.log(`   Claude 视角 ${r.claude.verdict || '-'}`);
  if (r.chatgpt && !r.chatgpt.skipped) console.log(`   ChatGPT视角 ${r.chatgpt.verdict || '-'}`);
  if (r.split?.checked) console.log(`   分流一致性  ${r.split.verdict}`);
  if (r.ipv6 && !r.ipv6.skipped) console.log(`   IPv6 双栈   ${r.ipv6.verdict}`);
  if (r.dns && !r.dns.skipped && r.dns.ok) console.log(`   DNS 出口    ${r.dns.verdict}`);
  console.log(`   综合结论    ${r.verdict}`);
}

async function cmdDiscover() {
  const asJson = has('--json');
  const env = await resolveEnvironment();
  const payload = {
    platform: env.disc.platform,
    capability: env.capability,
    capabilityLabel: env.capabilityLabel,
    clients: env.clientNames,
    systemProxy: env.sysProxy,
    tun: env.disc.tun || { active: false },
    knownPorts: env.knownPorts,
    controller: env.controller
      ? {
          type: env.controller.type,
          base: env.controller.base,
          version: env.controller.version,
          hasSecret: env.hasSecret,
        }
      : null,
    guidance: tierGuidance(env),
  };

  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  console.log(`平台：${payload.platform}`);
  console.log(`能力分级：${payload.capabilityLabel}`);
  console.log(`识别到的客户端：${payload.clients.length ? payload.clients.join(', ') : '无'}`);
  console.log(`系统代理：${payload.systemProxy || '未开启'}`);
  console.log(`虚拟网卡（TUN/VPN）：${payload.tun?.active ? `已开启 (${payload.tun.brand || 'TUN'})` : '未开启'}`);
  if (payload.knownPorts.length) {
    console.log(`监听中的常见代理端口：${payload.knownPorts.join(', ')}`);
  }
  if (payload.controller) {
    console.log(`控制接口：${payload.controller.type.toUpperCase()} @ ${payload.controller.base} (${payload.controller.version}) | 启用鉴权：${payload.controller.hasSecret ? '是（已于内存安全加载）' : '否'}`);
  } else {
    console.log('控制接口：未发现可用的 Clash/Surge 控制接口');
  }
  console.log('\n建议下一步：');
  payload.guidance.forEach((g) => console.log(`  - ${g}`));
}

async function cmdGroups() {
  const asJson = has('--json');
  const env = await resolveEnvironment();
  if (!env.controller) {
    console.error(`[无法列分组] 当前环境为 ${env.capability}：未检测到可用的 Clash 兼容或 Surge 控制接口。`);
    tierGuidance(env).forEach((g) => console.error(`  - ${g}`));
    process.exit(1);
  }

  const info = await ctrl.listGroups(env.controller.base, env.activeSecret, env.controller.type);
  const payload = {
    type: info.type,
    base: env.controller.base,
    mode: info.configs?.mode || null,
    mixedPort: info.configs?.mixedPort || null,
    tun: info.configs?.tun ?? null,
    groups: info.groups.map((g) => ({
      name: g.name,
      now: g.now,
      count: g.count,
      all: g.all,
    })),
  };

  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  console.log(`[${payload.type.toUpperCase()}] ${payload.base} | 模式: ${payload.mode || '-'} | 混合端口: ${payload.mixedPort || '-'}`);
  console.log(`共 ${payload.groups.length} 个策略组：\n`);
  for (const g of payload.groups) {
    console.log(`- ${g.name} (${g.count} 项)  当前 -> ${g.now || '(未选择)'}`);
  }
}

async function cmdSweep() {
  const asJson = has('--json');
  const groupName = argVal('--group');
  if (!groupName) {
    console.error('[参数缺失] --sweep 需要指定 --group "<分组名>"。可先运行 --groups 查看可用分组。');
    process.exit(1);
  }

  const env = await resolveEnvironment();
  if (!env.controller) {
    console.error(`[无法批量扫描] 当前环境为 ${env.capability}：未检测到可用的 Clash 兼容或 Surge 控制接口。`);
    tierGuidance(env).forEach((g) => console.error(`  - ${g}`));
    process.exit(1);
  }

  const info = await ctrl.listGroups(env.controller.base, env.activeSecret, env.controller.type);
  const target = info.groups.find((g) => g.name === groupName);
  if (!target) {
    console.error(`找不到分组 "${groupName}"，可用分组：`);
    info.groups.forEach((g) => console.error(`  - ${g.name} (${g.count})`));
    process.exit(1);
  }

  const mixedPort = parseInt(argVal('--mixed-port', String(info.configs?.mixedPort || 0)), 10);
  const proxyUrl = env.sysProxy || (mixedPort ? `http://127.0.0.1:${mixedPort}` : '');
  const nodes = (target.all || []).filter((n) => !/^(DIRECT|REJECT|REJECT-DROP|PASS)$/i.test(n));

  if (!asJson) {
    console.log(`[${info.type.toUpperCase()}] 正在扫描分组「${groupName}」共 ${nodes.length} 个节点（结束后自动还原为：${target.now || '原节点'}）\n`);
  }

  const out = [];
  try {
    for (const node of nodes) {
      await ctrl.switchNode(env.controller.base, groupName, node, env.activeSecret, info.type);
      await new Promise((r) => setTimeout(r, 1200));
      const r = await P.checkOne(proxyUrl, {
        samples: 1,
        gemini: false,
        youtube: false,
        claude: true,
        chatgpt: true,
        deepPage: false,
        ipQuality: false,
        label: node,
      });
      out.push(r);
      if (!asJson) {
        formatProbeSummary(r);
        console.log('');
      }
    }
  } finally {
    if (target.now) {
      try {
        await ctrl.switchNode(env.controller.base, groupName, target.now, env.activeSecret, info.type);
        if (!asJson) console.log(`[已还原] 分组「${groupName}」已恢复为原节点：${target.now}`);
      } catch (err) {
        console.error(`[还原警告] 自动切回原节点失败：${err.message}`);
      }
    }
  }

  if (asJson) {
    console.log(JSON.stringify(out, null, 2));
  }
  process.exitCode = out.some((r) => r.level === 'warn') ? 2 : 0;
}

async function cmdSwitch() {
  const groupName = argVal('--group');
  const nodeName = argVal('--node');
  const verify = has('--verify');

  if (!groupName || !nodeName) {
    console.error('[参数缺失] --switch 需要同时指定 --group "<分组名>" 与 --node "<节点名>"。');
    process.exit(1);
  }

  const env = await resolveEnvironment();
  if (!env.controller) {
    console.error(`[无法一键切换] 当前环境为 ${env.capability}：未检测到可用的 Clash 兼容或 Surge 控制接口。`);
    tierGuidance(env).forEach((g) => console.error(`  - ${g}`));
    process.exit(1);
  }

  const info = await ctrl.listGroups(env.controller.base, env.activeSecret, env.controller.type);
  const target = info.groups.find((g) => g.name === groupName);
  if (!target) {
    console.error(`找不到分组 "${groupName}"，可用分组：`);
    info.groups.forEach((g) => console.error(`  - ${g.name}`));
    process.exit(1);
  }
  if (!target.all.includes(nodeName)) {
    console.error(`分组 "${groupName}" 中不存在节点 "${nodeName}"。`);
    process.exit(1);
  }

  const prev = target.now || '(未知)';
  await ctrl.switchNode(env.controller.base, groupName, nodeName, env.activeSecret, info.type);
  console.log(`[切换成功] ${info.type.toUpperCase()} 分组「${groupName}」：${prev} -> ${nodeName}`);

  if (verify) {
    console.log('\n[复测中] 等待 1.5s 后自动执行链路复测...');
    await new Promise((r) => setTimeout(r, 1500));
    const mixedPort = info.configs?.mixedPort || 0;
    const proxyUrl = env.sysProxy || (mixedPort && !env.disc.tun?.active ? `http://127.0.0.1:${mixedPort}` : '');
    const res = await P.checkOne(proxyUrl, {
      samples: 2,
      gemini: true,
      youtube: true,
      claude: true,
      chatgpt: true,
      deepPage: true,
      ipQuality: true,
      label: `复测：${groupName} -> ${nodeName}`,
    });
    console.log('');
    formatProbeSummary(res);
    process.exitCode = res.level === 'pass' ? 0 : res.level === 'warn' ? 2 : 1;
  }
}

function forwardTo(entryPath, forwardArgs) {
  const child = spawn(process.execPath, [entryPath, ...forwardArgs], {
    stdio: 'inherit',
    cwd: GCHECK_DIR,
  });
  child.on('error', (err) => {
    console.error(`[启动失败] 无法启动子进程：${err.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
}

async function main() {
  if (has('--help') || has('-h')) {
    printHelp();
    return;
  }
  if (has('--preflight')) {
    runPreflight(true);
    return;
  }

  runPreflight(false);

  if (has('--discover')) return cmdDiscover();
  if (has('--groups')) return cmdGroups();
  if (has('--sweep')) return cmdSweep();
  if (has('--switch')) return cmdSwitch();

  if (has('--web')) {
    const rest = argv.filter((a) => a !== '--web');
    console.log('[启动] 正在启动内嵌 gcheck 本地网页体检面板（默认 http://127.0.0.1:7888）...');
    forwardTo(WEB_ENTRY, rest);
    return;
  }

  forwardTo(CLI_ENTRY, argv);
}

main().catch((err) => {
  console.error(`[执行失败] ${err?.message || err}`);
  process.exit(1);
});
