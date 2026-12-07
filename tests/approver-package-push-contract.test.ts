import {
  APPROVER_PACKAGE_PUSH_ACTION,
  createUpgradePlan,
  jsonUpgradeSpec,
  setAdminApiToken,
} from "../src/api/admin";

// 契约测试：发布 ③「审批终端包下发」（中心侧）的线上契约。
//
// ③ 不新增端点：复用通用灰度发布计划（`Control.Rollout`），只差
// `action = push-approver-package`。这里锁住最容易漂移的四件事：
//   1. 动作字面量：与 Rust `wist_control::ACTION_PUSH_APPROVER_PACKAGE` 同值；
//   2. `spec` 拼装：单组件 `wist-approve` + 版本 → `{"targets":[{component,target_version}]}`；
//   3. 创建 body 字段名（`action` / `spec` / target / 版本）；
//   4. 写操作失败必须抛错，不得回落示例。
//
// Usage: npm run test:approver-package-push

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

interface Recorded {
  url: string;
  method: string;
  authorization: string;
  body: string;
}

let recorded: Recorded[] = [];
let responder: () => Response = () => Response.json({});

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  recorded.push({
    url: input.toString(),
    method: (init?.method ?? "GET").toUpperCase(),
    authorization: headers.get("authorization") ?? "",
    body: typeof init?.body === "string" ? init.body : "",
  });
  return responder();
};

setAdminApiToken("admin-token-under-test");

// --- 1. 动作字面量：与 Rust 侧同值 ------------------------------------------
assert(
  APPROVER_PACKAGE_PUSH_ACTION === "push-approver-package",
  "action 必须是 push-approver-package（与 wist_control::ACTION_PUSH_APPROVER_PACKAGE 同值）",
);

// --- 2. spec 拼装 -----------------------------------------------------------
const spec = jsonUpgradeSpec([
  { component: "wist-approve", targetVersion: "v0.59.2-alpha" },
]);
assert(
  spec ===
    '{"targets":[{"component":"wist-approve","target_version":"v0.59.2-alpha"}]}',
  `spec 形状不对：${spec}`,
);

// --- 3. 创建：路径 / 方法 / bearer / body 字段名 -----------------------------
recorded = [];
responder = () =>
  Response.json({
    plan_id: "plan-approver-1",
    action: "push-approver-package",
    spec,
    deadline_at: "2026-12-07T00:00:00Z",
    timeout_seconds: 600,
    phases: [
      {
        phase_index: 1,
        target_ids: ["gw-1"],
        advance_rule: "manual",
        status: "pending",
      },
    ],
    batch_size: 0,
    current_phase: 0,
    status: "draft",
    created_by: "admin",
    created_at: "2026-12-06T00:00:00+00:00",
    approved_by: null,
    approved_at: null,
  });

const created = await createUpgradePlan({
  action: APPROVER_PACKAGE_PUSH_ACTION,
  spec,
  targetIds: ["gw-1", "gw-2"],
  phaseCount: 1,
  deadlineAt: "2026-12-07T00:00:00Z",
  timeoutSeconds: 600,
  batchSize: 0,
});

assert(recorded[0].url === "/api/v1/admin/rollout-plans", "create 路径");
assert(recorded[0].method === "POST", "create 必须 POST");
assert(
  recorded[0].authorization === "Bearer admin-token-under-test",
  "create 带 admin bearer",
);
const body = JSON.parse(recorded[0].body);
assert(body.action === "push-approver-package", "body.action");
assert(
  JSON.parse(body.spec).targets[0].component === "wist-approve",
  "body.spec.targets[0].component",
);
assert(
  JSON.parse(body.spec).targets[0].target_version === "v0.59.2-alpha",
  "body.spec.targets[0].target_version",
);
assert(
  Array.isArray(body.target_ids) && body.target_ids.join(",") === "gw-1,gw-2",
  "body.target_ids（阶段由服务端切）",
);
assert(body.phase_count === 1, "body.phase_count");
assert(created.source === "real", "create 应取真实回执");
assert(
  created.data.action === "push-approver-package",
  "回执带 action（批准/推进复用同一套）",
);

// --- 4. 写操作失败必须抛错，不得回落示例 ------------------------------------
for (const status of [401, 422, 500]) {
  responder = () => new Response("boom", { status });
  let threw = false;
  try {
    await createUpgradePlan({
      action: APPROVER_PACKAGE_PUSH_ACTION,
      spec,
      targetIds: ["gw-1"],
      phaseCount: 1,
      deadlineAt: "2026-12-07T00:00:00Z",
      timeoutSeconds: 600,
      batchSize: 0,
    });
  } catch {
    threw = true;
  }
  assert(
    threw,
    `createUpgradePlan 在 HTTP ${status} 时必须抛错（不得回落示例）`,
  );
}

console.log("approver-package-push contract: OK");
