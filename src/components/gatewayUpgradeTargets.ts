/**
 * 「创建升级计划」页的目标确定口径（学 gateway-web 的「Agent 升级」，与那边同一套规则）。
 *
 * 灰度阶梯 / 阶段切分等**通用**口径在共享包 `@dayu-sec/wist-web-core`（`planPhases` /
 * `availablePhaseCounts`，中心与网关共用同一份）；本模块只保留这一页独有的
 * 「从网关机队里自动确定升级目标」。
 *
 * **不再让人逐个勾网关**：机队里排掉明确离线的，其余全部自动作为目标。理由与网关侧一致 ——
 * 离线的网关拉不到计划，把它排进金丝雀 / 批次只会把整段卡住（阶段永远不了结，推进被闸门挡住）。
 *
 * 为什么只排 `offline`、而不是「只留 online」：**未知 ≠ 离线**。中心的状态视图里可能出现非
 * `online` / `offline` 的取值（老网关自报别的词），把「不是 online」一律当离线扔掉，一次状态
 * 字段异常就会把整队目标筛空 —— 宁可把它算进目标，也别让计划悄悄少了人。
 */

/** 挑目标只需要这两列（`GatewayStatusView` 的最小子集）。 */
export interface UpgradeFleetGateway {
  gatewayId: string;
  status: string;
}

/** 目标节点类型：发布候选只保留与所选组件匹配的节点。 */
export type NodeScope = "gateway" | "lighthouse" | "any";

/**
 * 「组件 ↔ 节点类型」匹配口径（发布时过滤不匹配的节点）。
 *
 * - `wist-gateway-stack` / `galaxy-ops` / `galaxy-flow` / `wist-agentd` /
 *   `wist-approve` / `wist-knowledge` / `wist-weak-passwords`：只发**网关**节点
 *   （探灯跑的是 light-stack，不承载 agent / 知识库 / 审批 / 网关运行时）；
 * - `wist-light-stack`：只发**探灯**节点；
 * - `wist-gwlinkd`（宿主接入器自更新）与证书下发（`center-ca-g`）：两种节点都适用。
 */
export function nodeScopeForComponent(component: string): NodeScope {
  switch (component.trim()) {
    case "wist-light-stack":
      return "lighthouse";
    case "wist-gateway-stack":
    case "galaxy-ops":
    case "galaxy-flow":
    case "wist-agentd":
    case "wist-approve":
    case "wist-knowledge":
    case "wist-weak-passwords":
      return "gateway";
    default:
      return "any";
  }
}

/**
 * 按节点类型过滤发布候选。
 *
 * `lighthouseIds === undefined` 表示灯塔节点列表还没取到 / 取不到：
 * 类型未知时**不过滤**（宁可不做过滤，也不把所有节点误判成网关）。
 */
export function filterFleetByNodeScope<T extends { gatewayId: string }>(
  gateways: readonly T[],
  scope: NodeScope,
  lighthouseIds: ReadonlySet<string> | undefined,
): { gateways: T[]; mismatchedCount: number } {
  if (scope === "any" || lighthouseIds === undefined) {
    return { gateways: [...gateways], mismatchedCount: 0 };
  }
  const filtered = gateways.filter((gateway) => {
    const isLighthouse = lighthouseIds.has(gateway.gatewayId);
    return scope === "lighthouse" ? isLighthouse : !isLighthouse;
  });
  return {
    gateways: filtered,
    mismatchedCount: gateways.length - filtered.length,
  };
}

export interface GatewayUpgradeTargetSelection {
  /** 自动确定的目标（排除明确离线的，按 gateway_id 排序）。 */
  targetIds: string[];
  /** 机队台数（= 已接入并上报过、且未归档的网关，中心侧已按这两条筛过）。 */
  fleetSize: number;
  /** 被排除的离线台数。 */
  offlineCount: number;
}

/** 从机队里自动确定**升级目标**：把明确离线的排掉。 */
export function selectGatewayUpgradeTargets(
  gateways: readonly UpgradeFleetGateway[],
): GatewayUpgradeTargetSelection {
  const targetIds = gateways
    .filter((gateway) => gateway.status !== "offline")
    .map((gateway) => gateway.gatewayId)
    .sort();
  return {
    targetIds,
    fleetSize: gateways.length,
    offlineCount: gateways.length - targetIds.length,
  };
}

/**
 * 勾选 / 取消**一台**目标（返回新的、按 gateway_id 排序的列表）。
 *
 * 保持排序：中心按 `gateway_id` 排序后切片，列表顺序稳定才能让「金丝雀是哪一台」
 * 在预览与实际执行之间对得上。
 */
export function toggleGatewayTarget(
  current: readonly string[],
  gatewayId: string,
): string[] {
  const next = new Set(current);
  if (next.has(gatewayId)) {
    next.delete(gatewayId);
  } else {
    next.add(gatewayId);
  }
  return [...next].sort();
}

/** 计划目标里**没选版本**的组件（去重、保持输入顺序）。
 *
 * 中心按 `(component, target_version)` 反查已发布制品；版本留空时派生不出地址，
 * 计划下发后网关无事可做（旧 gwlinkd 甚至会静默跳过），条目永远停在「已下发」。
 * 所以「版本没选」必须在**创建前**拦住，而不是等现场发现没有反馈。
 */
export function targetsMissingVersion(
  targets: readonly { component: string; targetVersion: string }[],
): string[] {
  const missing: string[] = [];
  for (const target of targets) {
    if (!target.targetVersion.trim() && !missing.includes(target.component)) {
      missing.push(target.component);
    }
  }
  return missing;
}
