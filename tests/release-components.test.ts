import {
  AGENT_PACKAGE_COMPONENTS,
  APPROVER_PACKAGE_COMPONENTS,
  KNOWLEDGE_PACKAGE_COMPONENTS,
  MANUAL_GATEWAY_UPGRADE_COMPONENTS,
  WEAK_PASSWORD_PACKAGE_COMPONENTS,
  UPGRADE_COMPONENTS,
  manualUpgradeComponentLabel,
  normalizeReleaseVersion,
} from "../src/components/releaseComponents";
import { RELEASE_TARGETS, PACKAGE_CATEGORIES } from "../src/components/packageTargets";

// 契约测试：发布页「发什么 / 谁决定升级」的组件清单。
//
// 这几条最容易漂移，而且漂了不会报错、只会表现为「页面里选不到某个组件」或
// 「中心越权决定 Agent 升级」：
//   1. ① 升级安装必须包含 `wist-gwlinkd`（自更新通道）；
//   2. `wist-agentd` 只能走 ②，绝不能回到 ①；
//   3. ① 里每个组件都必须在包管理里有对应的托管目标（否则选不到版本）；
//   4. 清单不得有重复项；
//   5. `wist-approve` 与 wist-agentd 同口径托管（三平台），但既不进 ① 也不归 ②。
//
// Usage: npm run test:release-components

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

const upgrade = [...UPGRADE_COMPONENTS];

assert(
  upgrade.includes("wist-gwlinkd"),
  "① 升级安装必须包含 wist-gwlinkd（宿主侧常驻自更新）",
);
assert(
  !upgrade.includes("wist-agentd"),
  "wist-agentd 只能走 ② Agent 包下发，不能出现在 ① 升级安装",
);
assert(
  AGENT_PACKAGE_COMPONENTS.length === 1 &&
    AGENT_PACKAGE_COMPONENTS[0] === "wist-agentd",
  `② 只发 wist-agentd：${AGENT_PACKAGE_COMPONENTS.join(",")}`,
);
assert(
  APPROVER_PACKAGE_COMPONENTS.length === 1 &&
    APPROVER_PACKAGE_COMPONENTS[0] === "wist-approve",
  `③ 只发 wist-approve：${APPROVER_PACKAGE_COMPONENTS.join(",")}`,
);

assert(
  new Set(upgrade).size === upgrade.length,
  `① 组件清单不得重复：${upgrade.join(",")}`,
);
assert(
  new Set(AGENT_PACKAGE_COMPONENTS).size === AGENT_PACKAGE_COMPONENTS.length,
  `② 组件清单不得重复：${AGENT_PACKAGE_COMPONENTS.join(",")}`,
);

// ① 的每个组件都必须在包管理里可托管 —— 否则发布页的版本下拉永远是空的。
const managed = new Set(RELEASE_TARGETS.map((target) => target.component));
// 包管理组件不得重复：RELEASE_TARGETS 的唯一性
assert(
  managed.size === RELEASE_TARGETS.length,
  `包管理组件不得重复：${RELEASE_TARGETS.map((target) => target.component).join(",")}`,
);

// 安装包录入页按四类分组：系统 / 服务 / 工具 / 知识库；每个组件都要归到其中一类。
const categoryValues = PACKAGE_CATEGORIES.map((item) => item.value);
assert(
  JSON.stringify(categoryValues) ===
    JSON.stringify(["system", "service", "tool", "knowledge"]),
  `安装包分类顺序应为 系统/服务/工具/知识库：${categoryValues.join(",")}`,
);
for (const target of RELEASE_TARGETS) {
  assert(
    categoryValues.includes(target.category),
    `组件 ${target.component} 的分类非法：${target.category}`,
  );
}
for (const category of categoryValues) {
  assert(
    RELEASE_TARGETS.some((target) => target.category === category),
    `分类 ${category} 下没有组件`,
  );
}
const systemComponents = RELEASE_TARGETS.filter(
  (target) => target.category === "system",
).map((target) => target.component);
assert(
  systemComponents.includes("wist-gateway-stack") &&
    systemComponents.includes("wist-light-stack"),
  `系统分类应包含 gateway-stack 与 light-stack：${systemComponents.join(",")}`,
);
for (const component of UPGRADE_COMPONENTS) {
  assert(managed.has(component), `包管理缺少 ① 组件 ${component} 的托管目标`);
}
for (const component of AGENT_PACKAGE_COMPONENTS) {
  assert(managed.has(component), `包管理缺少 ② 组件 ${component} 的托管目标`);
}
for (const component of APPROVER_PACKAGE_COMPONENTS) {
  assert(managed.has(component), `包管理缺少 ③ 组件 ${component} 的托管目标`);
}
assert(
  KNOWLEDGE_PACKAGE_COMPONENTS.length === 1 &&
    KNOWLEDGE_PACKAGE_COMPONENTS[0] === "wist-knowledge",
  `③ 只发 wist-knowledge：${KNOWLEDGE_PACKAGE_COMPONENTS.join(",")}`,
);
for (const component of KNOWLEDGE_PACKAGE_COMPONENTS) {
  assert(managed.has(component), `包管理缺少 ③ 组件 ${component} 的托管目标`);
}
// 知识库是单制品（包名无 target-triple），不应带平台槽位。
const knowledge = RELEASE_TARGETS.find(
  (target) => target.component === "wist-knowledge",
);
assert(knowledge !== undefined, "包管理缺少 wist-knowledge 目标");
assert(
  knowledge?.platforms === undefined,
  "wist-knowledge 是单制品，不应带 platforms",
);

// 弱口令字典是独立字典库（单制品、无平台）：安装包页要有它自己的录入标签。
const weakPasswords = RELEASE_TARGETS.find(
  (target) => target.component === "wist-weak-passwords",
);
assert(weakPasswords !== undefined, "包管理缺少 wist-weak-passwords 目标");
assert(
  weakPasswords?.name === "弱口令字典",
  `弱口令字典目标名称不对：${weakPasswords?.name}`,
);
assert(
  weakPasswords?.platforms === undefined,
  "wist-weak-passwords 是单制品，不应带 platforms",
);
assert(
  WEAK_PASSWORD_PACKAGE_COMPONENTS.length === 1 &&
    WEAK_PASSWORD_PACKAGE_COMPONENTS[0] === "wist-weak-passwords",
  `弱口令字典下发只发 wist-weak-passwords：${WEAK_PASSWORD_PACKAGE_COMPONENTS.join(",")}`,
);
for (const component of WEAK_PASSWORD_PACKAGE_COMPONENTS) {
  assert(
    managed.has(component),
    `包管理缺少弱口令字典下发组件 ${component} 的托管目标`,
  );
}

// wist-agentd 是多平台组件，额外包含 Windows x86_64 制品。
const agentd = RELEASE_TARGETS.find(
  (target) => target.component === "wist-agentd",
);
assert(agentd !== undefined, "包管理缺少 wist-agentd 目标");
assert(
  agentd?.platforms?.length === 4,
  `wist-agentd 必须是四平台目标，实际 ${agentd?.platforms?.length ?? 0}`,
);
const agentdTriples = (agentd?.platforms ?? []).map((slot) => slot.id).sort();
assert(
  JSON.stringify(agentdTriples) ===
    JSON.stringify([
      "aarch64-apple-darwin",
      "aarch64-unknown-linux-musl",
      "x86_64-pc-windows-msvc",
      "x86_64-unknown-linux-musl",
    ]),
  `wist-agentd 平台 triple 不对：${agentdTriples.join(",")}`,
);

// 每个多平台组件的 platform triple 必须唯一。
for (const component of [
  "wist-agentd",
  "wist-approve",
  "galaxy-ops",
  "galaxy-flow",
  "wist-gwlinkd",
]) {
  const target = RELEASE_TARGETS.find((item) => item.component === component);
  const ids = (target?.platforms ?? []).map((slot) => slot.id);
  assert(
    ids.length > 0 && new Set(ids).size === ids.length,
    `${component} 平台槽位缺失或重复：${ids.join(",")}`,
  );
}

// gwlinkd 是多平台组件（宿主侧按平台取件）：发布页一次必须录满三平台。
const gwlinkd = RELEASE_TARGETS.find(
  (target) => target.component === "wist-gwlinkd",
);
assert(gwlinkd !== undefined, "包管理缺少 wist-gwlinkd 目标");
assert(
  gwlinkd?.platforms?.length === 3,
  `wist-gwlinkd 必须是三平台目标，实际 ${gwlinkd?.platforms?.length ?? 0}`,
);

// 审批终端（wist-approve）与 agentd 同口径：三平台一次录入；它走 ③ 审批终端包下发，
// 既不由中心直接升级（①），也不走 Agent 包下发（②）。
const approve = RELEASE_TARGETS.find(
  (target) => target.component === "wist-approve",
);
assert(approve !== undefined, "包管理缺少 wist-approve 目标");
assert(
  approve?.platforms?.length === 3,
  `wist-approve 必须是三平台目标，实际 ${approve?.platforms?.length ?? 0}`,
);

// galaxy-ops 已不再发布 macOS 制品：只要求两个 Linux musl 平台。
const ops = RELEASE_TARGETS.find((target) => target.component === "galaxy-ops");
assert(ops !== undefined, "包管理缺少 galaxy-ops 目标");
assert(
  ops?.platforms?.length === 2,
  `galaxy-ops 必须是两平台目标，实际 ${ops?.platforms?.length ?? 0}`,
);
const opsTriples = (ops?.platforms ?? []).map((slot) => slot.id).sort();
assert(
  JSON.stringify(opsTriples) ===
    JSON.stringify([
      "aarch64-unknown-linux-musl",
      "x86_64-unknown-linux-musl",
    ]),
  `galaxy-ops 平台 triple 不对：${opsTriples.join(",")}`,
);
// 平台 triple 必须与中心 `required_platforms` / 网关分发白名单逐字对得上；
// 写错不会报错，只会在现场取件时 404。
const approveTriples = (approve?.platforms ?? []).map((slot) => slot.id).sort();
assert(
  JSON.stringify(approveTriples) ===
    JSON.stringify([
      "aarch64-apple-darwin",
      "aarch64-unknown-linux-musl",
      "x86_64-unknown-linux-musl",
    ]),
  `wist-approve 平台 triple 不对：${approveTriples.join(",")}`,
);
assert(
  !upgrade.includes("wist-approve"),
  "wist-approve 的发布页入口是 ③，不能出现在 ① 升级安装",
);
assert(
  !(AGENT_PACKAGE_COMPONENTS as readonly string[]).includes("wist-approve"),
  "wist-approve 不归 ② Agent 包下发管",
);
assert(
  APPROVER_PACKAGE_COMPONENTS[0] === "wist-approve",
  "③ 审批终端包下发只发 wist-approve",
);

// gateway-stack 是单制品（包名无 target-triple），不应带平台槽位。
const stack = RELEASE_TARGETS.find(
  (target) => target.component === "wist-gateway-stack",
);
assert(stack !== undefined, "包管理缺少 wist-gateway-stack 目标");
assert(
  stack?.platforms === undefined,
  "wist-gateway-stack 是单制品，不应带 platforms",
);

// light-stack（探灯运行时）同口径：单制品、无平台，展示名 WarpLightStack。
const lightStack = RELEASE_TARGETS.find(
  (target) => target.component === "wist-light-stack",
);
assert(lightStack !== undefined, "包管理缺少 wist-light-stack 目标");
assert(
  lightStack?.name === "WarpLightStack",
  `light-stack 目标名称不对：${lightStack?.name}`,
);
assert(
  lightStack?.platforms === undefined,
  "wist-light-stack 是单制品，不应带 platforms",
);
assert(
  upgrade.includes("wist-light-stack"),
  "① 升级安装必须包含 wist-light-stack（探灯运行时升级）",
);

// 网关详情页「手动升级」只开放 gwlink + gateway-stack，且两者必须也在 ① 里。
assert(
  MANUAL_GATEWAY_UPGRADE_COMPONENTS.length === 2 &&
    MANUAL_GATEWAY_UPGRADE_COMPONENTS.includes("wist-gwlinkd") &&
    MANUAL_GATEWAY_UPGRADE_COMPONENTS.includes("wist-gateway-stack"),
  `手动升级组件应为 gwlinkd + gateway-stack：${MANUAL_GATEWAY_UPGRADE_COMPONENTS.join(",")}`,
);
for (const component of MANUAL_GATEWAY_UPGRADE_COMPONENTS) {
  assert(
    upgrade.includes(component),
    `手动升级组件 ${component} 必须同时是 ① 升级组件`,
  );
}

// 展示名保留中心组件名，同时给出用户常用简称。
assert(
  manualUpgradeComponentLabel("wist-gwlinkd").includes("gwlink"),
  manualUpgradeComponentLabel("wist-gwlinkd"),
);
assert(
  manualUpgradeComponentLabel("wist-gateway-stack").includes("gateway-stack"),
  manualUpgradeComponentLabel("wist-gateway-stack"),
);

// 版本 / 命名归一化：去空白 + 去前导 v/V；其余原样。
assert(
  normalizeReleaseVersion("  v0.12.0-alpha  ") === "0.12.0-alpha",
  normalizeReleaseVersion("  v0.12.0-alpha  "),
);
assert(
  normalizeReleaseVersion("V0.12.0-alpha") === "0.12.0-alpha",
  normalizeReleaseVersion("V0.12.0-alpha"),
);
assert(
  normalizeReleaseVersion("0.12.0-alpha") === "0.12.0-alpha",
  normalizeReleaseVersion("0.12.0-alpha"),
);

console.log("release components: OK");
