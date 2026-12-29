// 顶栏「平台 / 客户」作用域与客户视图路由的纯逻辑。
//
// 客户视图是路径的一部分（`/customers/<tenantId>/<section>`），刷新、分享链接、
// 浏览器后退都能回到同一个客户的同一个二级菜单，而不是只靠组件内 state。
// 客户选择存 sessionStorage：只在本标签页有效，退出即丢（与访问令牌同一档）。

import type { CustomerListItem } from "./api";

export type AppScope = "platform" | "customer";
export type CustomerSection =
  "nodes" | "agents" | "light-authorizations" | "addresses";

export const CUSTOMER_SECTION_LABELS: Record<CustomerSection, string> = {
  nodes: "节点",
  agents: "Agent",
  "light-authorizations": "探测授权",
  addresses: "外部 IP",
};

export const CUSTOMER_SECTIONS: readonly CustomerSection[] = [
  "nodes",
  "agents",
  "light-authorizations",
  "addresses",
];

export interface CustomerRoute {
  tenantId: string;
  section: CustomerSection;
}

const STORAGE_KEY = "wistCenterWeb.customer";

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isCustomerSection(value: string): value is CustomerSection {
  return (CUSTOMER_SECTIONS as readonly string[]).includes(value);
}

/**
 * `/customers/:tenantId[/:section]` 或客户视图内的节点/Agent 详情
 * （`/customers/:tenantId/gateways/...`）→ 客户路由；其余（含平台客户列表 `/customers`）→ `null`。
 * 未知的第三段返回 `null`，由路由兜底重定向，而不是把错误路径悄悄当成「节点」。
 */
export function parseCustomerRoute(pathname: string): CustomerRoute | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] !== "customers" || segments.length < 2) return null;
  const tenantId = decodeSegment(segments[1]);
  if (!tenantId) return null;
  if (segments.length === 2) return { tenantId, section: "nodes" };
  if (segments.length >= 4 && segments[2] === "gateways") {
    // 客户视图内点开节点 / Agent 详情：仍属于「节点」二级菜单。
    return { tenantId, section: "nodes" };
  }
  if (segments.length !== 3) return null;
  const rawSection = segments[2];
  if (!isCustomerSection(rawSection)) return null;
  return { tenantId, section: rawSection };
}

/** 客户二级菜单路径（tenantId 可能含 `/` 等字符，一律编码）。 */
export function customerSectionPath(
  tenantId: string,
  section: CustomerSection,
): string {
  return `/customers/${encodeURIComponent(tenantId)}/${section}`;
}

/** 客户视图内的节点详情基础路径（与平台 `/gateways/:id` 同一张详情页，但保留客户导航）。 */
export function customerGatewayPath(
  tenantId: string,
  gatewayId: string,
): string {
  return `/customers/${encodeURIComponent(tenantId)}/gateways/${encodeURIComponent(gatewayId)}`;
}

/** 按节点的 `gatewayId` 过滤出当前客户绑定的项（客户无绑定时返回空集）。 */
export function filterByCustomer<T extends { gatewayId: string }>(
  items: readonly T[] | undefined,
  gatewayIds: readonly string[],
): T[] {
  if (!items || items.length === 0 || gatewayIds.length === 0) return [];
  const allowed = new Set(gatewayIds);
  return items.filter((item) => allowed.has(item.gatewayId));
}

/** 从客户目录里找到指定租户；目录未加载 / 找不到返回 `null`。 */
export function findCustomer(
  customers: readonly CustomerListItem[] | undefined,
  tenantId: string,
): CustomerListItem | null {
  if (!customers) return null;
  return customers.find((customer) => customer.tenantId === tenantId) ?? null;
}

export function getActiveCustomer(): string | null {
  try {
    if (typeof window === "undefined") return null;
    const value = window.sessionStorage.getItem(STORAGE_KEY);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function setActiveCustomer(tenantId: string): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(STORAGE_KEY, tenantId);
  } catch {
    // 存不下也要在当前会话内完成跳转（只影响下次进入时的高亮）。
  }
}

export function clearActiveCustomer(): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略存储不可用。
  }
}
