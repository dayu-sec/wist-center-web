// 数据清单在**卡片上**怎么折 —— 纯逻辑，单独一处便于契约测试。
//
// 卡片只回答「有没有事」：一个总数 + 问题计数；逐条的来源、说明、份数都是详情页的事。
// 所以这里只定义两件事，它们直接决定用户第一眼看到什么，值得钉住：
//   1. 采集授权按严重度排（失败 > 降级 > 未上报 > 未知 > 正常 > 已暂停）——
//      详情页也用它，保证问题面在最前面；
//   2. 问题计数的口径（暂停不算问题；「未上报」比「正常」更该被看见）。

import type { AgentCollectionEntry, AgentInvestigationEntry } from "../api";

export interface CollectionProblems {
  failed: number;
  degraded: number;
  /** 既不是 ok / paused，也没有结论（`null` = 本机还没报过 / `unknown`）。 */
  unreported: number;
}

export interface InvestigationProblems {
  failed: number;
  warned: number;
}

/**
 * 采集授权的严重度（排序用）。
 *
 * 「还没上报」排在「正常」之前：该采的没回音，比「采着了」更该被看见。
 * 「已暂停」排最后：那是人主动关的，不是问题。
 */
/** 采集状态的语气（与网关侧同一套：ok / warn / crit / unknown）。 */
export type CollectionTone = "ok" | "warn" | "crit" | "unknown";

/** 只有真正失败 / 部分失败才用醒目色；待就绪与未观测都是信息。 */
export function collectionIsBroken(entry: AgentCollectionEntry): boolean {
  return (
    entry.collectionResult === "failure" ||
    entry.collectionResult === "partial"
  );
}

/**
 * 采集状态文案（与 gateway-web `collectionLabelOf` 同口径）。
 * 待就绪与已暂停不能当成失败，`pending` 不是未知。
 */
export function collectionLabel(entry: AgentCollectionEntry): string {
  const result = entry.collectionResult;
  if (!result) return "未上报";
  switch (result) {
    case "success":
      return "采集正常";
    case "partial":
      return "部分失败";
    case "failure":
      return "采集失败";
    case "cancelled":
      return entry.collectionPrerequisites === "blocked"
        ? "待就绪"
        : "未采集（暂停）";
    case "pending":
      return entry.collectionPrerequisites === "blocked"
        ? "待就绪（等目标）"
        : "尚未观测";
    default:
      return result;
  }
}

/** 采集状态的语气（与 gateway-web `collectionToneOf` 同口径）。 */
export function collectionTone(entry: AgentCollectionEntry): CollectionTone {
  switch (entry.collectionResult) {
    case "success":
      return "ok";
    case "partial":
      return "warn";
    case "failure":
      return "crit";
    default:
      return "unknown";
  }
}

/**
 * 「本机没有这个路径」的来源（`missing_input`）：**不适用**，不是故障。
 * 面级已经坏了（failure / partial）时返回空：原因行留给真正的原因
 * （与 gateway-web `collectionAbsentPaths` 同口径）。
 */
export function collectionAbsentPaths(entry: AgentCollectionEntry): string[] {
  if (collectionIsBroken(entry)) return [];
  return (entry.collectionReasons ?? [])
    .filter((reason) => reason.kind === "missing_input" && reason.subject)
    .map((reason) => reason.subject);
}

/**
 * 原因文本（与 gateway-web `collectionDetailText` 同口径）：
 * 面级没坏时不算 missing_input；没有原因时返回 null。
 */
export function collectionDetailText(
  entry: AgentCollectionEntry,
): string | null {
  const reasons = entry.collectionReasons ?? [];
  if (reasons.length === 0) return null;
  const broken = collectionIsBroken(entry);
  const text = reasons
    .filter((reason) => broken || reason.kind !== "missing_input")
    .map((reason) =>
      reason.subject ? `${reason.subject}: ${reason.detail}` : reason.detail,
    )
    .join("；");
  return text === "" ? null : text;
}

/** 逐目标状态文案（`collection_targets.status` 闭集）。 */
export function collectionTargetLabel(status: string): string {
  switch (status) {
    case "succeeded":
      return "成功";
    case "failed":
      return "失败";
    case "pending":
      return "等待";
    default:
      return status;
  }
}

/** 逐目标状态的语气。 */
export function collectionTargetTone(status: string): CollectionTone {
  switch (status) {
    case "succeeded":
      return "ok";
    case "failed":
      return "crit";
    default:
      return "unknown";
  }
}

export function collectionSeverity(entry: AgentCollectionEntry): number {
  switch (entry.collectionResult) {
    case "failure":
      return 5;
    case "partial":
      return 4;
    case "pending":
      return 3;
    case "cancelled":
      return entry.collectionPrerequisites === "blocked" ? 2 : 0;
    case "success":
      return 1;
    default:
      return 3;
  }
}

/** 按严重度倒序；同严重度保持网关给的顺序（`sort` 是稳定排序）。 */
export function sortCollectionBySeverity(
  entries: AgentCollectionEntry[],
): AgentCollectionEntry[] {
  return [...entries].sort((a, b) => collectionSeverity(b) - collectionSeverity(a));
}

/** 问题计数：只数**非暂停**的授权，正常的不出现在这里。 */
export function collectionProblems(
  entries: AgentCollectionEntry[],
): CollectionProblems {
  const problems: CollectionProblems = { failed: 0, degraded: 0, unreported: 0 };
  for (const entry of entries) {
    if (entry.status === "paused") continue;
    if (entry.collectionResult === "failure") problems.failed += 1;
    else if (entry.collectionResult === "partial") problems.degraded += 1;
    else if (entry.collectionResult !== "success") problems.unreported += 1;
  }
  return problems;
}

export function investigationProblems(
  entries: AgentInvestigationEntry[],
): InvestigationProblems {
  const problems: InvestigationProblems = { failed: 0, warned: 0 };
  for (const entry of entries) {
    const overall = entry.overall.toLowerCase();
    if (overall === "fail") problems.failed += 1;
    else if (overall === "warn") problems.warned += 1;
  }
  return problems;
}
