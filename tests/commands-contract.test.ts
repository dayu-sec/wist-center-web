import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// 契约测试：中心「指令（Command）」资源的前端契约。
//
// 锁住四件最容易漂移的事：
//   1. kind 词表与后端（`commands.rs` KINDS + `wist-contracts::agent_channel`）同口径：
//      7 个 kind、哪些必须「创建 → 显式下发」、哪些要 agent_id；
//   2. 资源状态（validated / queued / leased / succeeded / partial / failed / rejected /
//      cancelled / expired）的文案 / 颜色 / 终态判定 —— 未知状态不得画成成功；
//   3. payload 按 kind 组装（只填本 kind 的参数，跨题参数不能带出去）；
//   4. HTTP 契约：路径 / 方法 / `Idempotency-Key` / snake_case body。
//
// Usage: npm run test:commands

// 假 window —— 必须在 import 前就位（`createAdminAuth` 会在求值时读它）。
const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  sessionStorage: {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => store.set(key, String(value)),
    removeItem: (key: string) => store.delete(key),
  },
  dispatchEvent: () => true,
};

interface Recorded {
  url: string;
  method: string;
  idempotencyKey: string;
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
    idempotencyKey: headers.get("Idempotency-Key") ?? "",
    authorization: headers.get("authorization") ?? "",
    body: typeof init?.body === "string" ? init.body : "",
  });
  return responder();
};

const api = await import("../src/api/admin");
const {
  ADMIN_COMMAND_KINDS,
  EMPTY_COMMAND_FORM,
  adminCommandKindLabel,
  adminCommandStateLabel,
  adminCommandStateTone,
  adminCommandTargetStateLabel,
  adminCommandTargetStateTone,
  buildAdminCommandPayload,
  buildAgentBatchRequests,
  buildCreateCommandRequest,
  buildFactRefreshFanOutRequests,
  findAdminCommandKind,
  isTerminalAdminCommandState,
  parseListField,
  parsePortsField,
  parseTargetIds,
  validateAllAgentsTarget,
} = await import("../src/components/commandsForm");
api.setAdminApiToken("admin-token-under-test");

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// ── 1. kind 词表 ────────────────────────────────────────────────────────────
const expectedKinds = [
  "gateway.diagnose",
  "gateway.report-agents",
  "gateway.restart-process",
  "gateway.agent-investigate",
  "gateway.agent-self-check",
  "gateway.agent-watch-flow",
  "gateway.agent-fact-extract",
  "gateway.agent-fact-refresh",
];
assert(
  ADMIN_COMMAND_KINDS.map((spec) => spec.kind).join(",") ===
    expectedKinds.join(","),
  `kind 词表必须与后端一致：${ADMIN_COMMAND_KINDS.map((spec) => spec.kind).join(",")}`,
);
for (const kind of expectedKinds) {
  assert(findAdminCommandKind(kind) !== null, `词表缺少 ${kind}`);
}
assert(
  findAdminCommandKind("gateway.nope") === null,
  "未知 kind 必须返回 null",
);
assert(
  adminCommandKindLabel("gateway.agent-investigate") === "Agent 调查",
  "已知 kind 出中文名",
);
assert(
  adminCommandKindLabel("gateway.nope") === "gateway.nope",
  "未知 kind 原样显示",
);
// 高危（需显式 dispatch）的四个：重启 / 调查 / 三条迁出通道；低危的只有体检与上报。
for (const kind of [
  "gateway.restart-process",
  "gateway.agent-investigate",
  "gateway.agent-self-check",
  "gateway.agent-watch-flow",
  "gateway.agent-fact-extract",
]) {
  assert(
    findAdminCommandKind(kind)?.requiresExplicitDispatch === true,
    `${kind} 必须要求显式下发`,
  );
}
for (const kind of ["gateway.diagnose", "gateway.report-agents", "gateway.agent-fact-refresh"]) {
  assert(
    findAdminCommandKind(kind)?.requiresExplicitDispatch === false,
    `${kind} 不该要求显式下发`,
  );
}
for (const kind of [
  "gateway.diagnose",
  "gateway.report-agents",
  "gateway.restart-process",
]) {
  assert(
    findAdminCommandKind(kind)?.needsAgent === false,
    `${kind} 不需要 agent_id`,
  );
}
for (const kind of [
  "gateway.agent-investigate",
  "gateway.agent-self-check",
  "gateway.agent-watch-flow",
  "gateway.agent-fact-extract",
  "gateway.agent-fact-refresh",
]) {
  assert(
    findAdminCommandKind(kind)?.needsAgent === true,
    `${kind} 需要 agent_id`,
  );
}

// ── 2. 状态：文案 / 颜色 / 终态 ─────────────────────────────────────────────
const stateCases: [string, string, string][] = [
  ["validated", "待下发", "amber"],
  ["queued", "排队中", "blue"],
  ["leased", "执行中", "blue"],
  ["succeeded", "成功", "green"],
  ["partial", "部分成功", "amber"],
  ["failed", "失败", "red"],
  ["rejected", "被拒绝", "red"],
  ["cancelled", "已取消", "gray"],
  ["expired", "已过期", "gray"],
];
for (const [state, label, tone] of stateCases) {
  assert(adminCommandStateLabel(state) === label, `${state} 的文案不对`);
  assert(adminCommandStateTone(state) === tone, `${state} 的颜色不对`);
}
assert(
  adminCommandStateTone("weird") === "gray",
  "未知状态必须是灰色（不能画成成功）",
);
assert(adminCommandStateLabel("weird") === "weird", "未知状态原样显示");
for (const state of ["validated", "queued", "leased"]) {
  assert(
    !isTerminalAdminCommandState(state),
    `${state} 不是终态（要继续轮询）`,
  );
}
for (const state of [
  "succeeded",
  "partial",
  "failed",
  "rejected",
  "cancelled",
  "expired",
]) {
  assert(isTerminalAdminCommandState(state), `${state} 是终态（停轮询）`);
}
assert(!isTerminalAdminCommandState(null), "没有状态不算终态");
assert(
  adminCommandTargetStateLabel("rejected") === "网关拒绝" &&
    adminCommandTargetStateTone("rejected") === "red",
  "目标态：网关拒绝要红",
);
assert(
  adminCommandTargetStateLabel("succeeded") === "成功" &&
    adminCommandTargetStateTone("succeeded") === "green",
  "目标态：succeeded 绿",
);
assert(adminCommandTargetStateTone("weird") === "gray", "目标态未知 → 灰");

// ── 3. payload 组装 ─────────────────────────────────────────────────────────
const baseForm = {
  ...EMPTY_COMMAND_FORM,
  agentId: "agent-1",
};

// 3.1 无参数 kind：空 payload。
assert(
  JSON.stringify(
    buildAdminCommandPayload("gateway.diagnose", baseForm).payload,
  ) === "{}",
  "体检 payload 是空对象",
);
assert(
  JSON.stringify(
    buildAdminCommandPayload("gateway.report-agents", baseForm).payload,
  ) === "{}",
  "上报 payload 是空对象",
);

// 3.2 重启：process 闭集。
assert(
  buildAdminCommandPayload("gateway.restart-process", {
    ...baseForm,
    process: "gwlinkd",
  }).payload?.process === "gwlinkd",
  "重启目标 gwlinkd",
);
assert(
  buildAdminCommandPayload("gateway.restart-process", {
    ...baseForm,
    process: "everything",
  }).error !== undefined,
  "重启目标不在闭集必须报错",
);

// 3.3 需要 agent_id 的 kind：缺了要在页面拦下。
for (const kind of [
  "gateway.agent-investigate",
  "gateway.agent-self-check",
  "gateway.agent-watch-flow",
  "gateway.agent-fact-extract",
  "gateway.agent-fact-refresh",
]) {
  assert(
    buildAdminCommandPayload(kind, { ...baseForm, agentId: "  " }).error !==
      undefined,
    `${kind} 缺 agent_id 必须报错`,
  );
}

// 3.4 调查：按题面白名单带参数，跨题参数不得带出去。
const diskPayload = buildAdminCommandPayload("gateway.agent-investigate", {
  ...baseForm,
  topic: "disk",
  top: "5",
  minSize: "1024",
  depth: "3",
  maxSeconds: "60",
  source: "10.0.0.0/24",
}).payload;
assert(
  diskPayload?.agent_id === "agent-1" &&
    diskPayload?.topic === "disk" &&
    diskPayload?.top === 5 &&
    diskPayload?.min_size === 1024 &&
    diskPayload?.depth === 3 &&
    diskPayload?.max_seconds === 60,
  `disk payload 不对：${JSON.stringify(diskPayload)}`,
);
assert(
  !("source" in (diskPayload ?? {})),
  "disk 不得带 logins 的 source 参数（跨题参数会被中心拒绝）",
);
const weakPayload = buildAdminCommandPayload("gateway.agent-investigate", {
  ...baseForm,
  topic: "weak-passwords",
  limit: "50",
  maxSeconds: "30",
}).payload;
assert(
  weakPayload?.limit === 50 && weakPayload?.max_seconds === 30,
  `weak-passwords payload 不对：${JSON.stringify(weakPayload)}`,
);
const weakCross = buildAdminCommandPayload("gateway.agent-investigate", {
  ...baseForm,
  topic: "weak-passwords",
  top: "5",
}).payload;
assert(!("top" in (weakCross ?? {})), "weak-passwords 不得带 top");
assert(
  buildAdminCommandPayload("gateway.agent-investigate", {
    ...baseForm,
    topic: "nope",
  }).error !== undefined,
  "未知题面必须报错",
);
assert(
  buildAdminCommandPayload("gateway.agent-investigate", {
    ...baseForm,
    topic: "disk",
    top: "1e3",
  }).error !== undefined,
  "非整数参数必须报错",
);

// 3.5 自检：只有 agent_id。
assert(
  JSON.stringify(
    buildAdminCommandPayload("gateway.agent-self-check", baseForm).payload,
  ) === JSON.stringify({ agent_id: "agent-1" }),
  "自检 payload 只有 agent_id",
);

// 3.6 限时观测：列表与端口解析。
assert(
  parseListField("10.0.0.0/24, 10.0.0.0/16").join(",") ===
    "10.0.0.0/24,10.0.0.0/16",
  "cidr 列表",
);
assert(parsePortsField("22, 445").ports?.join(",") === "22,445", "端口列表");
assert(parsePortsField("22, 70000").error !== undefined, "端口越界必须报错");
assert(parsePortsField("ssh").error !== undefined, "非数字端口必须报错");
const watchPayload = buildAdminCommandPayload("gateway.agent-watch-flow", {
  ...baseForm,
  durationSeconds: "600",
  cidrs: "10.0.0.0/24, 10.0.0.0/16",
  ports: "22,445",
  ifname: "eth0",
}).payload;
assert(
  watchPayload?.agent_id === "agent-1" &&
    watchPayload?.duration_seconds === 600 &&
    Array.isArray(watchPayload?.cidrs) &&
    (watchPayload?.cidrs as string[]).join(",") === "10.0.0.0/24,10.0.0.0/16" &&
    Array.isArray(watchPayload?.ports) &&
    (watchPayload?.ports as number[]).join(",") === "22,445" &&
    watchPayload?.ifname === "eth0",
  `watch-flow payload 不对：${JSON.stringify(watchPayload)}`,
);
assert(
  !(
    "duration_seconds" in
    (buildAdminCommandPayload("gateway.agent-watch-flow", baseForm).payload ??
      {})
  ),
  "空字段不下发（让 agentd 用默认值）",
);

// 3.7 事实抽取：fact_kind 必填，默认 process。
assert(
  buildAdminCommandPayload("gateway.agent-fact-extract", {
    ...EMPTY_COMMAND_FORM,
    agentId: "agent-1",
  }).payload?.fact_kind === "process",
  "事实抽取默认 process",
);
assert(
  buildAdminCommandPayload("gateway.agent-fact-extract", {
    ...baseForm,
    factKind: "  ",
  }).error !== undefined,
  "fact_kind 为空必须报错",
);

// 3.8 目标 id 解析：逗号 / 空白分隔、去重保序。
assert(
  parseTargetIds("gw-1, gw-2  gw-1").join(",") === "gw-1,gw-2",
  "目标 id 去重保序",
);

// 3.8b 「全体 Agent」批量：
//   · 发现快照（立即重采）：只支持单网关（multiGatewayBatch 不得为 true）；
//   · Agent 调查 / 自检 / 限时观测 / 事实抽取：可跨所选多个网关
//     （multiGatewayBatch = true）；
//   · 网关级 kind（体检 / 上报 / 重启）不涉及 Agent 批量。
assert(
  findAdminCommandKind("gateway.agent-fact-refresh")?.supportsAllAgents === true,
  "发现快照（立即重采）必须支持「该网关全体 Agent」",
);
assert(
  findAdminCommandKind("gateway.agent-fact-refresh")?.multiGatewayBatch !== true,
  "发现快照只能单网关全体，不能跨多个网关",
);
for (const kind of [
  "gateway.agent-investigate",
  "gateway.agent-self-check",
  "gateway.agent-watch-flow",
  "gateway.agent-fact-extract",
]) {
  assert(
    findAdminCommandKind(kind)?.supportsAllAgents === true &&
      findAdminCommandKind(kind)?.multiGatewayBatch === true,
    `${kind} 必须支持全 Gateway 批量（所选网关全体 Agent）`,
  );
}
for (const kind of [
  "gateway.diagnose",
  "gateway.report-agents",
  "gateway.restart-process",
]) {
  assert(
    findAdminCommandKind(kind)?.supportsAllAgents !== true,
    `${kind} 不应声明支持全体 Agent`,
  );
}
assert(
  validateAllAgentsTarget([]) !== null,
  "没选网关必须报错",
);
assert(
  validateAllAgentsTarget(["gw-1"]) === null,
  "单网关合法",
);
assert(
  validateAllAgentsTarget(["gw-1", "gw-2"]) !== null,
  "多个网关不能做「该网关全体 Agent」",
);
const fanOut = buildFactRefreshFanOutRequests("gw-1", ["agent-1", "agent-2"], {
  reason: "  全体重采  ",
  dispatchNow: true,
});
assert(fanOut.length === 2, "每台 Agent 一条指令");
assert(
  fanOut.every(
    (request) =>
      request.kind === "gateway.agent-fact-refresh" &&
      request.target.ids.length === 1 &&
      request.target.ids[0] === "gw-1" &&
      request.dispatch_now === true &&
      request.reason === "全体重采",
  ),
  `全体展开的请求体口径不对：${JSON.stringify(fanOut)}`,
);
assert(
  JSON.stringify(fanOut.map((request) => request.payload)) ===
    JSON.stringify([{ agent_id: "agent-1" }, { agent_id: "agent-2" }]),
  `每台 payload 只带各自的 agent_id：${JSON.stringify(fanOut.map((request) => request.payload))}`,
);
const fanOutPending = buildFactRefreshFanOutRequests(
  "gw-1",
  ["agent-1"],
  { dispatchNow: false },
);
assert(
  fanOutPending[0].dispatch_now === false,
  "全体展开也尊重「创建后立即下发」开关",
);

// 3.8c 全 Gateway 批量（调查 / 自检）：每个 (网关, Agent) 一条。
const batchTargets = [
  { gatewayId: "gw-1", agentId: "agent-1" },
  { gatewayId: "gw-1", agentId: "agent-2" },
  { gatewayId: "gw-2", agentId: "agent-3" },
];
const selfCheckBatch = buildAgentBatchRequests(
  "gateway.agent-self-check",
  batchTargets,
  { ...EMPTY_COMMAND_FORM, agentId: "  " },
  { reason: " 全量自检 ", dispatchNow: true },
);
assert(selfCheckBatch.error === undefined, "自检批量不应报错");
assert(selfCheckBatch.requests.length === 3, "每台 Agent 一条（共 3 条）");
assert(
  selfCheckBatch.requests[2].target.ids.join(",") === "gw-2" &&
    JSON.stringify(selfCheckBatch.requests[2].payload) ===
      JSON.stringify({ agent_id: "agent-3" }),
  `自检批量目标与 payload 不对：${JSON.stringify(selfCheckBatch.requests[2])}`,
);
assert(
  selfCheckBatch.requests.every(
    (request) =>
      request.dispatch_now === false && request.reason === "全量自检",
  ),
  "高危 kind：批量也按后端要求先建（dispatch_now=false），reason 去空白",
);
const investigateBatch = buildAgentBatchRequests(
  "gateway.agent-investigate",
  batchTargets.slice(0, 2),
  { ...EMPTY_COMMAND_FORM, agentId: "", topic: "weak-passwords", limit: "50" },
  { reason: "批量取证" },
);
assert(investigateBatch.error === undefined, "调查批量不应报错");
assert(
  investigateBatch.requests.length === 2 &&
    investigateBatch.requests[0].payload.topic === "weak-passwords" &&
    investigateBatch.requests[0].payload.limit === 50 &&
    investigateBatch.requests[0].payload.agent_id === "agent-1" &&
    investigateBatch.requests[1].payload.agent_id === "agent-2",
  `调查批量 payload 不对：${JSON.stringify(investigateBatch.requests)}`,
);
const badBatch = buildAgentBatchRequests(
  "gateway.agent-investigate",
  batchTargets,
  { ...EMPTY_COMMAND_FORM, agentId: "", topic: "nope" },
);
assert(badBatch.error !== undefined, "题面非法时整批不构造请求");
assert(badBatch.requests.length === 0, "题面非法时请求列表为空");

// 3.8d 限时观测 / 事实抽取：同样按 (网关, Agent) 批量，参数逐台带上。
const watchBatch = buildAgentBatchRequests(
  "gateway.agent-watch-flow",
  batchTargets.slice(0, 2),
  { ...EMPTY_COMMAND_FORM, agentId: "", durationSeconds: "600", ports: "22" },
  { reason: "批量观测" },
);
assert(watchBatch.error === undefined, "观测批量不应报错");
assert(
  watchBatch.requests.length === 2 &&
    watchBatch.requests[0].dispatch_now === false &&
    watchBatch.requests[0].payload.agent_id === "agent-1" &&
    watchBatch.requests[0].payload.duration_seconds === 600 &&
    (watchBatch.requests[0].payload.ports as number[]).join(",") === "22" &&
    watchBatch.requests[1].payload.agent_id === "agent-2" &&
    watchBatch.requests[1].target.ids.join(",") === "gw-1",
  `观测批量 payload 不对：${JSON.stringify(watchBatch.requests)}`,
);
const factBatch = buildAgentBatchRequests(
  "gateway.agent-fact-extract",
  [{ gatewayId: "gw-2", agentId: "agent-9" }],
  { ...EMPTY_COMMAND_FORM, agentId: "", factKind: "process", maxEntries: "20" },
  {},
);
assert(factBatch.error === undefined, "事实抽取批量不应报错");
assert(
  factBatch.requests.length === 1 &&
    factBatch.requests[0].target.ids.join(",") === "gw-2" &&
    factBatch.requests[0].payload.agent_id === "agent-9" &&
    factBatch.requests[0].payload.fact_kind === "process" &&
    factBatch.requests[0].payload.max_entries === 20 &&
    factBatch.requests[0].dispatch_now === false,
  `事实抽取批量 payload 不对：${JSON.stringify(factBatch.requests)}`,
);

// 3.9 创建请求体：高危 kind 永远 dispatch_now=false。
const highRisk = buildCreateCommandRequest(
  "gateway.restart-process",
  ["gw-1"],
  { process: "gateway" },
  { dispatchNow: true, reason: " 重启 " },
);
assert(
  highRisk.dispatch_now === false,
  "高危 kind 即使勾了立即下发也必须 false",
);
assert(highRisk.target.type === "gateway", "目标类型固定 gateway");
assert(highRisk.reason === "重启", "reason 去空白");
const lowRisk = buildCreateCommandRequest(
  "gateway.diagnose",
  ["gw-1"],
  {},
  { dispatchNow: true },
);
assert(lowRisk.dispatch_now === true, "低危 kind 可以立即下发");
assert(!("reason" in lowRisk), "空 reason 不进报文");

// ── 4. HTTP 契约 ────────────────────────────────────────────────────────────
recorded = [];
const commandFixture = {
  command_id: "cmd-1",
  request_id: "req-1",
  kind: "gateway.agent-investigate",
  state: "validated",
  target: { type: "gateway", ids: ["gw-1"] },
  payload: { agent_id: "agent-1", topic: "disk" },
  reason: "排查",
  requested_by: "admin",
  created_by: "admin",
  created_at: "2027-01-01T00:00:00Z",
  expires_at: "2027-01-02T00:00:00Z",
  last_error: null,
  targets: [
    {
      target_id: "gw-1",
      target_command_id: "tcmd-cmd-1-gw-1",
      state: "queued",
      attempts: 0,
      result_status: null,
      result_error: null,
    },
  ],
};
responder = () => Response.json(commandFixture);

const created = await api.createAdminCommand({
  kind: "gateway.agent-investigate",
  targetType: "gateway",
  targetIds: ["gw-1"],
  payload: { agent_id: "agent-1", topic: "disk" },
  reason: "排查",
  dispatchNow: false,
});
assert(
  recorded[0].url === "/api/v1/admin/commands",
  `create 路径不对：${recorded[0].url}`,
);
assert(recorded[0].method === "POST", "create 必须 POST");
assert(
  recorded[0].idempotencyKey.length > 0,
  "create 必须带 Idempotency-Key（后端缺它回 400）",
);
assert(
  recorded[0].authorization === "Bearer admin-token-under-test",
  "create 带 admin bearer",
);
const createBody = JSON.parse(recorded[0].body);
assert(createBody.kind === "gateway.agent-investigate", "body.kind");
assert(
  createBody.target?.type === "gateway" &&
    createBody.target?.ids?.join(",") === "gw-1",
  "body.target 形状",
);
assert(createBody.payload?.topic === "disk", "body.payload");
assert(createBody.dispatch_now === false, "body.dispatch_now");
assert(createBody.reason === "排查", "body.reason");
assert(created.commandId === "cmd-1", "command_id → commandId");
assert(created.state === "validated", "state 原样");
assert(created.target.ids.join(",") === "gw-1", "target.ids");
assert(
  created.targets[0].targetCommandId === "tcmd-cmd-1-gw-1",
  "targetCommandId",
);
assert(created.targets[0].attempts === 0, "attempts 默认值");
assert(created.expiresAt === "2027-01-02T00:00:00Z", "expires_at → expiresAt");
assert(created.lastError === null, "last_error 缺失 → null");
assert(created.lightProbe === null, "无 light_probe 的回执归一为 null");

// 列表：kind / state 过滤转 query，缺省不带。
recorded = [];
responder = () => Response.json([commandFixture]);
const listed = await api.fetchAdminCommands({
  kind: "gateway.agent-investigate",
  state: "validated",
});
assert(
  recorded[0].url ===
    "/api/v1/admin/commands?kind=gateway.agent-investigate&state=validated",
  `list query 不对：${recorded[0].url}`,
);
assert(listed.length === 1 && listed[0].commandId === "cmd-1", "list 归一");
recorded = [];
await api.fetchAdminCommands();
assert(recorded[0].url === "/api/v1/admin/commands", "无过滤时不带空 query");

// 显式下发 / 取消：路径与空 body。
recorded = [];
responder = () => Response.json({ ...commandFixture, state: "queued" });
const dispatched = await api.dispatchAdminCommand("cmd-1");
assert(
  recorded[0].url === "/api/v1/admin/commands/cmd-1/dispatch" &&
    recorded[0].method === "POST",
  `dispatch 路径 / 方法不对：${recorded[0].url} ${recorded[0].method}`,
);
assert(dispatched.state === "queued", "dispatch 回执归一");

// 暴露面调查派发回执带 light_probe 摘要（与 Agent 详情「调查」同口径）。
recorded = [];
responder = () =>
  Response.json({
    ...commandFixture,
    state: "queued",
    light_probe: {
      queued: true,
      mode: "existing_listener",
      ports_source: "discovered",
      targets: [],
      lighthouses: [
        {
          lighthouse_id: "internet",
          vantage_id: "internet",
          kind: "internet",
          probe_id: "prb-1",
          endpoint: "https://internet.example.test",
        },
      ],
      expires_at: "2027-01-02T01:00:00Z",
    },
  });
const dispatchedWithProbe = await api.dispatchAdminCommand("cmd-1");
const probe = dispatchedWithProbe.lightProbe;
assert(probe !== null, "dispatch 回执里的 light_probe 要归一出来");
assert(probe.queued === true, "light_probe.queued");
assert(probe.portsSource === "discovered", "light_probe.ports_source");
assert(
  probe.lighthouses?.[0]?.lighthouseId === "internet",
  "light_probe.lighthouses[].lighthouse_id",
);
assert(
  probe.expiresAt === "2027-01-02T01:00:00Z",
  "light_probe.expires_at → expiresAt",
);

// 没签发（queued=false）时要带跳因，不能只说“无授权”。
recorded = [];
responder = () =>
  Response.json({
    ...commandFixture,
    state: "queued",
    light_probe: { queued: false, reason: "no_customer_binding" },
  });
const dispatchedSkipped = await api.dispatchAdminCommand("cmd-1");
const skipped = dispatchedSkipped.lightProbe;
assert(skipped !== null, "跳因回执也要归一");
assert(
  skipped.queued === false && skipped.reason === "no_customer_binding",
  "light_probe 跳因",
);
recorded = [];
responder = () => Response.json({ ...commandFixture, state: "cancelled" });
const cancelled = await api.cancelAdminCommand("cmd-1");
assert(
  recorded[0].url === "/api/v1/admin/commands/cmd-1/cancel" &&
    recorded[0].method === "POST",
  "cancel 路径 / 方法",
);
assert(cancelled.state === "cancelled", "cancel 回执归一");

// 单目标回执体。
recorded = [];
responder = () =>
  Response.json({
    target_id: "gw-1",
    target_command_id: "tcmd-cmd-1-gw-1",
    state: "succeeded",
    attempts: 1,
    result_status: 200,
    result_error: null,
    result_body: '{"ok":true}',
  });
const target = await api.fetchAdminCommandTarget("cmd-1", "tcmd-cmd-1-gw-1");
assert(
  recorded[0].url === "/api/v1/admin/commands/cmd-1/targets/tcmd-cmd-1-gw-1",
  "target 路径",
);
assert(
  target.resultBody === '{"ok":true}' && target.resultStatus === 200,
  "target 详情归一",
);

// 迁出通道：三个端点的路径 / 方法 / snake_case body。
recorded = [];
responder = () =>
  Response.json({
    gateway_id: "gw-1",
    agent_id: "agent-1",
    channel: "self-check",
    command_id: "cmd-sc",
    target: { type: "gateway", ids: ["gw-1"] },
    state: "queued",
    last_error: null,
  });
const selfCheck = await api.launchAgentSelfCheck("gw-1", "agent-1", "  ");
assert(
  recorded[0].url === "/api/v1/admin/gateways/gw-1/agents/agent-1/self-check" &&
    recorded[0].method === "POST",
  `self-check 路径不对：${recorded[0].url}`,
);
assert(
  recorded[0].body === "{}",
  "空 reason 不应进 body（后端 deny_unknown_fields）",
);
assert(
  selfCheck.commandId === "cmd-sc" && selfCheck.channel === "self-check",
  "self-check 回执",
);

recorded = [];
responder = () =>
  Response.json({
    gateway_id: "gw-1",
    agent_id: "agent-1",
    channel: "watch-flow",
    command_id: "cmd-wf",
    state: "queued",
    last_error: null,
  });
const watch = await api.launchAgentWatchFlow("gw-1", "agent-1", {
  durationSeconds: 600,
  cidrs: ["10.0.0.0/24"],
  ports: [22, 445],
  ifname: "eth0",
  reason: "观测",
});
assert(
  recorded[0].url === "/api/v1/admin/gateways/gw-1/agents/agent-1/watch-flows",
  "watch-flow 路径",
);
const watchBody = JSON.parse(recorded[0].body);
assert(
  watchBody.duration_seconds === 600 &&
    watchBody.cidrs?.[0] === "10.0.0.0/24" &&
    watchBody.ports?.join(",") === "22,445" &&
    watchBody.ifname === "eth0" &&
    watchBody.reason === "观测",
  `watch-flow body 不对：${recorded[0].body}`,
);
assert(watch.commandId === "cmd-wf", "watch-flow 回执");

recorded = [];
responder = () =>
  Response.json({
    gateway_id: "gw-1",
    agent_id: "agent-1",
    channel: "fact-extract",
    command_id: "cmd-fe",
    state: "queued",
    last_error: null,
  });
await api.launchAgentFactExtract("gw-1", "agent-1", {
  factKind: "process",
  maxEntries: 100,
});
assert(
  recorded[0].url ===
    "/api/v1/admin/gateways/gw-1/agents/agent-1/facts/extract",
  "fact-extract 路径",
);
const factBody = JSON.parse(recorded[0].body);
assert(
  factBody.fact_kind === "process" && factBody.max_entries === 100,
  "fact-extract body",
);

recorded = [];
responder = () =>
  Response.json({
    gateway_id: "gw-1",
    agent_id: "agent-1",
    channel: "fact-refresh",
    command_id: "cmd-fr",
    state: "queued",
    last_error: null,
  });
const factRefresh = await api.launchAgentFactRefresh(
  "gw-1",
  "agent-1",
  "  立即重采  ",
);
assert(
  recorded[0].url ===
    "/api/v1/admin/gateways/gw-1/agents/agent-1/fact-refresh" &&
    recorded[0].method === "POST",
  "fact-refresh 路径 / 方法",
);
assert(JSON.parse(recorded[0].body).reason === "立即重采", "fact-refresh body 只带 reason");
assert(factRefresh.commandId === "cmd-fr", "fact-refresh 回执");

// ── 5. 页面接入（读源码，锁住「有入口」）────────────────────────────────────
const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "..", "src", relative), "utf-8");

const app = read("App.tsx");
assert(
  app.includes('path="/commands"') && app.includes("CommandsPage"),
  "App.tsx 必须注册 /commands 路由",
);
const nav = read("components/GlobalTopNavigation.tsx");
assert(nav.includes('to: "/commands"'), "侧边栏必须有「指令」入口");
const agentDetail = read("components/AgentDetailPage.tsx");
assert(
  agentDetail.includes("<AgentChannelPanel"),
  "Agent 详情页必须挂载迁出通道面板",
);
assert(
  read("api/admin.ts").includes('id: "weak-passwords"'),
  "调查题面清单必须包含 weak-passwords（第 8 题）",
);
const commandsPage = read("components/CommandsPage.tsx");
assert(
  commandsPage.includes("该网关全体 Agent") &&
    commandsPage.includes("useLaunchFactRefreshForAgents"),
  "指令页必须接上「该网关全体 Agent」的发现快照入口",
);
assert(
  commandsPage.includes("所选网关全体 Agent（批量）") &&
    commandsPage.includes("useLaunchAgentBatchCommands") &&
    commandsPage.includes("全选"),
  "指令页必须接上全 Gateway 批量（调查 / 自检）与网关全选",
);
assert(
  commandsPage.includes("确认下发") &&
    commandsPage.includes("useDispatchAdminCommandsBatch"),
  "批量高危指令必须二次确认后才下发（先建待下发，点「确认下发」）",
);
assert(
  commandsPage.includes("topicAvailability") &&
    commandsPage.includes("被跳过"),
  "调查下发前必须按 Agent 自报能力面过滤（不支持 / 未授权的跳过并说明原因）",
);
assert(
  commandsPage.includes("investigationParamFields"),
  "指令页调查参数必须与 Agent 详情面板共用同一份字段定义（investigationParamFields）",
);

console.log("commands contract: ok");
