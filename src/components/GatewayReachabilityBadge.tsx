import type { Reachability } from "./gatewayReachability";
import { Badge } from "./ui";

/**
 * 可达性三值徽标（在线 / 离线 / 无上报）。
 *
 * `unknown`（没有可信数据）返回 `null`：调用方据此退回阶段徽标，而不是冒充一个状态。
 */
export function GatewayReachabilityBadge({ value }: { value: Reachability }) {
  if (value === "online") return <Badge tone="green">在线</Badge>;
  if (value === "offline") return <Badge tone="red">离线</Badge>;
  if (value === "never_reported") return <Badge tone="gray">无上报</Badge>;
  return null;
}
