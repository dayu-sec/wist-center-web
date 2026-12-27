import {
  CERTIFICATE_PUSH_ACTION,
  createUpgradePlan,
  jsonUpgradeSpec,
  setAdminApiToken,
} from "../src/api/admin";
import { CERTIFICATE_PUSH_KINDS } from "../src/components/releaseComponents";

// 契约测试：发布「证书下发」（中心侧）的线上契约。
//
// 不新增端点：复用通用灰度发布计划（`Control.Rollout`），只差
// `action = push-certificate`。这里锁住最容易漂移的几件事：
//   1. 动作字面量：与 Rust `wist_control::ACTION_PUSH_CERTIFICATE` 同值；
//   2. 证书类型字面量：与 `wist_control::CERTIFICATE_KIND_*` 同值，且不重复；
//   3. `spec` 拼装：只有证书类型、**不带 target_version**（中心派发时按证书指纹填）；
//   4. 创建 body 字段名与失败行为。
//
// Usage: npm run test:certificate-push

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
  CERTIFICATE_PUSH_ACTION === "push-certificate",
  "action 必须是 push-certificate（与 wist_control::ACTION_PUSH_CERTIFICATE 同值）",
);

// --- 2. 证书类型闭集 --------------------------------------------------------
const kindValues = CERTIFICATE_PUSH_KINDS.map((kind) => kind.value);
assert(
  JSON.stringify(kindValues) === JSON.stringify(["center-ca-g"]),
  `证书类型集合不对（仅 center-ca-g，CA-S 不走发布计划下发）：${kindValues.join(",")}`,
);
assert(
  new Set(kindValues).size === kindValues.length,
  "证书类型不得重复",
);
for (const kind of CERTIFICATE_PUSH_KINDS) {
  assert(kind.name.trim() !== "", `证书类型 ${kind.value} 缺展示名`);
  assert(kind.note.trim() !== "", `证书类型 ${kind.value} 缺说明`);
}

// --- 3. spec 拼装：不带 target_version --------------------------------------
const spec = jsonUpgradeSpec([
  { component: "center-ca-g", targetVersion: "" },
]);
assert(
  spec === '{"targets":[{"component":"center-ca-g"}]}',
  `spec 形状不对（证书无发布版本，不应带 target_version）：${spec}`,
);

// --- 4. 创建：路径 / 方法 / bearer / body 字段名 -----------------------------
recorded = [];
responder = () =>
  Response.json({
    plan_id: "plan-certificate-1",
    action: "push-certificate",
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
  action: CERTIFICATE_PUSH_ACTION,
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
assert(body.action === "push-certificate", "body.action");
assert(
  JSON.parse(body.spec).targets[0].component === "center-ca-g",
  "body.spec.targets[0].component",
);
assert(
  JSON.parse(body.spec).targets[0].target_version === undefined,
  "证书下发不应带 target_version",
);
assert(
  Array.isArray(body.target_ids) && body.target_ids.join(",") === "gw-1,gw-2",
  "body.target_ids（阶段由服务端切）",
);
assert(body.phase_count === 1, "body.phase_count");
assert(created.source === "real", "create 应取真实回执");
assert(created.data.action === "push-certificate", "回执带 action");

// --- 5. 写操作失败必须抛错，不得回落示例 ------------------------------------
for (const status of [401, 422, 500]) {
  responder = () => new Response("boom", { status });
  let threw = false;
  try {
    await createUpgradePlan({
      action: CERTIFICATE_PUSH_ACTION,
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

console.log("certificate-push contract: OK");
