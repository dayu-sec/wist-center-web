import { fetchCustomers } from "../src/api/admin";

// 契约测试：客户列表页（`GET /api/v1/admin/customers`）。
//
// 锁住几件容易漂移的事：
//   1. 端点：`/api/v1/admin/customers`；
//   2. 后端 snake_case → 页面 camelCase（含外部地址与时间字段）；
//   3. 列表信封是 `{ customers: [...] }`，也容忍直接返回数组；
//   4. 缺失/损坏的外部地址字段回落为空数组/null，不抛错。
//
// Usage: npm run test:customers

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

interface Recorded {
  url: string;
  method: string;
}

let recorded: Recorded[] = [];
let responder: () => Response = () => Response.json({});

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  recorded.push({
    url: input.toString(),
    method: (init?.method ?? "GET").toUpperCase(),
  });
  return responder();
};

const rawCustomer = {
  tenant_id: "cust-a",
  gateway_ids: ["gw-001", "gw-002"],
  external_addresses: [
    {
      ip: "203.0.113.10",
      family: "v4",
      kind: "eip",
      sharing: "dedicated",
      provider: "tencentcloud",
      external_ref: "eip-1",
      port_hints: [443, 80],
    },
  ],
  external_addresses_received_at: "2026-12-28T07:01:00Z",
  external_addresses_observed_at: "2026-12-28T07:00:00Z",
  warnings: ["addresses[1] 已跳过"],
  errors: [],
};

// --- 1. 端点 + 归一化 ----------------------------------------------------
recorded = [];
responder = () => Response.json({ customers: [rawCustomer], warnings: [] });
const customers = await fetchCustomers();
assert(recorded.length === 1, `应只发一次请求：${recorded.length}`);
assert(
  recorded[0].url === "/api/v1/admin/customers",
  `客户列表端点不对：${recorded[0].url}`,
);
assert(customers.length === 1, `应解析出 1 个客户：${customers.length}`);
const customer = customers[0];
assert(customer.tenantId === "cust-a", `tenant_id 未归一化：${customer.tenantId}`);
assert(
  customer.gatewayIds.length === 2 && customer.gatewayIds[0] === "gw-001",
  `gateway_ids 未归一化：${JSON.stringify(customer.gatewayIds)}`,
);
assert(
  customer.externalAddresses.length === 1,
  `external_addresses 未归一化：${customer.externalAddresses.length}`,
);
const address = customer.externalAddresses[0];
assert(address.ip === "203.0.113.10", `ip 不对：${address.ip}`);
assert(address.kind === "eip", `kind 不对：${address.kind}`);
assert(address.sharing === "dedicated", `sharing 不对：${address.sharing}`);
assert(address.provider === "tencentcloud", `provider 不对：${address.provider}`);
assert(address.externalRef === "eip-1", `external_ref 不对：${address.externalRef}`);
assert(
  address.portHints.length === 2 && address.portHints[0] === 443,
  `port_hints 不对：${JSON.stringify(address.portHints)}`,
);
assert(
  customer.receivedAt === rawCustomer.external_addresses_received_at,
  `received_at 未归一化：${customer.receivedAt}`,
);
assert(
  customer.observedAt === rawCustomer.external_addresses_observed_at,
  `observed_at 未归一化：${customer.observedAt}`,
);
assert(
  customer.warnings.length === 1 && customer.errors.length === 0,
  `warnings/errors 不对：${JSON.stringify(customer)}`,
);

// --- 2. 直接返回数组 + 缺省字段回落 --------------------------------------
responder = () =>
  Response.json([
    {
      tenant_id: "cust-empty",
      external_addresses: [],
      external_addresses_received_at: null,
      external_addresses_observed_at: null,
    },
  ]);
const bare = await fetchCustomers();
assert(bare.length === 1, `应解析出 1 个客户：${bare.length}`);
assert(bare[0].gatewayIds.length === 0, "缺省 gateway_ids 应为空数组");
assert(bare[0].externalAddresses.length === 0, "缺省 external_addresses 应为空数组");
assert(bare[0].receivedAt === null, "缺省 receivedAt 应为 null");
assert(bare[0].observedAt === null, "缺省 observedAt 应为 null");
assert(bare[0].warnings.length === 0 && bare[0].errors.length === 0, "缺省提示应为空");

// --- 3. 外部地址缺省字段回落 ---------------------------------------------
responder = () =>
  Response.json({
    customers: [
      {
        tenant_id: "cust-min",
        external_addresses: [{ ip: "198.51.100.7" }],
      },
    ],
  });
const minimal = await fetchCustomers();
const minimalAddress = minimal[0].externalAddresses[0];
assert(minimalAddress.family === "v4", `缺省 family 应为 v4：${minimalAddress.family}`);
assert(minimalAddress.kind === "unknown", `缺省 kind 应为 unknown：${minimalAddress.kind}`);
assert(
  minimalAddress.sharing === "unknown",
  `缺省 sharing 应为 unknown：${minimalAddress.sharing}`,
);
assert(minimalAddress.provider === null, "缺省 provider 应为 null");
assert(minimalAddress.portHints.length === 0, "缺省 port_hints 应为空");

// --- 4. 200 之外的错误要冒出来（不回落示例数据） -------------------------
responder = () => Response.json({ error: { code: "x" } }, { status: 500 });
let threw = false;
try {
  await fetchCustomers();
} catch {
  threw = true;
}
assert(threw, "非 2xx 必须抛出错误");

console.log("customers contract tests passed");
