import {
  WEAK_PASSWORD_DICTIONARY_PUSH_ACTION,
  createUpgradePlan,
  jsonUpgradeSpec,
  setAdminApiToken,
} from "../src/api/admin";

// 契约测试：发布「弱口令字典下发」（中心侧）的线上契约。
//
// 不新增端点：复用通用灰度发布计划（`Control.Rollout`），只差
// `action = push-weak-password-dictionary`。这里锁住最容易漂移的四件事：
//   1. 动作字面量：与 Rust `wist_control::ACTION_PUSH_WEAK_PASSWORD_DICTIONARY` 同值；
//   2. `spec` 拼装：单组件 `wist-weak-passwords` + 版本 → `{"targets":[{component,target_version}]}`；
//   3. 创建 body 字段名（`action` / `spec` / target / 版本）；
//   4. 写操作失败必须抛错，不得回落示例。
//
// Usage: npm run test:weak-password-dictionary-push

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
  WEAK_PASSWORD_DICTIONARY_PUSH_ACTION === "push-weak-password-dictionary",
  "action 必须是 push-weak-password-dictionary（与 wist_control::ACTION_PUSH_WEAK_PASSWORD_DICTIONARY 同值）",
);

// --- 2. spec 拼装 -----------------------------------------------------------
const spec = jsonUpgradeSpec([
  { component: "wist-weak-passwords", targetVersion: "0.1.0" },
]);
assert(
  spec ===
    '{"targets":[{"component":"wist-weak-passwords","target_version":"0.1.0"}]}',
  `spec 形状不对：${spec}`,
);

// --- 3. 创建：路径 / 方法 / bearer / body 字段名 -----------------------------
recorded = [];
responder = () =>
  Response.json({
    plan_id: "plan-weak-passwords-1",
    action: "push-weak-password-dictionary",
    spec,
    deadline_at: "2026-12-27T00:00:00Z",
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
    created_at: "2026-12-27T00:00:00+00:00",
    approved_by: null,
    approved_at: null,
  });

const created = await createUpgradePlan({
  action: WEAK_PASSWORD_DICTIONARY_PUSH_ACTION,
  spec,
  targetIds: ["gw-1", "gw-2"],
  phaseCount: 1,
  deadlineAt: "2026-12-27T00:00:00Z",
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
assert(body.action === "push-weak-password-dictionary", "body.action");
assert(
  JSON.parse(body.spec).targets[0].component === "wist-weak-passwords",
  "body.spec.targets[0].component",
);
assert(
  JSON.parse(body.spec).targets[0].target_version === "0.1.0",
  "body.spec.targets[0].target_version",
);
assert(
  Array.isArray(body.target_ids) && body.target_ids.join(",") === "gw-1,gw-2",
  "body.target_ids（阶段由服务端切）",
);
assert(body.phase_count === 1, "body.phase_count");
assert(created.source === "real", "create 应取真实回执");
assert(
  created.data.action === "push-weak-password-dictionary",
  "回执带 action（批准/推进复用同一套）",
);

// --- 4. 写操作失败必须抛错，不得回落示例 ------------------------------------
for (const status of [401, 422, 500]) {
  responder = () => new Response("boom", { status });
  let threw = false;
  try {
    await createUpgradePlan({
      action: WEAK_PASSWORD_DICTIONARY_PUSH_ACTION,
      spec,
      targetIds: ["gw-1"],
      phaseCount: 1,
      deadlineAt: "2026-12-27T00:00:00Z",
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

console.log("weak-password-dictionary-push contract: OK");
