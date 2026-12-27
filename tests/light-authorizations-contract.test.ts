import {
  fetchLightAuthorizations,
  fetchLightSettings,
  updateLightSettings,
} from "../src/api/admin";

// 契约测试：客户探测授权页（`GET /api/v1/admin/lighthouse/tasks`）。
//
// 锁住四件容易漂移的事：
//   1. 端点与查询参数：`tenant_id` / `lighthouse_id` / `agent_id` / `limit`（空值不带上）；
//   2. 后端 `LighthouseTask` 的 snake_case 要归一化成页面用的 camelCase；
//   3. 列表信封是 `{ now, tasks: [...] }`，也要容忍直接返回数组；
//   4. 管理面视图不带取件号：即使响应误带 `probe_token`，页面模型也不得暴露它。
//
// Usage: npm run test:light-authorizations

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

// 后端 `api::lighthouse::admin_task_view` 的原样形状（snake_case）。
const rawTask = {
  probe_id: "prb_123",
  lighthouse_id: "internal-X4",
  vantage_id: "internal-X4",
  kind: "internal",
  tenant_id: "cust-a",
  env_id: "env-default",
  agent_id: "agent-1",
  mode: "existing_listener",
  ports: [443, 8080],
  status: "pulled",
  created_at: "2026-12-26T01:00:00+00:00",
  expires_at: "2026-12-26T01:05:00+00:00",
  pulled_at: "2026-12-26T01:00:03+00:00",
  lighthouse_endpoint: "https://internal.example:19500",
  node_gateway_id: "gw-001",
};

// --- 1. 列表：参数与归一化 ------------------------------------------------
recorded = [];
responder = () => Response.json({ now: "2026-12-26T01:00:05+00:00", tasks: [rawTask] });
const tasks = await fetchLightAuthorizations({
  tenantId: "cust-a",
  lighthouseId: "internal-X4",
  agentId: "agent-1",
  limit: 10,
});

assert(recorded.length === 1, `应只发一次请求：${recorded.length}`);
assert(
  recorded[0].url.startsWith("/api/v1/admin/lighthouse/tasks?"),
  `探测授权列表端点不对：${recorded[0].url}`,
);
for (const expected of [
  "tenant_id=cust-a",
  "lighthouse_id=internal-X4",
  "agent_id=agent-1",
  "limit=10",
]) {
  assert(
    recorded[0].url.includes(expected),
    `缺少查询参数 ${expected}：${recorded[0].url}`,
  );
}

assert(tasks.length === 1, `应解析出 1 条授权：${tasks.length}`);
const auth = tasks[0];
assert(auth.probeId === rawTask.probe_id, `probe_id 未归一化：${auth.probeId}`);
assert(
  auth.lighthouseId === rawTask.lighthouse_id,
  `lighthouse_id 未归一化：${auth.lighthouseId}`,
);
assert(auth.tenantId === rawTask.tenant_id, `tenant_id 未归一化：${auth.tenantId}`);
assert(auth.agentId === rawTask.agent_id, `agent_id 未归一化：${auth.agentId}`);
assert(auth.status === "pulled", `status 不对：${auth.status}`);
assert(
  auth.ports.length === 2 && auth.ports[0] === 443,
  `ports 不对：${JSON.stringify(auth.ports)}`,
);
assert(
  auth.pulledAt === rawTask.pulled_at,
  `pulled_at 未归一化：${auth.pulledAt}`,
);
assert(
  auth.lighthouseEndpoint === rawTask.lighthouse_endpoint,
  `lighthouse_endpoint 未归一化：${auth.lighthouseEndpoint}`,
);
assert(
  auth.nodeGatewayId === rawTask.node_gateway_id,
  `node_gateway_id 未归一化：${auth.nodeGatewayId}`,
);

// --- 2. 空查询参数不带上 ------------------------------------------------
recorded = [];
responder = () => Response.json({ tasks: [] });
await fetchLightAuthorizations({ tenantId: "  ", lighthouseId: "", limit: 50 });
assert(
  !recorded[0].url.includes("tenant_id=") &&
    !recorded[0].url.includes("lighthouse_id=") &&
    !recorded[0].url.includes("agent_id="),
  `空过滤值不应带上：${recorded[0].url}`,
);
assert(recorded[0].url.includes("limit=50"), `缺 limit：${recorded[0].url}`);

// --- 3. 容忍直接返回数组；不暴露取件号 -----------------------------------
recorded = [];
responder = () =>
  Response.json([{ ...rawTask, probe_token: "plt_secret", pulled_at: null }]);
const bare = await fetchLightAuthorizations();
assert(bare.length === 1, `应解析出 1 条授权：${bare.length}`);
assert(bare[0].pulledAt === null, `pulled_at=null 应归一化为 null`);
assert(
  !("probeToken" in (bare[0] as unknown as Record<string, unknown>)) &&
    !JSON.stringify(bare[0]).includes("plt_secret"),
  `页面模型不得暴露 probe_token：${JSON.stringify(bare[0])}`,
);

// --- 4. 200 之外的错误要冒出来（不回落示例数据） -------------------------
recorded = [];
responder = () => Response.json({ error: { code: "x" } }, { status: 500 });
let threw = false;
try {
  await fetchLightAuthorizations();
} catch {
  threw = true;
}
assert(threw, "非 200 应抛错，不能回落示例数据");

// --- 5. 运行态灯塔开关：GET / PUT -----------------------------------------
recorded = [];
responder = () =>
  Response.json({ enabled: false, updated_by: "admin", updated_at: "2026-12-27T00:00:00Z" });
const current = await fetchLightSettings();
assert(recorded.length === 1, `应只发一次 GET：${recorded.length}`);
assert(
  recorded[0].url === "/api/v1/admin/light/settings" && recorded[0].method === "GET",
  `灯塔开关端点不对：${recorded[0].method} ${recorded[0].url}`,
);
assert(current.enabled === false, `enabled 应为 false：${current.enabled}`);
assert(current.updatedBy === "admin", `updatedBy 不对：${current.updatedBy}`);
assert(current.updatedAt === "2026-12-27T00:00:00Z", `updatedAt 不对：${current.updatedAt}`);

recorded = [];
responder = () => Response.json({ enabled: true });
const saved = await updateLightSettings(true);
assert(recorded.length === 1, `应只发一次 PUT：${recorded.length}`);
assert(
  recorded[0].url === "/api/v1/admin/light/settings" && recorded[0].method === "PUT",
  `灯塔开关写端点不对：${recorded[0].method} ${recorded[0].url}`,
);
assert(saved.enabled === true, `enabled 应为 true：${saved.enabled}`);

// 缺省 enabled（如后端旧版响应）：按开启处理，避免开关显示异常。
responder = () => Response.json({});
const defaults = await fetchLightSettings();
assert(defaults.enabled === true, "缺失 enabled 字段时应按开启处理");

console.log("light-authorizations contract tests passed");
