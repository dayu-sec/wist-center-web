import { useMemo } from "react";
import { useGatewayInstances } from "../hooks";
import type { UpgradeFleetGateway } from "./gatewayUpgradeTargets";

export interface DispatchableFleet<T extends UpgradeFleetGateway> {
  /** 去掉隔离后的机队（发布计划 / 包下发的候选）。 */
  gateways: T[];
  /** 被排掉的台数（已隔离），页面用来说明「为什么少了这几台」。 */
  quarantinedCount: number;
}

/**
 * 把机队裁成**可下发**的那部分：隔离中的网关不进候选。
 *
 * 隔离信息只在**实例视图**里（状态视图用的是 `wist-control` 的 `GatewayRuntimeStatus`，
 * 不带隔离字段），所以这里多拉一份实例列表做交集。
 *
 * 为什么不只是「让中心 409 兜底」：候选里留着一台必然被拒的机器，操作员会先选中、
 * 提交、再收到错误 —— 把不可行状态从界面上拿掉，比事后解释便宜。
 */
export function useDispatchableFleet<T extends UpgradeFleetGateway>(
  gateways: readonly T[],
): DispatchableFleet<T> {
  // `includeArchived = true`：隔离与归档正交，已归档的网关也可能同时被隔离。
  const { data } = useGatewayInstances(true);
  const quarantinedIds = useMemo(
    () =>
      new Set(
        (data?.data ?? [])
          .filter((instance) => instance.quarantinedAt)
          .map((instance) => instance.gatewayId),
      ),
    [data],
  );
  const dispatchable = useMemo(
    () => gateways.filter((gateway) => !quarantinedIds.has(gateway.gatewayId)),
    [gateways, quarantinedIds],
  );
  return {
    gateways: dispatchable,
    quarantinedCount: gateways.length - dispatchable.length,
  };
}
