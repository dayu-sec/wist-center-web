import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cancelUpgradePlan } from "../src/api/admin";

// 契约测试：发布执行页「取消」计划。
//
// 锁住四件容易漂移的事：
//   1. 端点：`POST /api/v1/admin/rollout-plans/cancel`，body `{ plan_id }`；
//   2. 归一化回执的 `status: canceled`；
//   3. 写操作不回落示例：失败必须抛错；
//   4. 页面：未终结（draft / rolling）计划有取消按钮，已终结 / 已归档没有。
//
// Usage: npm run test:plan-cancel

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

interface Recorded {
  url: string;
  method: string;
  body: string;
}

let recorded: Recorded[] = [];
let responder: () => Response = () => Response.json({});

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  recorded.push({
    url: input.toString(),
    method: (init?.method ?? "GET").toUpperCase(),
    body: typeof init?.body === "string" ? init.body : "",
  });
  return responder();
};

const canceledPlan = {
  plan_id: "plan-cancel-1",
  action: "upgrade",
  spec: '{"targets":[{"component":"wist-gateway-stack","target_version":"0.1.28"}]}',
  deadline_at: null,
  timeout_seconds: 0,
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
  status: "canceled",
  created_by: "admin",
  created_at: "2026-10-27T00:00:00+00:00",
  approved_by: null,
  approved_at: null,
  archived_at: null,
};

// --- 1. 取消端点：路径 / 方法 / body / 归一化 -------------------------------
recorded = [];
responder = () => Response.json(canceledPlan);
const result = await cancelUpgradePlan({ planId: "plan-cancel-1" });
assert(recorded.length === 1, `取消应只发一次请求，实际 ${recorded.length}`);
assert(
  recorded[0].url === "/api/v1/admin/rollout-plans/cancel",
  `取消路径不对：${recorded[0].url}`,
);
assert(recorded[0].method === "POST", `取消必须是 POST：${recorded[0].method}`);
assert(
  recorded[0].body === JSON.stringify({ plan_id: "plan-cancel-1" }),
  `取消 body 不对：${recorded[0].body}`,
);
assert(result.source === "real", "取消是写操作，不能回落示例数据");
assert(
  result.data.status === "canceled",
  `状态应为 canceled：${result.data.status}`,
);

// --- 2. 写操作不回落示例：失败必须抛错 --------------------------------------
recorded = [];
responder = () =>
  Response.json({ error: { code: "plan_not_cancelable" } }, { status: 409 });
let rejected = false;
try {
  await cancelUpgradePlan({ planId: "plan-completed" });
} catch {
  rejected = true;
}
assert(rejected, "取消失败必须抛错，不能伪装成成功回执");

// --- 3. 源码守卫：页面提供取消按钮并接上 hook --------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "..", "src", relative), "utf8");
const page = read("components/UpgradePlanApprovePage.tsx");
assert(
  page.includes("useCancelUpgradePlan") &&
    page.includes("className={styles.cancelButton}") &&
    page.includes("取消中…") &&
    page.includes('plan.status === "draft" || plan.status === "rolling"'),
  "发布执行页必须对未终结计划提供取消按钮并调用取消 hook",
);

console.log("plan cancel contract: OK");
