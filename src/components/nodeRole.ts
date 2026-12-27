import type { LighthouseNodeView } from "../api";

/**
 * 节点类型展示：网关 vs 探灯。
 *
 * 数据来自中心 `lighthouse_nodes`（灯塔节点用同一套 gateway mTLS 身份注册，
 * `node_gateway_id` = gateway_id）：
 * - `kind=internet` ⇒ 探灯（`wist-light-stack` 共享互联网灯塔）；
 * - `kind=internal` ⇒ 仍是网关（内建办公灯塔，仅作附注）；
 * - 无记录 ⇒ 网关。
 */
export function isLighthouseNode(
  lighthouse: LighthouseNodeView | null | undefined,
): boolean {
  return lighthouse?.kind === "internet";
}

export function nodeTypeLabel(
  lighthouse: LighthouseNodeView | null | undefined,
): string {
  if (lighthouse?.kind === "internet") return "探灯";
  if (lighthouse?.kind === "internal") return "网关 · 办公灯塔";
  return "网关";
}

/**
 * 按 `node_gateway_id` 建索引；同一网关注册多条时优先 `internet`（探灯身份优先）。
 * 入参 `undefined`（灯塔列表未取到 / 加载中）返回 `undefined`，让页面保留旧展示而不是把所有节点误标成网关。
 */
export function lighthouseMapByGateway(
  nodes: LighthouseNodeView[] | undefined,
): Map<string, LighthouseNodeView> | undefined {
  if (!nodes) return undefined;
  const map = new Map<string, LighthouseNodeView>();
  for (const node of nodes) {
    const existing = map.get(node.nodeGatewayId);
    if (!existing || (existing.kind !== "internet" && node.kind === "internet")) {
      map.set(node.nodeGatewayId, node);
    }
  }
  return map;
}
