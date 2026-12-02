import type { GatewayInstance, GatewayStatusView } from "../api";

/** 可达性：`online` / `offline` / `never_reported`；`unknown` = 判不了（没有可信数据）。 */
export type Reachability = "online" | "offline" | "never_reported" | "unknown";

/**
 * 网关此刻的可达性。
 *
 * **为什么必须是三值**：状态接口（`/gateways/status`）只包含**上报过**的网关，而且只有
 * `online` / `offline` 两值 —— 「从未上报」只能靠「不在列表里」去猜。这个缺席并不唯一：
 * 归档过滤同样会把一台**上报过**的网关从列表里拿掉。把两者都渲染成「离线」，就会把
 * 「还没接上」误读成「接上又掉了」，处置方向完全相反（一个是继续部署，一个是排障）。
 *
 * 所以优先用中心派生的 `instance.reachability`（它直接看 `last_seen_at`，能区分）。
 * `instance.reachability` 缺失（老中心）时才退回状态视图推断 —— 那条路径只能给二值，
 * 归档场景下不保证正确，属于过渡兼容，不是等价实现。
 */
export function reachabilityOf(
  instance: Pick<GatewayInstance, "reachability">,
  runtime: GatewayStatusView | null | undefined,
): Reachability {
  if (instance.reachability) return instance.reachability;
  // `undefined` = 状态视图不可信（示例数据 / 未鉴权）；`null` = 不在列表里。
  if (runtime === undefined) return "unknown";
  if (runtime === null) return "never_reported";
  return runtime.status === "online" ? "online" : "offline";
}
