// 中心「指令（Command）」资源的**纯口径**：kind 词表、状态文案与颜色、payload 构造。
//
// 单独抽成模块的原因与 `gatewayOps.ts` 一样：页面渲染不好测，但
// 「哪些指令必须显式下发」「payload 字段对不对」「未知状态怎么显示」一旦漂移，
// 页面要么把命令发成 422/409，要么把不认识的状态画成“已完成”。
//
// 词表与后端 `wist-center/src/api/commands.rs`（`KINDS`）+ `wist-contracts::agent_channel`
// 同口径；kind 与 payload 校验以中心为准，这里只是**提前**按同一口径把关，
// 让错误在点提交前就能看见。

import { INVESTIGATION_TOPICS } from "../api/admin";
import type { BadgeTone } from "./ui";

/** 页面按 kind 需要渲染哪一组表单字段。 */
export type AdminCommandFormKind =
  | "none"
  | "restart"
  | "agent-only"
  | "investigate"
  | "watch-flow"
  | "fact-extract";

export interface AdminCommandKindSpec {
  kind: string;
  label: string;
  hint: string;
  /** 高危：后端要求 `dispatch_now=false` 创建、再显式 `dispatch`。 */
  requiresExplicitDispatch: boolean;
  /** payload 必须带 `agent_id`（在网关下精确到一台 Agent）。 */
  needsAgent: boolean;
  /** 支持「全体 Agent」批量：按网关内 Agent 清单逐台展开成多条指令。 */
  supportsAllAgents?: boolean;
  /** 全体 Agent 批量时可跨多个目标网关（否则只允许单个网关）。 */
  multiGatewayBatch?: boolean;
  form: AdminCommandFormKind;
}

export const ADMIN_COMMAND_KINDS: readonly AdminCommandKindSpec[] = [
  {
    kind: "gateway.diagnose",
    label: "网关体检",
    hint: "跑一次 gops diagnose，报告留在网关（节点详情的「运行时控制」里看）。",
    requiresExplicitDispatch: false,
    needsAgent: false,
    form: "none",
  },
  {
    kind: "gateway.report-agents",
    label: "立即上报 Agent 清单",
    hint: "让网关立即上报一次 Agent 明细 / 数据清单（60s 周期之外的按需刷新）。",
    requiresExplicitDispatch: false,
    needsAgent: false,
    form: "none",
  },
  {
    kind: "gateway.restart-process",
    label: "重启网关进程",
    hint: "重启网关栈容器（gateway）或宿主常驻（gwlinkd）。会中断连接几秒。",
    requiresExplicitDispatch: true,
    needsAgent: false,
    form: "restart",
  },
  {
    kind: "gateway.agent-investigate",
    label: "Agent 调查",
    hint: "对某台 Agent 下发一次只读取证（8 个题面）；报告按 command_id 落在证据库。可对所选网关的全体 Agent 批量下发。",
    requiresExplicitDispatch: true,
    needsAgent: true,
    supportsAllAgents: true,
    multiGatewayBatch: true,
    form: "investigate",
  },
  {
    kind: "gateway.agent-self-check",
    label: "Agent 自检",
    hint: "让 agentd 跑一次自检（diagnose），报告走自检通道。可对所选网关的全体 Agent 批量下发。",
    requiresExplicitDispatch: true,
    needsAgent: true,
    supportsAllAgents: true,
    multiGatewayBatch: true,
    form: "agent-only",
  },
  {
    kind: "gateway.agent-watch-flow",
    label: "Agent 限时观测",
    hint: "限时观测主机流量（默认 10 分钟，最长 30 分钟）；不采集报文内容。可对所选网关的全体 Agent 批量下发。",
    requiresExplicitDispatch: true,
    needsAgent: true,
    supportsAllAgents: true,
    multiGatewayBatch: true,
    form: "watch-flow",
  },
  {
    kind: "gateway.agent-fact-extract",
    label: "Agent 事实抽取",
    hint: "抽取扩展事实；目前只支持进程面（process）。可对所选网关的全体 Agent 批量下发。",
    requiresExplicitDispatch: true,
    needsAgent: true,
    supportsAllAgents: true,
    multiGatewayBatch: true,
    form: "fact-extract",
  },
  {
    kind: "gateway.agent-fact-refresh",
    label: "发现快照（立即重采）",
    hint: "让 Agent 立即重采事实并上送一帧发现快照（DSNAP），不等控制面的周期设置；可对单个网关下的全体 Agent 逐台下发。",
    requiresExplicitDispatch: false,
    needsAgent: true,
    supportsAllAgents: true,
    form: "agent-only",
  },
];

export function findAdminCommandKind(
  kind: string,
): AdminCommandKindSpec | null {
  return ADMIN_COMMAND_KINDS.find((spec) => spec.kind === kind) ?? null;
}

/** kind 的中文名；认不出的 kind 原样显示，不编一个。 */
export function adminCommandKindLabel(kind: string): string {
  return findAdminCommandKind(kind)?.label ?? kind;
}

/** 重启目标闭集（与网关侧 `process` 字段同口径）。 */
export const RESTART_PROCESSES: readonly { value: string; label: string }[] = [
  { value: "gateway", label: "网关容器（gateway）" },
  { value: "gwlinkd", label: "宿主常驻（gwlinkd）" },
];

/** 事实抽取的 fact_kind 闭集（`wist-contracts::agent_channel::FACT_KINDS`）。 */
export const FACT_KINDS: readonly { value: string; label: string }[] = [
  { value: "process", label: "进程（process）" },
];

const TERMINAL_COMMAND_STATES = new Set([
  "succeeded",
  "partial",
  "failed",
  "rejected",
  "cancelled",
  "expired",
]);

/** 终态之后不会再有变化：页面据此停轮询。 */
export function isTerminalAdminCommandState(
  state: string | null | undefined,
): boolean {
  return typeof state === "string" && TERMINAL_COMMAND_STATES.has(state);
}

export function adminCommandStateLabel(state: string): string {
  switch (state) {
    case "validated":
      return "待下发";
    case "queued":
      return "排队中";
    case "leased":
      return "执行中";
    case "succeeded":
      return "成功";
    case "partial":
      return "部分成功";
    case "failed":
      return "失败";
    case "rejected":
      return "被拒绝";
    case "cancelled":
      return "已取消";
    case "expired":
      return "已过期";
    default:
      return state ? state : "未知";
  }
}

/** 未知状态一律灰（不能把不认识的状态画成“成功”）。 */
export function adminCommandStateTone(state: string): BadgeTone {
  switch (state) {
    case "succeeded":
      return "green";
    case "partial":
      return "amber";
    case "validated":
      return "amber";
    case "queued":
    case "leased":
      return "blue";
    case "failed":
    case "rejected":
      return "red";
    default:
      return "gray";
  }
}

/** 单目标投递状态（`targets[].state`）：只有 `succeeded` 算成功。 */
export function adminCommandTargetStateLabel(state: string): string {
  switch (state) {
    case "queued":
      return "已入队";
    case "leased":
      return "网关执行中";
    case "succeeded":
      return "成功";
    case "failed":
      return "失败";
    case "rejected":
      return "网关拒绝";
    case "cancelled":
      return "已取消";
    case "expired":
      return "已过期";
    default:
      return state ? state : "未知";
  }
}

export function adminCommandTargetStateTone(state: string): BadgeTone {
  switch (state) {
    case "succeeded":
      return "green";
    case "leased":
    case "queued":
      return "blue";
    case "failed":
    case "rejected":
      return "red";
    default:
      return "gray";
  }
}

export interface CommandFormFields {
  agentId: string;
  process: string;
  topic: string;
  top: string;
  minSize: string;
  depth: string;
  maxSeconds: string;
  since: string;
  limit: string;
  source: string;
  durationSeconds: string;
  cidrs: string;
  ports: string;
  ifname: string;
  factKind: string;
  maxEntries: string;
}

export const EMPTY_COMMAND_FORM: CommandFormFields = {
  agentId: "",
  process: "gateway",
  topic: "disk",
  top: "",
  minSize: "",
  depth: "",
  maxSeconds: "",
  since: "",
  limit: "",
  source: "",
  durationSeconds: "",
  cidrs: "",
  ports: "",
  ifname: "",
  factKind: "process",
  maxEntries: "",
};

function parseNonNegativeInt(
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

/** 逗号 / 空白分隔的字符串列表（`cidrs`）：去空项。 */
export function parseListField(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** 端口列表：逗号 / 空白分隔，每一项必须是 1..=65535 的整数。 */
export function parsePortsField(raw: string): {
  ports?: number[];
  error?: string;
} {
  const ports: number[] = [];
  for (const item of parseListField(raw)) {
    if (!/^\d+$/.test(item)) {
      return { error: `端口必须是 1-65535 的整数：${item}` };
    }
    const value = Number(item);
    if (!Number.isSafeInteger(value) || value < 1 || value > 65535) {
      return { error: `端口必须是 1-65535 的整数：${item}` };
    }
    ports.push(value);
  }
  return ports.length > 0 ? { ports } : {};
}

function investigationPayload(
  fields: CommandFormFields,
  agentId: string,
  topic: string,
): { payload?: Record<string, unknown>; error?: string } {
  const spec = INVESTIGATION_TOPICS.find((item) => item.id === topic);
  if (!spec) {
    return { error: `未知的调查题面：${topic}` };
  }
  const payload: Record<string, unknown> = {
    agent_id: agentId,
    topic,
  };
  // 只带当前题面允许的参数：跨题参数会被中心 `command_payload_invalid` 直接拒绝。
  const params: readonly string[] = spec.params;
  const allow = (name: string) => params.includes(name);
  const numeric: [string, string, string][] = [
    [fields.top, "列前条数", "top"],
    [fields.minSize, "最小文件大小", "min_size"],
    [fields.depth, "扫描深度", "depth"],
    [fields.maxSeconds, "最长执行秒数", "max_seconds"],
    [fields.since, "起始时间", "since"],
    [fields.limit, "上限条数", "limit"],
  ];
  for (const [raw, label, key] of numeric) {
    if (!allow(key)) continue;
    const parsed = parseNonNegativeInt(raw, label);
    if (parsed.error) return parsed;
    if (parsed.value !== undefined) payload[key] = parsed.value;
  }
  if (allow("source")) {
    const source = fields.source.trim();
    if (source) payload.source = source;
  }
  return { payload };
}

/**
 * 按 kind 构造 `POST /api/v1/admin/commands` 的 payload。
 *
 * 只填当前 kind 用得上的字段；校验失败返回 `error`（页面直接展示，不拿 422 试运气）。
 */
export function buildAdminCommandPayload(
  kind: string,
  fields: CommandFormFields,
): { payload?: Record<string, unknown>; error?: string } {
  const spec = findAdminCommandKind(kind);
  if (!spec) return { error: `未知的指令种类：${kind}` };
  const agentId = fields.agentId.trim();
  if (spec.needsAgent && !agentId) {
    return { error: "这个指令需要填写 Agent id" };
  }

  switch (spec.form) {
    case "none":
      return { payload: {} };
    case "restart": {
      const process = fields.process.trim();
      const allowed = RESTART_PROCESSES.map((item) => item.value);
      if (!allowed.includes(process)) {
        return { error: `重启目标必须是 ${allowed.join(" / ")}` };
      }
      return { payload: { process } };
    }
    case "agent-only":
      return { payload: { agent_id: agentId } };
    case "investigate":
      return investigationPayload(fields, agentId, fields.topic.trim());
    case "watch-flow": {
      const payload: Record<string, unknown> = { agent_id: agentId };
      const duration = parseNonNegativeInt(
        fields.durationSeconds,
        "观测时长（秒）",
      );
      if (duration.error) return duration;
      if (duration.value !== undefined) {
        payload.duration_seconds = duration.value;
      }
      const cidrs = parseListField(fields.cidrs);
      if (cidrs.length > 0) payload.cidrs = cidrs;
      const ports = parsePortsField(fields.ports);
      if (ports.error) return ports;
      if (ports.ports) payload.ports = ports.ports;
      const ifname = fields.ifname.trim();
      if (ifname) payload.ifname = ifname;
      return { payload };
    }
    case "fact-extract": {
      const factKind = fields.factKind.trim();
      if (!factKind) return { error: "事实抽取需要填写 fact_kind" };
      const payload: Record<string, unknown> = {
        agent_id: agentId,
        fact_kind: factKind,
      };
      const maxEntries = parseNonNegativeInt(fields.maxEntries, "最多条目数");
      if (maxEntries.error) return maxEntries;
      if (maxEntries.value !== undefined) {
        payload.max_entries = maxEntries.value;
      }
      return { payload };
    }
  }
}

/** 目标网关 id 文本（逗号 / 空白分隔）→ 去重保序列表。 */
export function parseTargetIds(raw: string): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of parseListField(raw)) {
    if (seen.has(item)) continue;
    seen.add(item);
    ids.push(item);
  }
  return ids;
}

/**
 * 「该网关全体 Agent」只能落在单个网关上：多选时“全体”的范围不确定。
 * 返回可直接展示的错误文案；合法返回 `null`。
 */
export function validateAllAgentsTarget(
  targetIds: readonly string[],
): string | null {
  if (targetIds.length === 0) return "至少选择一个目标网关 id";
  if (targetIds.length > 1) {
    return "「该网关全体 Agent」只支持单个目标网关：请只选择一个网关";
  }
  return null;
}

/**
 * 「该网关全体 Agent」展开：每台 Agent 一条 `gateway.agent-fact-refresh` 指令。
 *
 * 后端契约是「一个目标网关 + 一个 `agent_id`」（payload 只收单个 agent_id），
 * 所以全体下发由页面按网关内 Agent 清单逐台展开；每条与单台表单同一个口径。
 */
export function buildFactRefreshFanOutRequests(
  gatewayId: string,
  agentIds: readonly string[],
  options: { reason?: string; dispatchNow?: boolean } = {},
): ReturnType<typeof buildCreateCommandRequest>[] {
  return agentIds.map((agentId) =>
    buildCreateCommandRequest(
      "gateway.agent-fact-refresh",
      [gatewayId],
      { agent_id: agentId.trim() },
      options,
    ),
  );
}

/**
 * 「全体 Agent」批量展开（可跨多个网关）：每个 `(网关, Agent)` 一条。
 *
 * 用于需要 `agent_id` 的高危指令（调查 / 自检 / 限时观测 / 事实抽取）；
 * 参数错误（如调查题面参数非法）直接返回 `error`，不拿 422 试运气。
 */
export function buildAgentBatchRequests(
  kind: string,
  targets: readonly { gatewayId: string; agentId: string }[],
  fields: CommandFormFields,
  options: { reason?: string; dispatchNow?: boolean } = {},
): { requests: ReturnType<typeof buildCreateCommandRequest>[]; error?: string } {
  const requests: ReturnType<typeof buildCreateCommandRequest>[] = [];
  for (const { gatewayId, agentId } of targets) {
    const built = buildAdminCommandPayload(kind, { ...fields, agentId });
    if (built.error || !built.payload) {
      return { requests: [], error: built.error ?? "指令参数不合法" };
    }
    requests.push(
      buildCreateCommandRequest(kind, [gatewayId], built.payload, options),
    );
  }
  return { requests };
}

/** 整条指令的创建体（页面预览 / 契约测试用；与 `createAdminCommand` 同一口径）。 */
export function buildCreateCommandRequest(
  kind: string,
  targetIds: readonly string[],
  payload: Record<string, unknown>,
  options: { reason?: string; dispatchNow?: boolean } = {},
): {
  kind: string;
  target: { type: string; ids: string[] };
  payload: Record<string, unknown>;
  reason?: string;
  dispatch_now: boolean;
} {
  const spec = findAdminCommandKind(kind);
  const requiresExplicit = spec?.requiresExplicitDispatch ?? false;
  const reason = options.reason?.trim();
  return {
    kind,
    target: { type: "gateway", ids: [...targetIds] },
    payload,
    ...(reason ? { reason } : {}),
    // 高危 kind 永远不允许一步下发：后端也会用 `command_kind_not_allowed` 拒收。
    dispatch_now: requiresExplicit ? false : options.dispatchNow !== false,
  };
}
