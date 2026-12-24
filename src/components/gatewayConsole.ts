/**
 * 网关控制台入口：路径与不可用原因。
 *
 * 中心详情页（导航条）与运行时面板都指向 `/gateways/<id>/console/`，
 * 集中在这里避免两处各拼一遍、编码/文案走散。
 */

export interface GatewayConsoleAvailability {
  archived?: boolean | null;
  quarantined?: boolean | null;
}

/** 控制台挂载路径：网关 id 可能是手输/特殊字符，必须逐段编码。 */
export function gatewayConsolePath(gatewayId: string): string {
  return `/gateways/${encodeURIComponent(gatewayId)}/console/`;
}

/** 隔离 / 归档的网关不能打开控制台（与中心代理侧拒绝条件一致）。 */
export function gatewayConsoleUnavailableReason(
  state: GatewayConsoleAvailability,
): string | null {
  if (state.quarantined) return "网关已隔离，解除隔离后才能打开控制台";
  if (state.archived) return "网关已归档，取消归档后才能打开控制台";
  return null;
}
