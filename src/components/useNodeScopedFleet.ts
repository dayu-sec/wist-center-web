import { useMemo } from "react";
import { useLighthouseNodes } from "../hooks";
import {
  filterFleetByNodeScope,
  nodeScopeForComponent,
  type NodeScope,
} from "./gatewayUpgradeTargets";

export interface NodeScopedFleet<T extends { gatewayId: string }> {
  /** 与组件匹配的节点（未做隔离 / 离线过滤）。 */
  gateways: T[];
  /** 因节点类型与组件不匹配而排掉的台数（页面用来说明「为什么少了这几台」）。 */
  mismatchedCount: number;
  scope: NodeScope;
}

/**
 * 按组件把机队裁成**类型匹配**的那部分：
 * 网关组件不发给探灯节点，灯塔组件不发给网关节点（见 `nodeScopeForComponent`）。
 *
 * 探灯身份来自中心 `lighthouse_nodes`（`kind=internet` 的 `node_gateway_id`）；
 * 列表未取到 / 取不到时不禁用过滤（退化为原机队），避免把真实探灯误当成网关。
 */
export function useNodeScopedFleet<T extends { gatewayId: string }>(
  gateways: readonly T[],
  component: string,
): NodeScopedFleet<T> {
  const { data: lighthouseNodes } = useLighthouseNodes();
  const lighthouseIds = useMemo(
    () =>
      lighthouseNodes === undefined
        ? undefined
        : new Set(
            lighthouseNodes
              .filter((node) => node.kind === "internet")
              .map((node) => node.nodeGatewayId),
          ),
    [lighthouseNodes],
  );
  const scope = nodeScopeForComponent(component);
  return useMemo(() => {
    const filtered = filterFleetByNodeScope(gateways, scope, lighthouseIds);
    return { ...filtered, scope };
  }, [gateways, scope, lighthouseIds]);
}
