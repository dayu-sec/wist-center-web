// 契约测试：调查面板的纯展示逻辑。
//
// 重点不是文案本身，而是**不允许混淆**的三组事实：
//   1. 任务三段状态（已下发 / 调查中 / 已回执）；
//   2. 证据「没有」与「看不到」的四类原因；
//   3. 下发失败要说下一步，而不是把错误码原样抛给运维。
//
// Usage: npm run test:agent-investigation-presentation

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
globalThis.fetch = async () => Response.json({});

const {
  topicLabel,
  topicAvailability,
  investigationParamFields,
  buildInvestigationLaunchInput,
  EMPTY_INVESTIGATION_FORM,
  stateLabel,
  evidenceLabel,
  describeErrorCode,
  describeLaunchError,
  describeDispatchError,
  outcomeLabel,
  outcomeTone,
  lightProbeSummary,
  prettyJson,
} = await import("../src/components/agentInvestigationPresentation");
const { ApiError, INVESTIGATION_TOPICS } = await import(
  "../src/api/admin"
);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// 1) 题面：闭集里的出中文，闭集外的原样（不冒充）。
assert(topicLabel("disk") === "磁盘", "disk → 磁盘");
assert(topicLabel("logins") === "登录历史", "logins → 登录历史（第 7 题不得缺）");
assert(topicLabel("telemetry-health") === "采集自检", "telemetry-health → 采集自检");
assert(topicLabel("weak-passwords") === "弱口令", "weak-passwords → 弱口令（第 8 题不得缺）");
assert(topicLabel("memory") === "memory", "未知题面原样返回");

// 1b) 能力/授权门槛：未上报不锁菜单；上报后按交集锁住并说明理由。
const manifestBase = {
  collectedAt: "2026-01-01T00:00:00Z",
  collection: [],
  investigations: [],
  investigationGranted: ["disk", "load"],
  investigationCapabilities: ["disk", "load", "accounts"],
};
assert(
  topicAvailability("logins", null).selectable === true,
  "旧网关/旧 agentd 未上报清单时不锁菜单",
);
assert(
  topicAvailability("disk", manifestBase).selectable === true,
  "能力 ∩ 授权里都有才可选",
);
assert(
  topicAvailability("accounts", manifestBase).selectable === false &&
    topicAvailability("accounts", manifestBase).reason.includes("未被授权"),
  "有能力但未授权：要明确指向授权页",
);
assert(
  topicAvailability("exposure", manifestBase).selectable === false &&
    topicAvailability("exposure", manifestBase).reason.includes("没有上报"),
  "未上报能力：要说明是 agentd/平台问题",
);

// 1c) 按题参数：只发当前题允许的参数，非法整数在页面拦下。
// 1c0) 共享参数字段（Agent 详情「调查」面板 + 「指令」页）必须与题面元数据的 params 完全对齐。
for (const topic of INVESTIGATION_TOPICS) {
  const fields = investigationParamFields(topic.id);
  const actual = fields
    .map((field) => field.param)
    .sort()
    .join(",");
  const expected = [...topic.params].sort().join(",");
  assert(
    actual === expected,
    `${topic.id} 的共享字段与 params 不一致：${actual} vs ${expected}`,
  );
  const keys = new Set(fields.map((field) => field.key));
  assert(keys.size === fields.length, `${topic.id} 字段 key 不能重复`);
  for (const field of fields) {
    assert(
      field.label.length > 0 && field.placeholder.length > 0,
      `${topic.id}.${field.key} 缺标签 / 提示`,
    );
    if (
      field.kind === "integer" &&
      field.min !== undefined &&
      field.max !== undefined
    ) {
      assert(field.min <= field.max, `${topic.id}.${field.key} min > max`);
    }
  }
}
assert(investigationParamFields("nope").length === 0, "未知题面无字段");

const disk = buildInvestigationLaunchInput(
  "disk",
  { ...EMPTY_INVESTIGATION_FORM, top: "5", minSize: "1024", maxSeconds: "60" },
  " 排查 ",
);
assert(disk.input?.topic === "disk" && disk.input.top === 5, "disk top 要收进来");
assert(disk.input?.minSize === 1024 && disk.input.maxSeconds === 60, "disk 其他参数要收进来");
assert(disk.input?.reason === "排查", "reason 去首尾空白");
const logins = buildInvestigationLaunchInput(
  "logins",
  { ...EMPTY_INVESTIGATION_FORM, since: "1700000000", limit: "20", source: " 10.0.0.0/24 " },
  "",
);
assert(logins.input?.since === 1700000000 && logins.input.limit === 20, "logins 整数参数");
assert(logins.input?.source === "10.0.0.0/24", "logins source 去空白");
const load = buildInvestigationLaunchInput(
  "load",
  { ...EMPTY_INVESTIGATION_FORM, top: "5", source: "10.0.0.0/24" },
  "",
);
assert(
  load.input?.top === undefined && load.input?.source === undefined,
  "load 不接受跨题参数",
);
assert(
  buildInvestigationLaunchInput("disk", { ...EMPTY_INVESTIGATION_FORM, top: "x" }, "")
    .error !== undefined,
  "非法整数要在页面报错",
);
const weakPasswords = buildInvestigationLaunchInput(
  "weak-passwords",
  { ...EMPTY_INVESTIGATION_FORM, limit: "50", maxSeconds: "30", top: "5" },
  "",
);
assert(
  weakPasswords.input?.limit === 50 && weakPasswords.input.maxSeconds === 30,
  "weak-passwords 的两个参数要收进来",
);
assert(
  weakPasswords.input?.top === undefined,
  "weak-passwords 不接受跨题参数 top",
);
// 1d) 暴露面调查不需要页面填端口：页面只发 topic，由中心自动选端口。
const exposure = buildInvestigationLaunchInput(
  "exposure",
  EMPTY_INVESTIGATION_FORM,
  "",
);
assert(
  exposure.input !== undefined && !("probe" in exposure.input),
  "页面不应要求填写探测端口",
);

// 1e) 灯塔探测授权回执：签发要列出灯塔/端口；跳过要说清原因。
assert(
  lightProbeSummary({
    queued: true,
    targets: [443],
    lighthouses: [{ lighthouseId: "internal-X4" }, { lighthouseId: "internet" }],
    expiresAt: "2026-12-26T02:54:03Z",
  }) ===
    "已向 internal-X4、internet 签发灯塔探测授权，端口 443，2026-12-26T02:54:03Z 前有效。",
  "queued 回执要列出灯塔与端口",
);
assert(
  lightProbeSummary({
    queued: true,
    portsSource: "discovered",
    targets: [],
    lighthouses: [{ lighthouseId: "internal-X4" }],
  }) === "已向 internal-X4 签发灯塔探测授权，探测端口由本次暴露面调查发现。",
  "发现模式下端口不在签发时列出，要说明由调查发现",
);
assert(
  lightProbeSummary({ queued: false, reason: "no_probe_ports" })?.includes(
    "先完成一次暴露面调查",
  ) === true,
  "no_probe_ports 要指向先做暴露面调查",
);
assert(
  lightProbeSummary({ queued: false, reason: "no_customer_binding" })?.includes(
    "网关还没绑定客户",
  ) === true,
  "no_customer_binding 要说清绑定",
);
assert(lightProbeSummary(null) === null, "无回执不输出");

// 2) 任务状态：闭集，未知状态原样（不猜成“已完成”）。
//    `expired` / `superseded` 也是终态，但它们**没执行过** —— 不能给「已回执」。
assert(stateLabel("queued") === "已下发", "queued");
assert(stateLabel("claimed") === "调查中", "claimed");
assert(stateLabel("acked") === "已回执", "acked");
assert(stateLabel("expired") === "已过期（未执行）", "expired 不能说成已回执");
assert(stateLabel("superseded") === "被取代", "superseded 不能说成已回执");
assert(stateLabel("weird") === "weird", "未知状态不得被猜成终态");

// 2b) 终态结论：成功不单独上徽标，失败类必须区分「没跑」与「跑了但没成」。
assert(outcomeLabel(null) === null, "未终态没有结论");
assert(outcomeLabel("succeeded") === "成功", "succeeded");
assert(outcomeLabel("failed") === "失败", "failed");
assert(outcomeLabel("unsupported") === "Agent 不支持", "unsupported");
assert(outcomeLabel("expired") === "过期未执行", "expired 要说清没跑");
assert(outcomeLabel("superseded") === "被新命令取代", "superseded");
assert(outcomeTone("succeeded") === null, "成功不上彩色徽标");
assert(outcomeTone("failed") === "crit", "失败要红");
assert(outcomeTone("throttled") === "warn", "被节流是等一等就会好：不拿去红")

// 3) 证据：就绪时带判定 / 大小 / 保留期。
assert(
  evidenceLabel({
    available: true,
    verdict: "warn",
    sizeBytes: 2048,
    retentionDays: 6,
  }) === "报告已就绪 · warn · 2 KiB · 还剩 6 天",
  "就绪时四项都要露出来",
);
assert(
  evidenceLabel({ available: true }) === "报告已就绪",
  "字段缺省时不能拼出多余的“ · ”"
);

// 4) 四类「看不到」必须各有各的话，不能统一成“暂无数据”。
const reasons: Array<[string, string]> = [
  ["not_yet_available", "报告同步中（已自动重试）"],
  ["evidence_not_configured", "证据服务未接入：只能看到任务进度"],
  ["tenant_unbound", "该网关还没绑定客户，读不到证据"],
  ["evidence_unavailable", "证据服务不可达（不是没有报告）"],
  ["evidence_unauthorized", "读取证据的令牌无效或已过期（换凭据，不是没有报告）"],
];
for (const [reason, expected] of reasons) {
  assert(
    evidenceLabel({ available: false, reason }) === expected,
    `reason=${reason} 的文案不对`,
  );
}
assert(
  evidenceLabel({ available: false }) === "报告不可见",
  "没给 reason 时也不能说成“没有报告”",
);

// 5) 下发失败：每个闸门都有下一步；未知码保留状态码与原文。
const cases: Array<[string, string]> = [
  ["investigation_not_granted", "这台机器没开这个调查面：先去网关侧「调查」页授予它。"],
  ["investigation_not_supported", "这台机器的 agentd 还不认识这一题（多半是没升级）。"],
  ["investigation_unsupported", "这台机器的 agentd 还不认识这一题（多半是没升级）。"],
  ["investigation_in_flight", "上一次调查还没回执，稍后再试。"],
  ["investigation_quota_exceeded", "这一小时的调查次数用尽，等一下再试。"],
  ["agent_investigate_unsupported", "该网关的 gwlinkd 版本太旧，不支持下发调查（需 ≥ 0.22）。"],
  ["agent_not_found", "中心还没见过这台 Agent（等它上报一次状态）。"],
  ["light_not_configured", "灯塔探测不可用：检查中心 [light] 配置、网关客户绑定与已注册灯塔。"],
  ["light_register_failed", "签发灯塔探测授权失败：检查中心存储与灯塔配置。"],
];
for (const [code, expected] of cases) {
  assert(describeErrorCode(code, 400) === expected, `${code} 的文案不对`);
}
assert(
  describeErrorCode("investigation_topic_moved", 400) ===
    "这个题目已迁出调查通道：自检、主机清单、限时观测、进程事实各有入口。",
  "迁出题面要有迁移提示",
);
assert(
  describeErrorCode("something_new", 422, "boom") === "下发失败（something_new）：boom",
  "未知码要保留状态码与原文，便于排障",
);
assert(
  describeDispatchError(
    "investigation_unsupported: agent has not reported capabilities",
  ) === "这台机器的 agentd 还不认识这一题（多半是没升级）。",
  "命令回执里的网关拒绝码也要翻成下一步动作",
);
assert(
  describeDispatchError("custom_failure: detail") === "custom_failure: detail",
  "未知回执码保留原文",
);
assert(
  describeLaunchError(new ApiError(409, "/x", { code: "investigation_in_flight" })) ===
    "上一次调查还没回执，稍后再试。",
  "ApiError 要走同一张表",
);
assert(
  describeLaunchError("network down").startsWith("下发失败："),
  "非 ApiError 也要有一句人话",
);

// 6) 正文格式化：JSON 美化；非 JSON 原样（正文不保证是 JSON）。
assert(prettyJson('{"a":1}') === '{\n  "a": 1\n}', "JSON 要缩进");
assert(prettyJson("not json") === "not json", "非 JSON 原样");
assert(prettyJson(undefined) === "", "空正文 → 空串");

console.log("agent-investigation presentation: ok");
