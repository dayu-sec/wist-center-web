import type { Reachability } from "./gatewayReachability";

/** 网关自报健康的规范值：其它取值一律按 `unknown` 处理。 */
export type GatewayHealthValue =
  "healthy" | "degraded" | "unhealthy" | "unknown";

/**
 * 「有效」的判定结果（文档 `docs/design/gateway-instance-states.md` §3.6）。
 *
 * 它不是第四个存储字段，而是「可达 × 健康」的合成判断：
 * - 从未上报 / 没有可信数据 → 未知（不猜健康）；
 * - 离线 → 只有**上次**上报的健康值，不能当作当前状态；
 * - 在线 → 当前自报值。
 */
export type Effectiveness =
  | { kind: "unknown"; reason: "never_reported" | "no_data" }
  | { kind: "stale"; health: GatewayHealthValue }
  | { kind: "current"; health: GatewayHealthValue };

/** 健康值归一到四个规范值；旧网关 / 空值 → `unknown`。 */
export function normalizeHealth(
  value: string | null | undefined,
): GatewayHealthValue {
  if (value === "healthy" || value === "degraded" || value === "unhealthy") {
    return value;
  }
  return "unknown";
}

/**
 * 合成「有效」。
 *
 * 直接拿 `health` 当结论是错的：一台离线三天的机器，最后一次自报仍是 `healthy`，
 * 但那不是"现在有效"。反过来 `unknown` 也不等于"异常"——它是"还没数据"，处置不同。
 */
export function effectivenessOf(
  reachability: Reachability,
  health: string | null | undefined,
): Effectiveness {
  if (reachability === "never_reported") {
    return { kind: "unknown", reason: "never_reported" };
  }
  if (reachability === "unknown") {
    return { kind: "unknown", reason: "no_data" };
  }
  if (reachability === "offline") {
    return { kind: "stale", health: normalizeHealth(health) };
  }
  return { kind: "current", health: normalizeHealth(health) };
}
