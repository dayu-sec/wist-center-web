// 契约测试：数据清单在**卡片/详情页**上的排序与计数口径。
//
// 为什么钉：这是「用户第一眼看到什么」的规则。改错了不会报错，只会安静地把问题面
// 藏起来（例如降级项排到后面），或者把「已暂停」算成故障。
//
// Usage: npm run test:agent-manifest-presentation

import type {
  AgentCollectionEntry,
  AgentCollectionReason,
  AgentInvestigationEntry,
} from "../src/api";
import {
  collectionDetailText,
  collectionProblems,
  collectionSeverity,
  investigationProblems,
  sortCollectionBySeverity,
} from "../src/components/agentManifestPresentation";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function entry(
  family: string,
  result: string | null,
  status = "active",
  structured?: {
    prerequisites?: string | null;
    reasons?: AgentCollectionReason[] | null;
  },
): AgentCollectionEntry {
  return {
    family,
    workId: `w-${family}`,
    status,
    planVersion: 1,
    acknowledgedVersion: 1,
    collectionPrerequisites: structured?.prerequisites ?? null,
    collectionResult: result,
    collectionReasons: structured?.reasons ?? null,
    collectionTargets: null,
    inputs: [],
  };
}

function investigation(topic: string, overall: string): AgentInvestigationEntry {
  return {
    commandId: `c-${topic}-${overall}`,
    topic,
    observedAt: "2026-01-01T00:00:00Z",
    overall,
    verdict: overall,
    findingsOk: 1,
    findingsWarn: 0,
    findingsFail: 0,
    findingsUnknown: 0,
    judged: true,
  };
}

// 1) 严重度：失败 > 降级 > 未上报/待观测(null) > 待就绪 > 正常 > 已暂停。
assert(
  collectionSeverity(entry("F", "failure")) > collectionSeverity(entry("F", "partial")),
  "失败应高于降级",
);
assert(
  collectionSeverity(entry("F", "partial")) > collectionSeverity(entry("F", null)),
  "降级应高于未上报",
);
assert(
  collectionSeverity(entry("F", null)) >
    collectionSeverity(entry("F", "cancelled", "active", { prerequisites: "blocked" })),
  "未上报应高于待就绪",
);
assert(
  collectionSeverity(entry("F", "cancelled", "active", { prerequisites: "blocked" })) >
    collectionSeverity(entry("F", "success")),
  "待就绪应高于正常",
);
assert(
  collectionSeverity(entry("F", "success")) > collectionSeverity(entry("F", "cancelled")),
  "正常应高于已暂停",
);

// 2) 排序：问题面在前，暂停在最后；同严重度保持原顺序（稳定排序）。
const sorted = sortCollectionBySeverity([
  entry("ok-one", "success"),
  entry("paused-one", "cancelled"),
  entry("partial-one", "partial"),
  entry("failed-one", "failure"),
  entry("ok-two", "success"),
]);
assert(
  sorted.map((e) => e.family).join(",") ===
    "failed-one,partial-one,ok-one,ok-two,paused-one",
  `排序不对：${sorted.map((e) => e.family).join(",")}`,
);
// 不改原数组（缓存里是同一份对象，排序就地改会污染别处）。
const original = [entry("a", "success"), entry("b", "failure")];
sortCollectionBySeverity(original);
assert(original[0].family === "a", "排序不应就地修改入参");

// 3) 段头/摘要计数：暂停不算问题；success 不计数；null/pending 都算「未上报」。
const problems = collectionProblems([
  entry("a", "failure"),
  entry("b", "partial"),
  entry("c", "partial"),
  entry("d", null),
  entry("e", "pending"),
  entry("f", "success"),
  entry("g", "failure", "paused"),
  entry("h", "success", "paused"),
]);
assert(
  problems.failed === 1 && problems.degraded === 2 && problems.unreported === 2,
  `问题计数不对：${JSON.stringify(problems)}`,
);

// 4) 空入参：退化成零，不抛。
const none = collectionProblems([]);
assert(
  none.failed === 0 && none.degraded === 0 && none.unreported === 0,
  "空清单不应有问题计数",
);
assert(
  investigationProblems([]).failed === 0 && investigationProblems([]).warned === 0,
  "空清单不应有调查计数",
);

// 5) 调查结论计数：大小写不敏感；ok/unknown 不计。
const inv = investigationProblems([
  investigation("a", "FAIL"),
  investigation("b", "warn"),
  investigation("c", "Warn"),
  investigation("d", "ok"),
  investigation("e", "unknown"),
]);
assert(inv.failed === 1 && inv.warned === 2, `调查计数不对：${JSON.stringify(inv)}`);

// 6) 新模型：待就绪不是失败；部分失败仍算降级；未观测算未上报。
const blocked = entry("blocked", "cancelled", "active", {
  prerequisites: "blocked",
  reasons: [{ kind: "missing_tool", subject: "smartctl", detail: "工具缺失" }],
});
const partial = entry("partial", "partial");
const pending = entry("pending", "pending", "active", { prerequisites: "blocked" });
assert(
  collectionSeverity(blocked) === 2,
  `待就绪严重度不对：${collectionSeverity(blocked)}`,
);
assert(
  collectionSeverity(partial) === 4,
  `部分失败严重度不对：${collectionSeverity(partial)}`,
);
assert(
  collectionSeverity(pending) === 3,
  `待观测严重度不对：${collectionSeverity(pending)}`,
);
const structured = collectionProblems([blocked, partial, pending]);
assert(
  structured.failed === 0 && structured.degraded === 1 && structured.unreported === 2,
  `新模型计数不对：${JSON.stringify(structured)}`,
);
assert(
  collectionDetailText(blocked) === "smartctl: 工具缺失",
  `原因文本不对：${collectionDetailText(blocked)}`,
);
assert(
  collectionDetailText(partial) === null,
  "没有 reasons 时原因文本必须是 null",
);

console.log("agent manifest presentation contract test passed");
