/**
 * 发布页的组件清单（纯数据，不引 React —— 供页面与契约测试共用）。
 *
 * 两种「发出去」的区别在**谁决定升级**：
 * - ① 升级安装：中心决定，推到网关（宿主侧）安装；
 *   `wist-gwlinkd` 由宿主侧常驻**自更新**（覆盖自己的二进制，重启后核对版本回执）。
 * - ② Agent 包下发：只把包交给网关的包管理，升不升由网关决定。
 *
 * 这里只列 ①；`wist-agentd` 走 ②，**不得**回到 ①（否则中心会越权决定 Agent 升级）。
 */
export const UPGRADE_COMPONENTS = [
  "wist-gateway-stack",
  "galaxy-ops",
  "galaxy-flow",
  "wist-gwlinkd",
] as const;

/** ②「Agent 包下发」只发这一个组件。 */
export const AGENT_PACKAGE_COMPONENTS = ["wist-agentd"] as const;

/** 「审批终端包下发」只发这一个组件（三平台一次下发，网关的审批终端包管理取件）。 */
export const APPROVER_PACKAGE_COMPONENTS = ["wist-approve"] as const;

/** 「知识库包下发」只发这一个组件（知识库是内容包，单制品、无平台）。 */
export const KNOWLEDGE_PACKAGE_COMPONENTS = ["wist-knowledge"] as const;

/** 「弱口令字典下发」只发这一个组件（独立字典库，单制品、无平台）。 */
export const WEAK_PASSWORD_PACKAGE_COMPONENTS = [
  "wist-weak-passwords",
] as const;

/**
 * 「证书下发」可选的证书类型（与 Rust 侧 `wist_control::CERTIFICATE_KIND_*` 同值）。
 *
 * 只列中心**公开证书**（不含私钥、不含按节点签发的 intermediate）：
 * - `center-ca-g`：中心 CA-G 根（`gateway-client-ca.pem`，共享灯塔验 agent 证书链的信任锚）；
 * - `center-ca-s`：中心服务端 CA（`control-center.pem`，中心 TLS 信任锚）。
 */
export const CERTIFICATE_PUSH_KINDS = [
  {
    value: "center-ca-g",
    name: "中心 CA-G 根",
    note: "gateway-client-ca.pem · 共享灯塔验 agent 证书链的信任锚",
  },
  {
    value: "center-ca-s",
    name: "中心服务端 CA",
    note: "control-center.pem · 中心 TLS 信任锚（自签中心）",
  },
] as const;

/**
 * 网关详情页「手动升级」可选的组件。
 *
 * 只开放宿主侧这两个：
 * - `wist-gwlinkd`（gwlink）：宿主侧接入器，自更新后由服务管理器拉起；
 * - `wist-gateway-stack`：网关运行时，由 gwlinkd 驱动 gops 升级（会重建网关）。
 *
 * 不把 `galaxy-ops` / `galaxy-flow` 放进这里：它们通常跟栈一起升，逐台单独升工具需要
 * 更明确的现场判断；需要时仍可在「发布」页走批量计划。
 */
export const MANUAL_GATEWAY_UPGRADE_COMPONENTS = [
  "wist-gwlinkd",
  "wist-gateway-stack",
] as const;

/** 手动升级里的展示名（保留中心组件名，同时给出用户常用的简称）。 */
export function manualUpgradeComponentLabel(component: string): string {
  switch (component) {
    case "wist-gwlinkd":
      return "wist-gwlinkd（gwlink）";
    case "wist-gateway-stack":
      return "wist-gateway-stack（gateway-stack）";
    default:
      return component;
  }
}

/**
 * 版本 / 命名归一化：去空白 + 去前导 `v` / `V`。
 *
 * 中心 release 记录里的版本通常不带 `v`（如 `0.12.0-alpha`），而运维手敲 tag 时常带
 * `v0.12.0-alpha`；归一化后两边都能命中同一条发布记录。
 */
export function normalizeReleaseVersion(value: string): string {
  return value.trim().replace(/^[vV]/, "");
}
