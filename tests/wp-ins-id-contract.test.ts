import {
  WP_INS_ID_MAX,
  WP_INS_ID_MIN,
  parseWpInsId,
  wpInsIdLabel,
} from "../src/components/wpInsId";

// 契约测试：「绑定客户」新增的 `wp_ins_id`（wparse 事件号实例段）三条口径。
//
//   1. 取值域 100..=1123（上游 `wp-examples/core/instance_id`）：非法值在**页面**就拦住，
//      不能让 wparse 拿到越界实例号后启动失败；
//   2. wire 字段是 `wp_ins_id`（snake_case），不能写成 `wpInsId` 被后端忽略；
//   3. 旧后端不返回 `wp_ins_id` 时按“未知”展示（`—`），不能冒充 0 / undefined。
//
// Usage: npm run test:wp-ins-id

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

// ① 取值域
assert(parseWpInsId(String(WP_INS_ID_MIN)) === WP_INS_ID_MIN, "下界必须放行");
assert(parseWpInsId(String(WP_INS_ID_MAX)) === WP_INS_ID_MAX, "上界必须放行");
assert(
  parseWpInsId(String(WP_INS_ID_MIN - 1)) === null,
  "下界以下必须拒绝（实例段会落到负数）",
);
assert(
  parseWpInsId(String(WP_INS_ID_MAX + 1)) === null,
  "上界以上必须拒绝（10 bit 实例段溢出）",
);
for (const bad of ["", "  ", "abc", "100.5", "-100", "1e3", "100abc"]) {
  assert(parseWpInsId(bad) === null, `非整数必须拒绝：${JSON.stringify(bad)}`);
}
assert(parseWpInsId(" 107 ") === 107, "首尾空白应被去掉");

// ② 展示：未知值显示 `—`
assert(wpInsIdLabel(null) === "—", "null 应显示 —");
assert(wpInsIdLabel(undefined) === "—", "undefined 应显示 —");
assert(wpInsIdLabel(100) === "100", "已知值原样显示");

// ③ wire 契约：发 `wp_ins_id`，并能读回回执里的值（旧后端缺省 → null）
const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  sessionStorage: {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => store.set(key, String(value)),
    removeItem: (key: string) => store.delete(key),
  },
  dispatchEvent: () => true,
};

let postedBody: any = null;
globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
  postedBody = init?.body ? JSON.parse(String(init.body)) : null;
  return Response.json({
    gateway_id: "gw-001",
    customer_id: "cust-acme",
    status: "bound",
    bound_at: "2026-11-15T00:00:00Z",
    revision: 3,
    applied_revision: null,
    applied_at: null,
    last_error: null,
    wp_ins_id: 107,
  });
};

const { bindGatewayCustomer, fetchGatewayInstances, releaseGatewayWpInsId } =
  await import("../src/api/admin");

const binding = await bindGatewayCustomer({
  gatewayId: "gw-001",
  customerId: "cust-acme",
  wpInsId: 107,
  requestedBy: "admin",
});
assert(
  postedBody?.wp_ins_id === 107,
  `请求体应带 wp_ins_id，实际 ${JSON.stringify(postedBody)}`,
);
assert(
  postedBody?.wpInsId === undefined,
  "请求体不应出现 camelCase 的 wpInsId",
);
assert(
  binding.wpInsId === 107,
  `回执应解析出 wpInsId，实际 ${String(binding.wpInsId)}`,
);

// ④ 释放实例号：POST 到 `wp-ins-id:release`，body 只带 requested_by；回执解析释放字段。
let releaseCall: { url: string; method: string; body: any } | null = null;
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  releaseCall = {
    url: String(input),
    method: (init?.method ?? "GET").toUpperCase(),
    body: init?.body ? JSON.parse(String(init.body)) : null,
  };
  return Response.json({
    gateway_id: "gw-001",
    customer_id: "cust-acme",
    status: "released",
    bound_at: "2026-11-15T00:00:00Z",
    revision: 3,
    wp_ins_id: 107,
    wp_ins_id_released_at: "2026-11-15T01:00:00Z",
    wp_ins_id_released_by: "admin",
    applied_revision: null,
    applied_at: null,
    last_error: null,
  });
};
const released = await releaseGatewayWpInsId({
  gatewayId: "gw-001",
  requestedBy: "admin",
});
assert(
  releaseCall?.url.endsWith("/api/v1/admin/gateways/gw-001/wp-ins-id:release"),
  `释放端点不对：${releaseCall?.url}`,
);
assert(
  releaseCall?.method === "POST",
  `释放应用 POST，实际 ${releaseCall?.method}`,
);
assert(
  releaseCall?.body?.requested_by === "admin",
  `释放请求体应带 requested_by，实际 ${JSON.stringify(releaseCall?.body)}`,
);
assert(
  released.status === "released",
  `回执状态应为 released，实际 ${released.status}`,
);
assert(
  released.wpInsIdReleasedAt === "2026-11-15T01:00:00Z",
  `回执应解析 wp_ins_id_released_at，实际 ${String(released.wpInsIdReleasedAt)}`,
);
assert(
  released.wpInsIdReleasedBy === "admin",
  `回执应解析 wp_ins_id_released_by，实际 ${String(released.wpInsIdReleasedBy)}`,
);

// 旧后端不返回 wp_ins_id → null（页面显示 —，不冒充 100）
globalThis.fetch = async () =>
  Response.json({
    gateway_id: "gw-001",
    customer_id: "cust-acme",
    status: "bound",
    bound_at: "2026-11-15T00:00:00Z",
    revision: 3,
    applied_revision: null,
    applied_at: null,
    last_error: null,
  });
const legacy = await bindGatewayCustomer({
  gatewayId: "gw-001",
  customerId: "cust-acme",
  wpInsId: 100,
  requestedBy: "admin",
});
assert(
  legacy.wpInsId === null,
  `旧后端缺字段应为 null，实际 ${String(legacy.wpInsId)}`,
);
assert(
  legacy.wpInsIdReleasedAt === null && legacy.wpInsIdReleasedBy === null,
  "旧后端缺释放字段应为 null",
);

// ⑤ 实例视图：已归档实例的归档 / 释放字段必须归一化（详情页据此显示释放入口）。
let instancesUrl = "";
globalThis.fetch = async (input: RequestInfo | URL) => {
  instancesUrl = String(input);
  return Response.json([
    {
      gateway_id: "gw-001",
      instance_id: "inst-1",
      lifecycle_state: "Running",
      created_at: "2026-11-15T00:00:00Z",
      initialized_at: null,
      archived_at: "2026-11-15T02:00:00Z",
      customer_id: "cust-acme",
      binding_status: "released",
      binding_revision: 3,
      wp_ins_id: 107,
      wp_ins_id_released_at: "2026-11-15T01:00:00Z",
      wp_ins_id_released_by: "admin",
      applied_revision: null,
      applied_at: null,
      binding_last_error: null,
      reported_tenant_id: null,
    },
  ]);
};
const instances = await fetchGatewayInstances(true);
assert(
  instancesUrl.includes("include_archived=true"),
  `详情页需要已归档实例：${instancesUrl}`,
);
const item = instances.data[0];
assert(
  item.archivedAt === "2026-11-15T02:00:00Z",
  `实例应解析 archived_at，实际 ${String(item.archivedAt)}`,
);
assert(
  item.wpInsIdReleasedAt === "2026-11-15T01:00:00Z",
  `实例应解析 wp_ins_id_released_at，实际 ${String(item.wpInsIdReleasedAt)}`,
);
assert(
  item.wpInsIdReleasedBy === "admin",
  `实例应解析 wp_ins_id_released_by，实际 ${String(item.wpInsIdReleasedBy)}`,
);

console.log("wp-ins-id contract: ok");
