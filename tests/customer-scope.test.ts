import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  customerGatewayPath,
  customerSectionPath,
  filterByCustomer,
  findCustomer,
  parseCustomerRoute,
} from "../src/customerScope";
import { agentDetailPath, agentListPath } from "../src/components/agentRoutes";
import { resolveGatewayTab } from "../src/components/gatewayDetailTabs";

// 契约测试：顶栏「平台 / 客户」作用域、客户选择与客户二级菜单。
//
// 锁住几件容易漂移的事：
//   1. 平台路由（含 `/customers` 客户列表）不会被误判成客户视图；
//   2. 客户路由 `/customers/:tenantId[/:section]` 的解析与编码；
//   3. 客户数据过滤只按绑定网关（不把别人的节点 / Agent 混进来）；
//   4. 顶栏「客户」必须先弹选择框，选完才跳转；侧边栏在客户视图切换为二级菜单。
//
// Usage: npm run test:customer-scope

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

// --- 1. 路由解析 ---------------------------------------------------------
assert(parseCustomerRoute("/") === null, "根路径应属于平台作用域");
assert(
  parseCustomerRoute("/customers") === null,
  "平台「客户列表」/customers 不应被判成客户视图",
);
assert(
  parseCustomerRoute("/gateways/gw-001") === null,
  "网关详情应属于平台作用域",
);
const bare = parseCustomerRoute("/customers/cust-a");
assert(
  bare?.tenantId === "cust-a" && bare.section === "nodes",
  `客户根路径应默认落在节点：${JSON.stringify(bare)}`,
);
const nodes = parseCustomerRoute("/customers/cust-a/nodes");
assert(
  nodes?.tenantId === "cust-a" && nodes.section === "nodes",
  `节点路由解析不对：${JSON.stringify(nodes)}`,
);
const agents = parseCustomerRoute("/customers/cust-a/agents");
assert(
  agents?.tenantId === "cust-a" && agents.section === "agents",
  `Agent 路由解析不对：${JSON.stringify(agents)}`,
);
const probes = parseCustomerRoute("/customers/cust-a/light-authorizations");
assert(
  probes?.tenantId === "cust-a" && probes.section === "light-authorizations",
  `探测授权路由解析不对：${JSON.stringify(probes)}`,
);
const addresses = parseCustomerRoute("/customers/cust-a/addresses");
assert(
  addresses?.tenantId === "cust-a" && addresses.section === "addresses",
  `外部 IP 路由解析不对：${JSON.stringify(addresses)}`,
);
const encoded = parseCustomerRoute("/customers/cust%2Fa/addresses");
assert(
  encoded?.tenantId === "cust/a" && encoded.section === "addresses",
  `租户 id 应做 percent 解码：${JSON.stringify(encoded)}`,
);
assert(
  parseCustomerRoute("/customers/cust-a/unknown") === null,
  "未知二级菜单不应被悄悄当成节点",
);
assert(
  parseCustomerRoute("/customers/cust-a/nodes/extra") === null,
  "多余路径段不应解析成客户路由",
);
assert(
  customerSectionPath("cust/a", "agents") === "/customers/cust%2Fa/agents",
  "客户二级菜单路径必须编码租户 id",
);
assert(
  customerGatewayPath("cust/a", "gw/1") ===
    "/customers/cust%2Fa/gateways/gw%2F1",
  "客户节点详情路径必须编码租户与网关 id",
);
assert(
  parseCustomerRoute("/customers/cust-a/gateways/gw-001")?.section === "nodes",
  "客户视图内的节点详情必须仍归属「节点」二级菜单",
);
assert(
  parseCustomerRoute("/customers/cust-a/gateways/gw-001/runtime")?.tenantId ===
    "cust-a",
  "客户视图内的节点详情的 tab 路径也必须识别为客户视图",
);
assert(
  agentListPath("gw-001", "cust-a") ===
    "/customers/cust-a/gateways/gw-001/agents",
  "客户视图内的 Agent 列表路径必须带客户路由",
);
assert(
  agentDetailPath("gw-001", "a-1", "cust-a") ===
    "/customers/cust-a/gateways/gw-001/agents/a-1",
  "客户视图内的 Agent 详情路径必须带客户路由",
);
assert(
  resolveGatewayTab("/customers/cust-a/gateways/gw-001/runtime") === "runtime",
  "客户视图内节点详情也必须按路由还原分区",
);

// --- 2. 客户数据过滤 -----------------------------------------------------
const statuses = [
  { gatewayId: "gw-001", status: "online" },
  { gatewayId: "gw-002", status: "offline" },
  { gatewayId: "gw-003", status: "online" },
];
const filtered = filterByCustomer(statuses, ["gw-001", "gw-003"]);
assert(
  filtered.length === 2 &&
    filtered.every((item) => item.gatewayId !== "gw-002"),
  `应只保留客户绑定的网关：${JSON.stringify(filtered)}`,
);
assert(
  filterByCustomer(statuses, []).length === 0,
  "客户没有绑定网关时应过滤为空集",
);
assert(
  filterByCustomer(undefined, ["gw-001"]).length === 0,
  "数据未加载时应返回空集",
);
assert(
  findCustomer(
    [
      {
        tenantId: "cust-a",
        gatewayIds: ["gw-001"],
        externalAddresses: [],
        receivedAt: null,
        observedAt: null,
        warnings: [],
        errors: [],
      },
    ],
    "cust-a",
  )?.tenantId === "cust-a",
  "findCustomer 应命中指定租户",
);
assert(
  findCustomer(undefined, "cust-a") === null,
  "客户目录未加载时应返回 null",
);

// --- 3. 源码守卫：顶栏切换 / 必须选客户 / 客户二级菜单 --------------------
const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "..", "src", relative), "utf8");

const scopeSwitch = read("components/ScopeSwitch.tsx");
assert(
  scopeSwitch.includes("平台") && scopeSwitch.includes("客户"),
  "顶栏作用域切换必须包含「平台」与「客户」两项",
);
assert(
  /function handleCustomer\(\)\s*\{\s*setPickerOpen\(true\);/.test(scopeSwitch),
  "点击「客户」必须打开选客户弹层，而不是直接进入",
);
assert(
  scopeSwitch.includes("setActiveCustomer(tenantId)") &&
    scopeSwitch.includes("navigate(customerSectionPath(") &&
    scopeSwitch.includes('role="dialog"') &&
    scopeSwitch.includes('aria-modal="true"'),
  "选客户弹层必须显式选择后写入当前客户并跳转到客户路由",
);

const statusBar = read("components/AppStatusBar.tsx");
assert(
  statusBar.includes("<ScopeSwitch"),
  "顶栏状态条必须挂载 ScopeSwitch（黄框位置）",
);
assert(
  statusBar.includes('customer: "客户"') &&
    statusBar.includes("parseCustomerRoute(pathname)"),
  "面包屑必须能识别客户视图（客户 / <tenant> / <二级菜单>）",
);

const nav = read("components/GlobalTopNavigation.tsx");
assert(
  !nav.includes('label: "客户列表"'),
  "平台侧边栏不再提供「客户列表」菜单（客户视图统一从顶栏「客户」进入）",
);
assert(
  nav.includes("parseCustomerRoute(pathname)") &&
    nav.includes('customerSectionPath(tenantId, "nodes")') &&
    nav.includes('customerSectionPath(tenantId, "agents")') &&
    nav.includes('customerSectionPath(tenantId, "light-authorizations")') &&
    nav.includes('customerSectionPath(tenantId, "addresses")') &&
    nav.includes("customerContext"),
  "客户视图下侧边栏必须切换为客户二级菜单（节点 / Agent / 探测授权 / 外部 IP）并显示当前客户",
);

const app = read("App.tsx");
for (const path of [
  'path="/customers/:tenantId/nodes"',
  'path="/customers/:tenantId/agents"',
  'path="/customers/:tenantId/light-authorizations"',
  'path="/customers/:tenantId/addresses"',
]) {
  assert(app.includes(path), `App.tsx 缺少客户路由：${path}`);
}

const nodesPage = read("components/CustomerNodesPage.tsx");
assert(
  nodesPage.includes("filterByCustomer(statusData?.data, gatewayIds)") &&
    nodesPage.includes("useGatewayStatusView") &&
    nodesPage.includes('layout="list"'),
  "客户节点页必须按客户绑定网关过滤节点状态，并使用单列宽卡布局",
);
const agentsPage = read("components/CustomerAgentsPage.tsx");
assert(
  agentsPage.includes("filterByCustomer(agentsData?.data, gatewayIds)") &&
    agentsPage.includes("useAllAgents"),
  "客户 Agent 页必须按客户绑定网关过滤 Agent",
);
const addressesPage = read("components/CustomerAddressesPage.tsx");
assert(
  addressesPage.includes("findCustomer(customers, tenantId)") &&
    addressesPage.includes("CustomerCard"),
  "客户外部 IP 页必须展示当前客户的外部地址快照",
);
const lightPage = read("components/LightAuthorizationsPage.tsx");
assert(
  lightPage.includes("lockedTenantId") &&
    lightPage.includes("auth.tenantId === lockedTenantId") &&
    lightPage.includes("{lockedTenantId ? null : <LightSettingsSwitch />}"),
  "客户探测授权必须锁定当前客户、前端兜底过滤，并隐藏平台级灯塔开关",
);

console.log("customer scope contract tests passed");
