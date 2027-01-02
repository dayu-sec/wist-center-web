// Agent 调查面板的**纯展示逻辑**（不放 JSX，便于契约测试）。
//
// 这几条文案是页面与“现实”的唯一接口：
//   - 任务状态是闭集（已下发 / 调查中 / 已回执 / 已过期 / 被取代），不猜测；
//   - 证据状态必须区分「没有报告」与「看不到报告」；
//   - 下发失败要给下一步动作，而不是把错误码原样扔给运维。

import {
  ApiError,
  INVESTIGATION_TOPICS,
  type AgentDataManifest,
  type AgentInvestigationEvidence,
  type LaunchAgentInvestigationInput,
} from "../api/admin";

export function topicLabel(topic: string): string {
  return INVESTIGATION_TOPICS.find((item) => item.id === topic)?.label ?? topic;
}

/** 当前题面在页面上的可下发状态（能力 ∩ 授权；旧网关/旧 agentd 未上报时不锁菜单）。 */
export function topicAvailability(
  topic: string,
  manifest: AgentDataManifest | null,
): { selectable: boolean; reason: string } {
  if (!manifest) return { selectable: true, reason: "" };
  if (
    manifest.investigationCapabilities !== null &&
    !manifest.investigationCapabilities.includes(topic)
  ) {
    return {
      selectable: false,
      reason:
        "这台 Agent 没有上报这个调查面（旧 agentd / 未实现 / 当前平台不支持）",
    };
  }
  if (
    manifest.investigationGranted !== null &&
    !manifest.investigationGranted.includes(topic)
  ) {
    return {
      selectable: false,
      reason:
        "这台机器未被授权这个调查面（去网关侧「授权 → 调查授权」勾选）",
    };
  }
  return { selectable: true, reason: "" };
}

/**
 * 调查参数字段（两个入口共用：Agent 详情「调查」面板 + 「指令」页新建调查）。
 *
 * 之前两边各写一套：标签、placeholder、上下限不一致（如 logins/weak-passwords 的 `limit`
 * 一边叫「每节最多 N 条 / 最多核对 N 个账号」一边叫「上限条数」）。统一成一份定义，
 * 改字段只改这里；`param` 与 `INVESTIGATION_TOPICS[].params`（contracts 题面元数据）同口径。
 */
export type InvestigationParamKey =
  | "top"
  | "minSize"
  | "depth"
  | "maxSeconds"
  | "since"
  | "limit"
  | "source";

export interface InvestigationParamFieldSpec {
  /** 表单字段名（`InvestigationFormFields` / `CommandFormFields` 同名）。 */
  key: InvestigationParamKey;
  /** 下发的 snake_case 参数名（与 `INVESTIGATION_TOPICS[].params` 同口径）。 */
  param: string;
  label: string;
  placeholder: string;
  kind: "integer" | "text";
  min?: number;
  max?: number;
}

const INVESTIGATION_PARAM_FIELDS: Record<
  string,
  readonly InvestigationParamFieldSpec[]
> = {
  disk: [
    {
      key: "top",
      param: "top",
      label: "列前 N 条",
      placeholder: "默认 10（最大 50）",
      kind: "integer",
      min: 1,
      max: 50,
    },
    {
      key: "minSize",
      param: "min_size",
      label: "最小文件大小（字节）",
      placeholder: "可空",
      kind: "integer",
      min: 0,
    },
    {
      key: "depth",
      param: "depth",
      label: "扫描深度",
      placeholder: "默认 16（最大 64）",
      kind: "integer",
      min: 1,
      max: 64,
    },
    {
      key: "maxSeconds",
      param: "max_seconds",
      label: "最长秒数",
      placeholder: "默认 120（最大 300）",
      kind: "integer",
      min: 1,
      max: 300,
    },
  ],
  logins: [
    {
      key: "source",
      param: "source",
      label: "来源 IP / CIDR",
      placeholder: "10.0.0.0/24",
      kind: "text",
    },
    {
      key: "since",
      param: "since",
      label: "起始时间（unix 秒）",
      placeholder: "可空",
      kind: "integer",
      min: 0,
    },
    {
      key: "limit",
      param: "limit",
      label: "每节最多 N 条",
      placeholder: "默认 50（最大 200）",
      kind: "integer",
      min: 1,
      max: 200,
    },
  ],
  "weak-passwords": [
    {
      key: "limit",
      param: "limit",
      label: "最多核对 N 个账号",
      placeholder: "默认 200（由 gateway 夹紧上限）",
      kind: "integer",
      min: 1,
    },
    {
      key: "maxSeconds",
      param: "max_seconds",
      label: "最长秒数",
      placeholder: "默认 120（最大 300）",
      kind: "integer",
      min: 1,
      max: 300,
    },
  ],
};

/** 题面对应的参数字段（无参题面返回空表；未登记的题面无字段）。 */
export function investigationParamFields(
  topic: string,
): readonly InvestigationParamFieldSpec[] {
  return INVESTIGATION_PARAM_FIELDS[topic] ?? [];
}

export interface InvestigationFormFields {
  top: string;
  minSize: string;
  depth: string;
  maxSeconds: string;
  since: string;
  limit: string;
  source: string;
}

export const EMPTY_INVESTIGATION_FORM: InvestigationFormFields = {
  top: "",
  minSize: "",
  depth: "",
  maxSeconds: "",
  since: "",
  limit: "",
  source: "",
};

function parseIntegerField(
  raw: string,
  label: string,
): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (trimmed === "") return {};
  if (!/^\d+$/.test(trimmed)) {
    return { error: `${label}必须是非负整数` };
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) {
    return { error: `${label}超出可表示范围` };
  }
  return { value };
}

/**
 * 按题面构造下发输入：只带当前题面允许的参数。
 * 空字段不下发（让 agentd 用默认值），非法整数在页面上直接报错而不是碰运气过网关。
 * 字段集合来自共享的 `investigationParamFields`（与「指令」页同一口径）。
 */
export function buildInvestigationLaunchInput(
  topic: string,
  fields: InvestigationFormFields,
  reason: string,
): { input?: LaunchAgentInvestigationInput; error?: string } {
  const input: LaunchAgentInvestigationInput = { topic };
  const draft = input as unknown as Record<string, unknown>;
  for (const spec of investigationParamFields(topic)) {
    const raw = fields[spec.key] ?? "";
    if (spec.kind === "text") {
      const text = raw.trim();
      if (text) draft[spec.key] = text;
      continue;
    }
    const parsed = parseIntegerField(raw, spec.label);
    if (parsed.error) return parsed;
    if (parsed.value !== undefined) draft[spec.key] = parsed.value;
  }
  const trimmedReason = reason.trim();
  if (trimmedReason) input.reason = trimmedReason;
  return { input };
}

/**
 * 任务进度。
 *
 * `expired` / `superseded` 虽然也带 `acked_at`，但它们**没有执行过** ——
 * 读成「已回执」会把「命令丢了」当成「做完了」（与网关队列页同一口径）。
 */
export function stateLabel(state: string): string {
  switch (state) {
    case "queued":
      return "已下发";
    case "claimed":
      return "调查中";
    case "acked":
      return "已回执";
    case "expired":
      return "已过期（未执行）";
    case "superseded":
      return "被取代";
    default:
      return state;
  }
}

/**
 * 终态结论的说法（`outcome` 是闭集）。
 *
 * `succeeded` 不单独上徽标（`已回执` 已经足够），但失败类必须说清是哪一种：
 * 「没跑」与「跑了但没成」的处置完全不同。
 */
export function outcomeLabel(outcome: string | null): string | null {
  switch (outcome) {
    case null:
      return null;
    case "succeeded":
      return "成功";
    case "failed":
      return "失败";
    case "no_uplink":
      return "无上送通道";
    case "throttled":
      return "被节流";
    case "stale":
      return "太晚取到（已失效）";
    case "unsupported":
      return "Agent 不支持";
    case "superseded":
      return "被新命令取代";
    case "expired":
      return "过期未执行";
    default:
      return outcome;
  }
}

/** 结论徽标的语气：只有“真出了问题”才用红色；等一等就会好的用琥珀色。 */
export function outcomeTone(outcome: string | null): "crit" | "warn" | null {
  switch (outcome) {
    case "failed":
    case "unsupported":
    case "no_uplink":
      return "crit";
    case "throttled":
    case "stale":
      return "warn";
    default:
      return null;
  }
}

/**
 * 证据一句话：**先分清「没有」与「看不到」**，再报内容。
 *
 * 这四种“看不到”的处置完全不同：
 *   - `not_yet_available` → 等（页面会自动重试）
 *   - `evidence_not_configured` → 去配中心 `[evidence]`
 *   - `tenant_unbound` → 先给网关绑客户
 *   - `evidence_unavailable` → 查证据服务（不是数据丢了）
 */
export function evidenceLabel(evidence: AgentInvestigationEvidence): string {
  if (evidence.available) {
    const parts = ["报告已就绪"];
    if (evidence.verdict) parts.push(evidence.verdict);
    if (evidence.sizeBytes) parts.push(formatSize(evidence.sizeBytes));
    if (evidence.retentionDays !== undefined) {
      parts.push(`还剩 ${evidence.retentionDays} 天`);
    }
    return parts.join(" · ");
  }
  switch (evidence.reason) {
    case "not_yet_available":
      return "报告同步中（已自动重试）";
    case "evidence_not_configured":
      return "证据服务未接入：只能看到任务进度";
    case "tenant_unbound":
      return "该网关还没绑定客户，读不到证据";
    case "evidence_unavailable":
      return "证据服务不可达（不是没有报告）";
    case "evidence_unauthorized":
      return "读取证据的令牌无效或已过期（换凭据，不是没有报告）";
    default:
      return "报告不可见";
  }
}

/** 闸门失败要说「下一步做什么」。 */
export function describeLaunchError(error: unknown): string {
  if (error instanceof ApiError) {
    return describeErrorCode(error.code, error.status, error.detail);
  }
  return `下发失败：${String(error)}`;
}

/**
 * 暴露面调查的灯塔探测授权回执文案。
 *
 * `queued=true`：已向哪些灯塔签发、哪些端口；`queued=false`：为什么没签发（不能只说“无授权”）。
 */
export function lightProbeSummary(
  view: {
    queued: boolean;
    reason?: string;
    portsSource?: string;
    targets?: number[];
    lighthouses?: { lighthouseId: string }[];
    expiresAt?: string;
  } | null
  | undefined,
): string | null {
  if (!view) return null;
  if (!view.queued) {
    switch (view.reason) {
      case "no_probe_ports":
        return "未签发灯塔探测授权：最近一次暴露面调查没有可用的 TCP 监听端口（先完成一次暴露面调查后再发起）。";
      case "no_customer_binding":
        return "未签发灯塔探测授权：网关还没绑定客户。";
      case "no_lighthouse_registered":
        return "未签发灯塔探测授权：没有已注册的灯塔节点。";
      case "light_disabled":
        return "未签发灯塔探测授权：中心已关闭灯塔实测（在「探测授权」页开启）。";
      default:
        return `未签发灯塔探测授权${view.reason ? `（${view.reason}）` : ""}。`;
    }
  }
  const ids = (view.lighthouses ?? [])
    .map((item) => item.lighthouseId)
    .filter(Boolean);
  const ports = (view.targets ?? []).join(", ");
  const parts = [
    ids.length > 0 ? `已向 ${ids.join("、")} 签发灯塔探测授权` : "已签发灯塔探测授权",
  ];
  if (ports) {
    parts.push(`端口 ${ports}`);
  } else if (view.portsSource === "discovered" || view.targets?.length === 0) {
    parts.push("探测端口由本次暴露面调查发现");
  }
  if (view.expiresAt) parts.push(`${view.expiresAt} 前有效`);
  return `${parts.join("，")}。`;
}

export function describeErrorCode(
  code: string | undefined,
  status: number,
  detail?: string,
): string {
  switch (code) {
    case "investigation_not_granted":
      return "这台机器没开这个调查面：先去网关侧「调查」页授予它。";
    case "investigation_not_supported":
    case "investigation_unsupported":
      return "这台机器的 agentd 还不认识这一题（多半是没升级）。";
    case "investigation_unknown_topic":
      return "中心或网关不认识这个调查题面（版本未对齐）。";
    case "investigation_topic_moved":
      return "这个题目已迁出调查通道：自检、主机清单、限时观测、进程事实各有入口。";
    case "investigation_bad_params":
      return `调查参数不适用于这一题或取值越界${detail ? `：${detail}` : "。"}`;
    case "investigation_not_allowed":
      return "本网关没有开启这个调查面（检查网关配置）。";
    case "investigation_in_flight":
      return "上一次调查还没回执，稍后再试。";
    case "investigation_quota_exceeded":
      return "这一小时的调查次数用尽，等一下再试。";
    case "agent_investigate_unsupported":
      return "该网关的 gwlinkd 版本太旧，不支持下发调查（需 ≥ 0.22）。";
    case "agent_not_found":
      return "中心还没见过这台 Agent（等它上报一次状态）。";
    case "light_not_configured":
      return "灯塔探测不可用：检查中心 [light] 配置、网关客户绑定与已注册灯塔。";
    case "light_register_failed":
      return "签发灯塔探测授权失败：检查中心存储与灯塔配置。";
    default:
      return `下发失败（${code ?? status}）：${detail ?? ""}`;
  }
}

/**
 * 中心命令回执里的网关拒绝：`result_error` 形如 `investigation_not_granted: ...`。
 * 已知码翻成下一步动作；未知码保留原文（便于排障）。
 */
export function describeDispatchError(resultError: string): string {
  const trimmed = resultError.trim();
  if (!trimmed) return "";
  const separator = trimmed.indexOf(":");
  const code = (separator >= 0 ? trimmed.slice(0, separator) : trimmed).trim();
  const detail = separator >= 0 ? trimmed.slice(separator + 1).trim() : undefined;
  const mapped = describeErrorCode(code, 0, detail);
  return mapped.startsWith("下发失败（") ? trimmed : mapped;
}

/** 报告正文格式化：解析不了就原样显示（证据正文是 JSON，但不保证）。 */
export function prettyJson(raw: string | undefined): string {
  if (!raw) return "";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

/** 与 `ui.tsx` 的 `formatBytes` 同口径，但这里不依赖组件文件（纯模块可单测）。 */
function formatSize(bytes: number): string {
  const units = ["B", "KiB", "MiB", "GiB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = unit === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unit]}`;
}
