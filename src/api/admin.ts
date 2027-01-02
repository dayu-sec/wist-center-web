// WistCenter 全局控制中心 Admin API client.
//
// 面向 AdminFacingInterface 的 HTTP 管理接口（Control.AdminFacingInterface）：
// 节点态势 / 状态视图 / 节点管理 / 版本发布 / 升级计划。
// 后端接口尚未实现时，请求失败自动回退到 example 数据（source: "example"），
// 保证前端独立可渲染；接入真实后端后自动切换为 "real"。

// 制品来源的版本粗解析也收到共享包里（与 `PackagePanel` 同一个）。
export { versionFromArtifactUrl } from "@dayu-sec/wist-web-core/artifact";
// 管理 token 的机制（存取 / 变更通知 / 统一错误类型 / 401·429 归类 / 信封解析）与网关侧同一份。
import {
  AdminApiError as ApiError,
  createAdminAuth,
  isRateLimitedError,
  isUnauthorizedError,
  readAdminApiError,
} from "@dayu-sec/wist-web-core/auth";

// 升级计划 spec 的口径抽到纯模块：页面 / 手动升级 / 契约测试共用一份。
import {
  jsonKnowledgePushSpec,
  jsonUpgradeSpec,
  type UpgradeTarget,
} from "../upgradeSpec";
export { jsonKnowledgePushSpec, jsonUpgradeSpec, type UpgradeTarget };

export type GatewayStatus = "online" | "offline" | (string & {});
export type GatewayHealth = "healthy" | "degraded" | "unhealthy" | "unknown";

export interface GatewayStatusView {
  gatewayId: string;
  instanceId: string;
  version: string;
  // 网关宿主侧依赖工具版本（gops / gx，装在 `$HOME/bin`，由 gwlinkd 探测上报）；老数据为 null。
  gopsVersion: string | null;
  gxVersion: string | null;
  // gwlinkd（网关宿主侧常驻）**自身**版本；与上面 `version`（网关容器）分开。老数据为 null。
  gwlinkdVersion: string | null;
  // 网关部署模式（self / platform）；老网关未上报 / 老中心不返回时为 null。
  deploymentMode: string | null;
  // 网关对外域名（管理面「对外地址」‖`[server] public_base_url`）；后端 0.9 起上报，老数据为 null。
  publicBaseUrl: string | null;
  status: GatewayStatus;
  health: GatewayHealth;
  memoryBytes: number | null;
  cpuPercent: number | null;
  lastSeenAt: string;
  // 富化（见 wist-design edge/gateway-status-report.md）：后端 0.6.1 起上报；老数据为 null。
  uptimeSeconds: number | null;
  agentCount: number | null;
  onlineAgents: number | null;
  offlineAgents: number | null;
  lastSeenLagSeconds: number | null;
  storeBytes: number | null;
  ingestAcceptedTotal: number | null;
  ingestRejectedTotal: number | null;
  lastIngestAt: string | null;
  memoryTotalBytes: number | null;
  load1m: number | null;
  load5m: number | null;
  load15m: number | null;
  diskUsagePercent: number | null;
  diskTotalBytes: number | null;
  diskAvailableBytes: number | null;
}

export interface GatewayListView {
  gatewayCount: number;
  onlineCount: number;
  degradedCount: number;
  offlineCount: number;
  updatedAt: string;
}

export interface GatewayUptime {
  gatewayId: string;
  window: string;
  /** 在线率 0..1；无历史数据 / VM 不可达 → null。 */
  uptime: number | null;
}

/** 网关在一个 Unix 秒时间戳上的历史指标采样。 */
export interface GatewayHistorySample {
  at: number;
  online: number | null;
  memoryBytes: number | null;
  cpuPercent: number | null;
  /** 富化指标（可选）：老后端 / 老样本可能没有这些序列。 */
  uptimeSeconds?: number | null;
  agentCount?: number | null;
  onlineAgents?: number | null;
  offlineAgents?: number | null;
  lastSeenLagSeconds?: number | null;
  storeBytes?: number | null;
  load1m?: number | null;
  diskUsagePercent?: number | null;
}

/** 网关历史趋势；当前详情页请求最近 1 小时、每分钟一个采样点。 */
export interface GatewayHistory {
  gatewayId: string;
  window: string;
  stepSeconds: number;
  samples: GatewayHistorySample[];
}

/** 单个 Agent 的历史采样，额外包含管理接口时延。 */
export interface AgentHistorySample extends GatewayHistorySample {
  adminLatencyMs: number | null;
}

export interface AgentHistory {
  agentId: string;
  gatewayId: string;
  window: string;
  stepSeconds: number;
  samples: AgentHistorySample[];
}

export interface AgentStatusView {
  agentId: string;
  instanceId: string;
  version: string;
  status: GatewayStatus;
  health: GatewayHealth;
  memoryBytes: number | null;
  cpuPercent: number | null;
  adminLatencyMs: number | null;
  lastSeenAt: string;
  /** 机器身份：中心页要能回答“这是哪台机器”。旧网关不报 → `null`（不是空串）。 */
  nodeId: string | null;
  hostname: string | null;
  /** 形如 `en0 192.168.1.5/24`；空表 = 没报过 / 确实没有地址。 */
  ipAddresses: string[];
  /** 数据清单（采集授权 + 调查数据）；旧网关不报 → `null`（不是空清单）。 */
  dataManifest: AgentDataManifest | null;
}

/** 中心级 Agent 总览行：`AgentStatusView` + 归属网关（用于跳转详情页 / 按网关定位）。 */
export interface AgentFleetView extends AgentStatusView {
  gatewayId: string;
}

/** 数据清单里的一条采集来源：来源类型 + 目标（文件路径 / exporter / 指标间隔 / auto）。 */
export interface AgentDataSource {
  kind: string;
  target: string;
}

/** 一条采集原因（结构化）。 */
export interface AgentCollectionReason {
  kind: string;
  subject: string;
  detail: string;
}

/** 一个采集目标的结果（指标类采集才有）。 */
export interface AgentCollectionTarget {
  targetRef: string;
  resourceRef: string;
  /** `succeeded` / `failed` / `pending`（采集器原样给的）。 */
  status: string;
  lastError: string | null;
}

/** 数据清单里的一条采集授权（一个采集面 = 一份常驻工作）。 */
export interface AgentCollectionEntry {
  family: string;
  workId: string;
  /** `active` / `paused`（撤回与取代的历史版本不进清单）。 */
  status: string;
  planVersion: number;
  /** agentd 回报过的版本；`null` = 还没回报（网关侧看到的就是漂移）。 */
  acknowledgedVersion: number | null;
  /** 前置条件：`ready` / `blocked`；`null` = 旧 agentd 没报。 */
  collectionPrerequisites: string | null;
  /** 执行结果：`success` / `partial` / `failure` / `cancelled` / `pending`；`null` = 旧 agentd。 */
  collectionResult: string | null;
  /** 原因（结构化）；`null` = 旧 agentd 没报。 */
  collectionReasons: AgentCollectionReason[] | null;
  /** 逐目标结果（指标类采集才有）；`null` = 旧 agentd / 本机未报。 */
  collectionTargets: AgentCollectionTarget[] | null;
  inputs: AgentDataSource[];
}

/** 数据清单里的一份调查数据（一条已落盘报告的摘要，不带正文）。 */
export interface AgentInvestigationEntry {
  commandId: string;
  topic: string;
  observedAt: string;
  /** `ok` / `warn` / `fail`；报告里没写就是 `unknown`。 */
  overall: string;
  verdict: string;
  findingsOk: number;
  findingsWarn: number;
  findingsFail: number;
  /** 无法判定（读不到 / 平台不支持）：不能当成正常。 */
  findingsUnknown: number;
  /** `false`（如 `exposure`）时不得渲染成“全部正常”。 */
  judged: boolean;
}

/** 一台 Agent 的数据清单：采集授权 + 调查数据。 */
export interface AgentDataManifest {
  collectedAt: string;
  collection: AgentCollectionEntry[];
  investigations: AgentInvestigationEntry[];
  /** 本机实际开的调查面（网关上界 ∩ 本机 grant）；`null` = 旧网关未上报。 */
  investigationGranted: string[] | null;
  /** agentd 自报的调查能力面；`null` = 旧 agentd / 刚升级还没心跳。 */
  investigationCapabilities: string[] | null;
}

/**
 * 调查题目（与 `wist-contracts` 题面注册表同一闭集：只增不改名）。
 *
 * `hint` 是给人看的：调查会在客户机上跑几十秒到两分钟，点之前要知道它在干什么。
 * `params` 决定这一题在页面显示哪些参数输入（跨题参数网关会直接拒绝）。
 */
export const INVESTIGATION_TOPICS = [
  {
    id: "disk",
    label: "磁盘",
    hint: "占用最高的目录与文件系统",
    params: ["top", "min_size", "depth", "max_seconds"],
  },
  { id: "load", label: "负载", hint: "CPU / 内存 / 进程压力", params: [] },
  {
    id: "accounts",
    label: "账号",
    hint: "本地用户、sudo 权限、空口令",
    params: [],
  },
  {
    id: "persistence",
    label: "持久化",
    hint: "开机自启、定时任务、服务",
    params: [],
  },
  {
    id: "exposure",
    label: "暴露面",
    hint: "监听端口与对外开放情况（仅证据，不做安全判定）",
    params: [],
  },
  {
    id: "logins",
    label: "登录历史",
    hint: "成功/失败登录、最后登录与当前会话",
    params: ["since", "limit", "source"],
  },
  {
    id: "telemetry-health",
    label: "采集自检",
    hint: "采集链路自身是否健康",
    params: [],
  },
  {
    id: "weak-passwords",
    label: "弱口令",
    hint: "用随独立弱口令字典库下发的字典核对本机账号口令（仅本机比对，不回传哈希/明文）",
    params: ["limit", "max_seconds"],
  },
] as const;

/** 证据视图：报告在证据库里到没到、能不能读。 */
export interface AgentInvestigationEvidence {
  available: boolean;
  /** 不可用时的原因：**不是**“没有报告”，页面要分开说。 */
  reason?:
    | "not_yet_available"
    | "evidence_not_configured"
    | "tenant_unbound"
    | "evidence_unavailable"
    | "evidence_unauthorized"
    | (string & {});
  kind?: string;
  verdict?: string;
  sizeBytes?: number;
  sensitivity?: string;
  /** 还能读几天（证据库保留期）。 */
  retentionDays?: number;
}

/** 一条调查任务的进度（网关随 Agent 状态上报）。 */
export interface AgentInvestigationTask {
  commandId: string;
  topic: string;
  /** `queued`（还没取走）/ `claimed`（在扫）/ `acked`（已回执）。 */
  state: "queued" | "claimed" | "acked" | (string & {});
  requestedAt: string;
  claimedAt: string | null;
  ackedAt: string | null;
  outcome: string | null;
  detail: string | null;
  evidence: AgentInvestigationEvidence;
}

/** 最近一次下发的回执（中心命令队列）：网关拒绝时**不会有任务**，只有它能说真话。 */
export interface AgentInvestigationDispatchResult {
  commandId: string;
  state: string;
  requestedAt: string;
  resultStatus?: number;
  resultError?: string;
}

export interface AgentInvestigationList {
  gatewayId: string;
  agentId: string;
  /** 这份任务状态的上报时刻；`null` = 网关还没报过。 */
  reportedAt: string | null;
  lastDispatch: AgentInvestigationDispatchResult | null;
  tasks: AgentInvestigationTask[];
}

/** 一次已下发的调查。 */
export interface AgentInvestigationDispatched {
  gatewayId: string;
  agentId: string;
  commandId: string;
  topic: string;
  state: string;
  /** 暴露面调查的灯塔探测授权签发结果（其它题面 / 旧中心没有）。 */
  lightProbe?: AgentLightProbeOutcome | null;
}

/** 一座灯塔的探测许可（下发回执里的引用，不含取件号）。 */
export interface AgentLightProbePermit {
  lighthouseId: string;
  vantageId: string;
  kind: string;
  probeId: string;
  endpoint: string;
}

/** 中心对本次暴露面调查的灯塔探测授权签发结果。 */
export interface AgentLightProbeOutcome {
  queued: boolean;
  /** `queued=false` 时的跳因：no_probe_ports / no_customer_binding / no_lighthouse_registered / light_disabled。 */
  reason?: string;
  mode?: string;
  /** `discovered`（端口由本次暴露面调查发现）。 */
  portsSource?: string;
  targets?: number[];
  lighthouses?: AgentLightProbePermit[];
  expiresAt?: string;
}

/** 调查下发参数（按题面过滤：只发送当前题面允许的参数）。 */
export interface LaunchAgentInvestigationInput {
  topic: string;
  top?: number;
  minSize?: number;
  depth?: number;
  maxSeconds?: number;
  since?: number;
  limit?: number;
  source?: string;
  reason?: string;
}

export type GatewayInstanceLifecycleState =
  "Provisioned" | "Initializing" | "Linked";

/**
 * 生命周期状态归一：旧中心会发 `Running`（0.24 及以前）和 `Failed`（已从契约删除）。
 *
 * 前后端滚动升级期间两边都可能先动：读到旧值不能把页面打崩，也不能把一个已不存在的
 * 状态原样宣出来。`Running` 与 `Linked` 同义；其余旧值（`Failed` / 未知）按未接入处理。
 */
function normalizeLifecycle(raw: string): GatewayInstanceLifecycleState {
  switch (raw) {
    case "Linked":
    case "Running":
      return "Linked";
    case "Initializing":
      return "Initializing";
    default:
      return "Provisioned";
  }
}

export interface GatewayInstance {
  gatewayId: string;
  instanceId: string;
  lifecycleState: GatewayInstanceLifecycleState;
  createdAt: string;
  initializedAt: string | null;
  /** 控制中心生成的不含凭证初始化入口；旧版本接口可能不返回。 */
  initUrl?: string;
  /** 归档时刻；`null` = 未归档。归档是**标记**（默认视图隐藏、可恢复），不是删除。 */
  archivedAt: string | null;
  /** 隔离时刻；`null` = 正常。隔离 = 中心不再向它发起任何下发（计划 / 命令 / 策略）。 */
  quarantinedAt?: string | null;
  /** 隔离原因（交接说明，可空；解除隔离时后端一并清空）。 */
  quarantineReason?: string | null;
  /** 业务身份绑定（Center 字段名 `customer_id`；数据面叫 `tenant_id`）。未绑定 → null。 */
  customerId?: string | null;
  /** 绑定下发/生效状态：bound / applied / drift / failed；未绑定 → null。 */
  bindingStatus?: string | null;
  bindingRevision?: number | null;
  /** 绑定时指定的 wparse 事件号实例段（`WP_INS_ID`，100..=1123）；旧后端不返回 → null。 */
  wpInsId?: number | null;
  /** 实例号显式释放的时刻 / 操作者；非空 = 已释放（可被其他网关使用）。 */
  wpInsIdReleasedAt?: string | null;
  wpInsIdReleasedBy?: string | null;
  bindingAppliedRevision?: number | null;
  bindingAppliedAt?: string | null;
  bindingLastError?: string | null;
  /** 网关**自报**的 tenant_id（漂移时用来对照；权威值仍是 customerId）。 */
  reportedTenantId?: string | null;
  /** 最后一次状态上报时刻；`null` = **从未上报过**（这一列只有状态上报会写）。 */
  lastSeenAt?: string | null;
  /**
   * 可达性（服务端派生，与在线窗口同一口径）：`online` / `offline` / `never_reported`。
   *
   * 为什么不用状态接口的 `status` 判：它只包含**上报过**的网关、且只有 online/offline
   * 两值 —— 「从未上报」只能靠「不在列表里」猜，而这个缺席还会被归档过滤干扰。
   * 旧中心不返回这个字段 → `undefined`，页面退回按状态视图推断。
   */
  reachability?: "online" | "offline" | "never_reported";
}

/** 网关实例安装指引（创建后交付给操作者）。 */
export interface GatewayInstallInfo {
  installCommand: string;
  cloudImage: string;
  initUrl: string;
  /** Center 创建实例时签发的一次性接入券，仅在创建回执中交付。 */
  linkToken: string;
  /** 服务端生成的 curl 验证命令（Bearer 使用一次性接入券）。 */
  initCurl: string;
  /** 控制中心 CA 信任证书；未启用 TLS 时为空。 */
  trustBundlePem: string | null;
  /** 全量安装命令（`curl ... | bash`）：在目标主机装 gops/gx 并拉起 gateway-stack；旧后端可能不返回。 */
  installAllCommand?: string;
  /** 前置环境准备命令（`curl ... | bash`）：补 tar/docker/compose；旧后端可能不返回。 */
  prepareCommand?: string;
  /** 「只装 gwlinkd」命令（`curl ... | bash`）：网关已部署时只补装宿主侧 wist-gwlinkd；旧后端可能不返回。 */
  installLinkdCommand?: string;
}

/** 创建网关实例返回：**仅实例视图**。接入凭据不在 create 响应里交付（设计 §8）。 */
export interface AdminCreateGatewayInstanceReturned {
  instance: GatewayInstance;
}

/** 生成/轮换接入券 返回：新的安装指引（含一次性明文 linkToken）+ 到期时刻。 */
export interface AdminRotateGatewayLinkTokenReturned {
  gatewayId: string;
  install: GatewayInstallInfo;
  /** 接入券到期时刻（RFC3339）；**短 TTL**，过期需重新生成/轮换。 */
  linkExpiresAt: string | null;
}

/** 网关生命周期一次状态转变记录（过程历史）。 */
export interface LifecycleEvent {
  gatewayId: string;
  fromState: GatewayInstanceLifecycleState | null;
  toState: GatewayInstanceLifecycleState;
  at: string;
}

/** 换绑审计事件：谁在什么时候把哪台网关绑到哪个客户（换绑带旧值）。 */
export interface GatewayBindingAuditEvent {
  gatewayId: string;
  customerId: string;
  previousCustomerId: string | null;
  revision: number;
  requestedBy: string;
  at: string;
}

export interface GatewayCustomerBinding {
  gatewayId: string;
  customerId: string;
  status: string;
  boundAt: string;
  /** 绑定版本（换绑递增；同客户重复绑定不递增）。 */
  revision: number;
  /** wparse 事件号的实例段（`WP_INS_ID`）；旧后端不返回 → null。 */
  wpInsId: number | null;
  /** 实例号显式释放的时刻 / 操作者；两者都为 null = 仍占用。 */
  wpInsIdReleasedAt: string | null;
  wpInsIdReleasedBy: string | null;
  /** 网关已上报生效的版本；null = 未生效。 */
  appliedRevision: number | null;
  appliedAt: string | null;
  lastError: string | null;
}

export interface GatewayInitialConfig {
  gatewayId: string;
  controlCenterEndpoint: string;
  protocolVersion: string;
  serverTlsRequired: boolean;
  enrollmentTokenId: string;
  /** 首次接入时随配置带出的业务身份（Center 字段名 customer_id → 数据面 tenant_id）。 */
  tenantId: string | null;
  bindingRevision: number | null;
}

/**
 * 安装包里的一个**制品**：一个平台 + 内容摘要 + 取件地址。
 *
 * 平台由中心从包自身解析（二进制包文件名 / 包内目录名切 target-triple）；
 * 部署栈类包解析不出时为 `null`（界面显示「通用」）。
 */
export interface ReleaseArtifact {
  /** 目标平台（target-triple）；无平台概念的包为 null。 */
  platform: string | null;
  /** 制品内容 sha256（裸小写 hex）；老记录可能为空串。 */
  sha256: string;
  /** 取件地址（中心镜像后的下载 URL）。 */
  source: string;
}

/**
 * 一个**安装包**：一个版本 + 多个平台制品（galaxy-ops 一次录入两平台；galaxy-flow 等一次录入三平台）。
 *
 * 目录字段 `component` 与托管字段 `status` / `publishedAt` 由中心外挂（`ReleasePackageRecord`）。
 */
export interface ReleasePackage {
  /** 组件（目录键，如 `galaxy-ops`）。 */
  component: string;
  version: string;
  artifacts: ReleaseArtifact[];
  /** 包级托管状态：`published`（在用）/ `expired`（已过期）。 */
  status: string;
  /** 首次录入时间（包级，取组内最早）。 */
  publishedAt: string;
  /** 包内 `compat.json`（声明的兼容范围）；没有声明 → null。 */
  compat: CompatManifest | null;
  /** 按**当前中心版本**算出的兼容性报告；老后端 / 未检查 → null。 */
  compatibility: CompatReport | null;
}

/** 兼容性结论（与 `wist-release::compat::CompatStatus` 同值）。 */
export type CompatStatus = "ok" | "warn" | "error" | "unknown";

/** 单条检查的严重级别。 */
export type CompatSeverity = "ok" | "warn" | "error";

/** 一条具体检查：某个 peer 的声明范围 vs 当前实际版本。 */
export interface CompatCheck {
  /** 被检查的包（组件名）。 */
  package: string;
  version: string;
  /** 对端组件名；无声明时是 `*`。 */
  peer: string;
  /** 声明的范围；无声明时是 `*`。 */
  required: string;
  /** 当前实际版本；拿不到时为空串。 */
  actual: string;
  ok: boolean;
  severity: CompatSeverity;
  /** 可读结论（页面直接展示这句话）。 */
  message: string;
}

/** 一次兼容性检查的完整报告（可直接渲染）。 */
export interface CompatReport {
  status: CompatStatus;
  checkedAt: string;
  /** 检查时掌握的 peer 版本（`component → version`）。 */
  current: Record<string, string>;
  checks: CompatCheck[];
}

/** 包内 `compat.json`：**声明的**兼容范围（发布侧填，中心原样带出）。 */
export interface CompatManifest {
  component: string;
  version: string;
  /** 上游 / 管理器必须满足的范围。 */
  requires: Record<string, string>;
  /** 能服务的下游范围（不满足只告警）。 */
  supports: Record<string, string>;
  /** 混合版本期间可共存的范围（配合 `compatMode`）。 */
  coexistsWith: Record<string, string>;
  compatMode: boolean;
  /** 需要“旧+新都能谈”的中间版本。 */
  bridge: string[];
  reversible: boolean;
}

/** 灰度发布计划里的一个阶段（模型 `Control.Rollout.RolloutPhase`）。 */
export interface RolloutPhase {
  phaseIndex: number;
  targetIds: string[];
  /** manual | all_succeeded | success_rate:<NN> */
  advanceRule: string;
  /** pending | rolling | completed */
  status: string;
}

/** 灰度发布计划（模型 `Control.Rollout.RolloutPlan`；中心铺的是网关，target = gateway_id）。 */
export interface RolloutPlan {
  planId: string;
  /** 今天只有 `upgrade`。 */
  action: string;
  /** 动作参数（JSON）：`{"targets":[{"component","target_version"}]}`。 */
  spec: string;
  deadlineAt: string | null;
  timeoutSeconds: number;
  phases: RolloutPhase[];
  batchSize: number;
  /** 当前进行到第几阶段（0 = 尚未开始）。 */
  currentPhase: number;
  /** draft | rolling | completed | failed | canceled */
  status: string;
  createdBy: string;
  createdAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  /** 归档时刻（`null` = 未归档）。归档是标记：计划与条目全留，默认列表不再展示。 */
  archivedAt: string | null;
}

/** 计划里逐目标（网关）的一行（模型 `Control.Rollout.RolloutPlanEntry`）。 */
export interface RolloutPlanEntry {
  targetId: string;
  workId: string | null;
  /** pending | dispatched | succeeded | failed */
  status: string;
  detail: string;
  /** 本次任务 ID（网关 `tasks/<kind>-<task_id>-<ts>/`）；同一份计划重试会变。 */
  taskId: string | null;
  /** 任务执行日志目录（网关本机路径）；仅在网关回报了任务日志时存在。 */
  logDir: string | null;
  /** 任务执行日志摘要（失败回执才带；网关侧已脱敏，中心再截一次）。 */
  logExcerpt: string | null;
  updatedAt: string;
}

/** 计划 + 逐目标进度（模型 `Control.Rollout.RolloutPlanView`）。 */
export interface RolloutPlanDetail {
  plan: RolloutPlan;
  entries: RolloutPlanEntry[];
}

/**
 * 「Agent 包下发」（发布 ②）的计划动作值。
 *
 * 与 Rust 侧 `wist_control::ACTION_PUSH_AGENT_PACKAGE` / `wist-gwlinkd` **同值** —— 两边各钉一手，
 * 漂移会把 ② 静默当成 `upgrade`（拿 agentd 包去跑 gops）。见设计
 * `edge/agent-package-push-to-gateways.md`。
 */
export const AGENT_PACKAGE_PUSH_ACTION = "push-agent-package";

/**
 * 「审批终端包下发」的计划动作值。
 *
 * 与 Rust 侧 `wist_control::ACTION_PUSH_APPROVER_PACKAGE` / `wist-gwlinkd` **同值**。
 * 与 Agent 包下发同构：gwlinkd 取 `wist-approve` 三平台包 → 环回交付网关的
 * 「审批终端安装包」管理；审批人之后从网关下载。
 */
export const APPROVER_PACKAGE_PUSH_ACTION = "push-approver-package";

/**
 * 「知识库包下发」的计划动作值。
 *
 * 与 Rust 侧 `wist_control::ACTION_PUSH_KNOWLEDGE_PACKAGE` / `wist-gwlinkd` **同值**。
 * 知识库是内容：gwlinkd 取包 → 落到投放目录（含 `.sig`）→ 环回交付网关知识库管理；
 * `activate` 决定录入后是否立即切生效指针。见设计 `edge/knowledge-package-push-to-gateways.md`。
 */
export const KNOWLEDGE_PACKAGE_PUSH_ACTION = "push-knowledge-package";

/**
 * 「弱口令字典下发」的计划动作值。
 *
 * 与 Rust 侧 `wist_control::ACTION_PUSH_WEAK_PASSWORD_DICTIONARY` / `wist-gwlinkd` **同值**。
 * 独立字典库（单制品、无平台）：gwlinkd 取 `wist-weak-passwords` 包 → 环回交付网关；
 * 网关校验后把它切为弱口令调查使用的当前生效字典（不重建网关）。
 */
export const WEAK_PASSWORD_DICTIONARY_PUSH_ACTION =
  "push-weak-password-dictionary";

/**
 * 「证书下发」的计划动作值。
 *
 * 与 Rust 侧 `wist_control::ACTION_PUSH_CERTIFICATE` / `wist-gwlinkd` **同值**。
 * 把中心当前的**公开证书**（CA 根）按类型下发给网关宿主侧身份目录（gwlinkd 落盘）。
 * 证书不是发布制品：`target_version` 留空，由中心在派发时按当前证书指纹填。
 */
export const CERTIFICATE_PUSH_ACTION = "push-certificate";

export interface GlobalPolicyDispatch {
  dispatchId: string;
  policyVersion: string;
  targetCount: number;
  status: string;
  dispatchedAt: string;
}

// ── 北向命令 ──

export interface CreateGatewayInstanceCommand {
  gatewayName: string;
  requestedBy: string;
}

export interface RotateGatewayLinkTokenCommand {
  gatewayId: string;
  requestedBy: string;
  /** 安装命令里的部署模式（self / platform）；缺省 self。 */
  mode?: "self" | "platform";
}

export interface BindGatewayCustomerCommand {
  gatewayId: string;
  customerId: string;
  /** wparse 事件号的实例段（`WP_INS_ID`，100..=1123）。 */
  wpInsId: number;
  requestedBy: string;
}

export interface ReleaseGatewayWpInsIdCommand {
  gatewayId: string;
  requestedBy: string;
}

export interface GetGatewayInitialConfigCommand {
  gatewayId: string;
  requestedBy: string;
}

export interface PublishReleaseCommand {
  /** 版本号可省：不填时由中心从**包地址**（文件名 / 包内目录名）自动解析。 */
  version?: string;
  artifactUrl: string;
  /**
   * 期望内容摘要（sha256，可带 `sha256:` 前缀）：中心拿块字节核对，不符即拒。
   *
   * **必填**：包的 sha256 是内容身份，缺了就没有可校验的事实来源（页面也按必填拦）。
   */
  expectedSha256: string;
  requestedBy: string;
}

export interface CreateUpgradePlanCommand {
  /** 动作面：`upgrade` / [`AGENT_PACKAGE_PUSH_ACTION`]（② Agent 包下发）。 */
  action: string;
  /** 动作参数（JSON 字符串）；`upgrade` 用 `jsonUpgradeSpec` 从结构化目标拼。 */
  spec: string;
  /** 计划要铺到的目标（gateway_id）。 */
  targetIds: string[];
  /**
   * 分几段灰度（1 = 不分批，一把到位）。可用段数受台数限制，见 `availablePhaseCounts`。
   * **阶段由中心服务端按阶梯切**，前端只给这个数。
   */
  phaseCount: number;
  /** RFC3339 绝对截止。 */
  deadlineAt: string;
  /** 执行预算（秒），必须为正。 */
  timeoutSeconds: number;
  /** 每阶段内同时执行的台数（0 = 不节流）。 */
  batchSize: number;
}

export interface PlanRefCommand {
  planId: string;
}

/** 手动升级脚本请求：网关 + 组件（支持 gwlink / gateway-stack 命名）+ 版本命名。 */
export interface GatewayUpgradeScriptCommand {
  gatewayId: string;
  component: string;
  version: string;
}

/** 中心生成的手动升级脚本（页面展示 / 下载）。 */
export interface GatewayUpgradeScript {
  gatewayId: string;
  component: string;
  version: string;
  filename: string;
  script: string;
  /** `curl ... | bash` 一行命令（短命签名）。 */
  command: string;
  /** 命令过期时刻（RFC3339）。 */
  expiresAt: string;
}

/** 重派一份计划的失败目标；`targetIds` 省略 / 为空 = 该计划里**所有**失败目标。 */
export interface RetryPlanCommand {
  planId: string;
  targetIds?: string[];
}

// ── 结果信封：数据 + 来源标记 ──

export interface ExampleResult<T> {
  data: T;
  source: "real" | "example";
}

// ── 认证与请求包装 ──

export const ADMIN_AUTH_CHANGED_EVENT = "warpInsightCenterAuthChanged";
const GATEWAY_INIT_CURL_STORAGE_KEY = "warpInsightGatewayInitCurls";

// 管理 token 的存取 / 变更通知、统一错误类型与 401/429 归类、错误信封解析都收在共享包
// `@dayu-sec/wist-web-core/auth`（与 wist-gateway-web 同一份实作，只有 key / 事件名不同）。
const adminAuth = createAdminAuth({
  storageKey: "warpInsightCenterApiToken",
  authChangedEvent: ADMIN_AUTH_CHANGED_EVENT,
});

export const getAdminApiToken = adminAuth.getAdminApiToken;
export const setAdminApiToken = adminAuth.setAdminApiToken;
export const clearAdminApiToken = adminAuth.clearAdminApiToken;

export { ApiError, isRateLimitedError, isUnauthorizedError };

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const adminToken = getAdminApiToken();
  const response = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(adminToken ? { authorization: `Bearer ${adminToken}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const { code, detail } = await readAdminApiError(response);
    // 中心**明确**说这把 token 不对（invalid_admin_bearer_token）时就地清掉：否则坏 token 会被
    // 一直保留并轮询，把本机 IP 打到限流封禁（429）——“token 错”被伪装成“被限流”。
    if (response.status === 401 && code === "invalid_admin_bearer_token") {
      clearAdminApiToken();
    }
    if (response.status === 429) {
      const retryAfter = Number.parseInt(
        response.headers.get("Retry-After") ?? "",
        10,
      );
      throw new ApiError(response.status, path, {
        code,
        detail,
        retryAfterSeconds:
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60,
      });
    }
    throw new ApiError(response.status, path, { code, detail });
  }
  return (await response.json()) as T;
}

/** 将创建回执中的 init curl 临时保存在当前浏览器会话，供实例详情页复用。 */
export function storeGatewayInitCurl(
  gatewayId: string,
  initCurl: string,
): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(GATEWAY_INIT_CURL_STORAGE_KEY);
    const values: Record<string, string> = raw ? JSON.parse(raw) : {};
    values[gatewayId] = initCurl;
    window.sessionStorage.setItem(
      GATEWAY_INIT_CURL_STORAGE_KEY,
      JSON.stringify(values),
    );
  } catch {
    // 会话存储不可用时，创建回执仍会在当前页面直接展示命令。
  }
}

/** 读取当前会话中保存的 init curl；历史实例没有回执时返回 null。 */
export function readGatewayInitCurl(gatewayId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(GATEWAY_INIT_CURL_STORAGE_KEY);
    if (!raw) return null;
    const values: unknown = JSON.parse(raw);
    if (!values || typeof values !== "object") return null;
    const value = (values as Record<string, unknown>)[gatewayId];
    return typeof value === "string" && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

// ── 请求失败回退 example 数据 ──

async function fetchOrFallback<T>(
  path: string,
  fallback: () => T,
  init?: RequestInit,
): Promise<ExampleResult<T>> {
  try {
    const data = await requestJson<T>(path, init);
    return { data, source: "real" };
  } catch (error) {
    // 429（限流）与 401（缺 / 错 token）都**不**回落示例数据：前者要让页面显示限流提示，
    // 后者是“没鉴权”，回落成假数据会让人误以为后端有数据（真因是没填对 token）。
    if (isRateLimitedError(error) || isUnauthorizedError(error)) throw error;
    return { data: fallback(), source: "example" };
  }
}

// ── 类型归一化（snake_case / camelCase 容错） ──

function requiredString(value: unknown, fieldName: string): string {
  if (typeof value === "string") return value;
  throw new Error(`Invalid API response: missing ${fieldName}`);
}

function requiredNumber(value: unknown, fieldName: string): number {
  if (typeof value === "number") return value;
  throw new Error(`Invalid API response: missing ${fieldName}`);
}

function pick(obj: any, ...names: string[]): unknown {
  for (const name of names) {
    if (obj?.[name] !== undefined) return obj[name];
  }
  return undefined;
}

function nullableNumber(payload: any, ...names: string[]): number | null {
  const value = pick(payload, ...names);
  return typeof value === "number" ? value : null;
}

/** 可空字符串：缺失 / `null` / 空串 → null；否则原样。 */
function nullableString(payload: any, ...names: string[]): string | null {
  const value = pick(payload, ...names);
  return typeof value === "string" && value.length > 0 ? value : null;
}

function normalizeGatewayStatus(value: unknown): GatewayStatus {
  // 模型 status 为 String，取值域未收紧；异常上报值不击穿整个列表，原样透传（徽标兜底显示离线）。
  if (typeof value === "string" && value.length > 0)
    return value as GatewayStatus;
  throw new Error("Invalid API response: invalid gateway status");
}

function normalizeGatewayHealth(value: unknown): GatewayHealth {
  if (value === "healthy" || value === "degraded" || value === "unhealthy")
    return value;
  // 未上报/异常健康值 → "unknown"，徽标显示「未知」。
  return "unknown";
}

function normalizeGatewayStatusView(payload: any): GatewayStatusView {
  return {
    gatewayId: requiredString(
      pick(payload, "gateway_id", "gatewayId"),
      "gateway.gatewayId",
    ),
    instanceId: requiredString(
      pick(payload, "instance_id", "instanceId"),
      "gateway.instanceId",
    ),
    version: requiredString(payload.version, "gateway.version"),
    gopsVersion: nullableString(payload, "gops_version", "gopsVersion"),
    gxVersion: nullableString(payload, "gx_version", "gxVersion"),
    gwlinkdVersion: nullableString(
      payload,
      "gwlinkd_version",
      "gwlinkdVersion",
    ),
    deploymentMode: nullableString(
      payload,
      "deployment_mode",
      "deploymentMode",
    ),
    publicBaseUrl: nullableString(payload, "public_base_url", "publicBaseUrl"),
    status: normalizeGatewayStatus(payload.status),
    health: normalizeGatewayHealth(payload.health),
    memoryBytes: nullableNumber(payload, "memory_bytes", "memoryBytes"),
    cpuPercent: nullableNumber(payload, "cpu_percent", "cpuPercent"),
    lastSeenAt: requiredString(
      pick(payload, "last_seen_at", "lastSeenAt"),
      "gateway.lastSeenAt",
    ),
    uptimeSeconds: nullableNumber(payload, "uptime_seconds", "uptimeSeconds"),
    agentCount: nullableNumber(payload, "agent_count", "agentCount"),
    onlineAgents: nullableNumber(payload, "online_agents", "onlineAgents"),
    offlineAgents: nullableNumber(payload, "offline_agents", "offlineAgents"),
    lastSeenLagSeconds: nullableNumber(
      payload,
      "last_seen_lag_seconds",
      "lastSeenLagSeconds",
    ),
    storeBytes: nullableNumber(payload, "store_bytes", "storeBytes"),
    ingestAcceptedTotal: nullableNumber(
      payload,
      "ingest_accepted_total",
      "ingestAcceptedTotal",
    ),
    ingestRejectedTotal: nullableNumber(
      payload,
      "ingest_rejected_total",
      "ingestRejectedTotal",
    ),
    lastIngestAt: nullableString(payload, "last_ingest_at", "lastIngestAt"),
    memoryTotalBytes: nullableNumber(
      payload,
      "memory_total_bytes",
      "memoryTotalBytes",
    ),
    load1m: nullableNumber(payload, "load_1m", "load1m"),
    load5m: nullableNumber(payload, "load_5m", "load5m"),
    load15m: nullableNumber(payload, "load_15m", "load15m"),
    diskUsagePercent: nullableNumber(
      payload,
      "disk_usage_percent",
      "diskUsagePercent",
    ),
    diskTotalBytes: nullableNumber(
      payload,
      "disk_total_bytes",
      "diskTotalBytes",
    ),
    diskAvailableBytes: nullableNumber(
      payload,
      "disk_available_bytes",
      "diskAvailableBytes",
    ),
  };
}

function normalizeGatewayListView(payload: any): GatewayListView {
  return {
    gatewayCount: requiredNumber(
      pick(payload, "gateway_count", "gatewayCount"),
      "list.gatewayCount",
    ),
    onlineCount: requiredNumber(
      pick(payload, "online_count", "onlineCount"),
      "list.onlineCount",
    ),
    degradedCount: requiredNumber(
      pick(payload, "degraded_count", "degradedCount"),
      "list.degradedCount",
    ),
    offlineCount: requiredNumber(
      pick(payload, "offline_count", "offlineCount"),
      "list.offlineCount",
    ),
    updatedAt: requiredString(
      pick(payload, "updated_at", "updatedAt"),
      "list.updatedAt",
    ),
  };
}

function normalizeGatewayInstallInfo(payload: any): GatewayInstallInfo {
  return {
    installCommand: requiredString(
      pick(payload, "install_command", "installCommand"),
      "install.installCommand",
    ),
    cloudImage: requiredString(
      pick(payload, "cloud_image", "cloudImage"),
      "install.cloudImage",
    ),
    initUrl: requiredString(
      pick(payload, "init_url", "initUrl"),
      "install.initUrl",
    ),
    linkToken: requiredString(
      pick(payload, "link_token", "linkToken"),
      "install.linkToken",
    ),
    initCurl: requiredString(
      pick(payload, "init_curl", "initCurl"),
      "install.initCurl",
    ),
    trustBundlePem:
      pick(payload, "trust_bundle_pem", "trustBundlePem") == null
        ? null
        : String(pick(payload, "trust_bundle_pem", "trustBundlePem")),
    installAllCommand: (() => {
      const raw = pick(payload, "install_all_command", "installAllCommand");
      return raw == null ? undefined : String(raw);
    })(),
    prepareCommand: (() => {
      const raw = pick(payload, "prepare_command", "prepareCommand");
      return raw == null ? undefined : String(raw);
    })(),
    installLinkdCommand: (() => {
      const raw = pick(payload, "install_linkd_command", "installLinkdCommand");
      return raw == null ? undefined : String(raw);
    })(),
  };
}

function normalizeGatewayInstance(payload: any): GatewayInstance {
  const rawInitUrl = pick(payload, "init_url", "initUrl");
  return {
    gatewayId: requiredString(
      pick(payload, "gateway_id", "gatewayId"),
      "instance.gatewayId",
    ),
    instanceId: requiredString(
      pick(payload, "instance_id", "instanceId"),
      "instance.instanceId",
    ),
    lifecycleState: normalizeLifecycle(
      requiredString(
        pick(payload, "lifecycle_state", "lifecycleState"),
        "instance.lifecycleState",
      ) ?? "Provisioned",
    ),
    initializedAt:
      pick(payload, "initialized_at", "initializedAt") === null ||
      pick(payload, "initialized_at", "initializedAt") === undefined
        ? null
        : String(pick(payload, "initialized_at", "initializedAt")),
    createdAt: requiredString(
      pick(payload, "created_at", "createdAt"),
      "instance.createdAt",
    ),
    initUrl:
      rawInitUrl === null || rawInitUrl === undefined
        ? undefined
        : String(rawInitUrl),
    // 归档时刻（`null` = 未归档）。归档是**标记**：默认视图不带它，`include_archived=true` 才有。
    archivedAt: (() => {
      const raw = pick(payload, "archived_at", "archivedAt");
      return raw === null || raw === undefined ? null : String(raw);
    })(),
    // 隔离时刻 / 原因（旧后端不带 → null，页面不冒充已隔离）。
    quarantinedAt: (() => {
      const raw = pick(payload, "quarantined_at", "quarantinedAt");
      return raw === null || raw === undefined ? null : String(raw);
    })(),
    quarantineReason: emptyStringToNull(
      optionalString(pick(payload, "quarantine_reason", "quarantineReason")),
    ),
    // 最后上报时刻 / 可达性（旧后端不返回 → null / undefined，页面退回按状态视图推断）。
    lastSeenAt: (() => {
      const raw = pick(payload, "last_seen_at", "lastSeenAt");
      return raw === null || raw === undefined ? null : String(raw);
    })(),
    reachability: (() => {
      const raw = pick(payload, "reachability");
      return raw === "online" || raw === "offline" || raw === "never_reported"
        ? raw
        : undefined;
    })(),
    // 业务身份绑定（后端列表视图已带出；旧后端不带 → null，页面不冒充已绑定）。
    customerId: optionalString(pick(payload, "customer_id", "customerId")),
    bindingStatus: emptyStringToNull(
      optionalString(pick(payload, "binding_status", "bindingStatus")),
    ),
    bindingRevision: optionalNumber(
      pick(payload, "binding_revision", "bindingRevision"),
    ),
    wpInsId: optionalNumber(pick(payload, "wp_ins_id", "wpInsId")),
    wpInsIdReleasedAt: optionalString(
      pick(payload, "wp_ins_id_released_at", "wpInsIdReleasedAt"),
    ),
    wpInsIdReleasedBy: optionalString(
      pick(payload, "wp_ins_id_released_by", "wpInsIdReleasedBy"),
    ),
    bindingAppliedRevision: optionalNumber(
      pick(payload, "applied_revision", "appliedRevision"),
    ),
    bindingAppliedAt: optionalString(pick(payload, "applied_at", "appliedAt")),
    bindingLastError: emptyStringToNull(
      optionalString(pick(payload, "binding_last_error", "bindingLastError")),
    ),
    reportedTenantId: emptyStringToNull(
      optionalString(pick(payload, "reported_tenant_id", "reportedTenantId")),
    ),
  };
}

function normalizeGatewayCustomerBinding(payload: any): GatewayCustomerBinding {
  // 返回体是 { binding: {...} }；直接给顶层对象时也接受（去外层包装后的形状）。
  const binding = payload?.binding ?? payload;
  return {
    gatewayId: requiredString(
      pick(binding, "gateway_id", "gatewayId"),
      "binding.gatewayId",
    ),
    customerId: requiredString(
      pick(binding, "customer_id", "customerId"),
      "binding.customerId",
    ),
    status: requiredString(pick(binding, "status"), "binding.status"),
    boundAt: requiredString(
      pick(binding, "bound_at", "boundAt"),
      "binding.boundAt",
    ),
    revision: optionalNumber(pick(binding, "revision")) ?? 0,
    wpInsId: optionalNumber(pick(binding, "wp_ins_id", "wpInsId")),
    wpInsIdReleasedAt: optionalString(
      pick(binding, "wp_ins_id_released_at", "wpInsIdReleasedAt"),
    ),
    wpInsIdReleasedBy: optionalString(
      pick(binding, "wp_ins_id_released_by", "wpInsIdReleasedBy"),
    ),
    appliedRevision: optionalNumber(
      pick(binding, "applied_revision", "appliedRevision"),
    ),
    appliedAt: optionalString(pick(binding, "applied_at", "appliedAt")),
    lastError: optionalString(pick(binding, "last_error", "lastError")),
  };
}

function normalizeGatewayBindingAuditEvent(
  payload: any,
): GatewayBindingAuditEvent {
  return {
    gatewayId: requiredString(
      pick(payload, "gateway_id", "gatewayId"),
      "bindingAudit.gatewayId",
    ),
    customerId: requiredString(
      pick(payload, "customer_id", "customerId"),
      "bindingAudit.customerId",
    ),
    previousCustomerId: optionalString(
      pick(payload, "previous_customer_id", "previousCustomerId"),
    ),
    revision: optionalNumber(pick(payload, "revision")) ?? 0,
    requestedBy:
      optionalString(pick(payload, "requested_by", "requestedBy")) ?? "",
    at: requiredString(pick(payload, "at"), "bindingAudit.at"),
  };
}

function normalizeGatewayInitialConfig(payload: any): GatewayInitialConfig {
  // 返回体是 { config: {...} }；直接给顶层对象时也接受（去外层包装后的形状）。
  const config = payload?.config ?? payload;
  return {
    gatewayId: requiredString(
      pick(config, "gateway_id", "gatewayId"),
      "config.gatewayId",
    ),
    controlCenterEndpoint: requiredString(
      pick(config, "control_center_endpoint", "controlCenterEndpoint"),
      "config.controlCenterEndpoint",
    ),
    protocolVersion: requiredString(
      pick(config, "protocol_version", "protocolVersion"),
      "config.protocolVersion",
    ),
    serverTlsRequired:
      pick(config, "server_tls_required", "serverTlsRequired") === true,
    enrollmentTokenId: requiredString(
      pick(config, "enrollment_token_id", "enrollmentTokenId"),
      "config.enrollmentTokenId",
    ),
    tenantId: optionalString(pick(config, "tenant_id", "tenantId")),
    bindingRevision: optionalNumber(
      pick(config, "binding_revision", "bindingRevision"),
    ),
  };
}

function normalizeReleaseArtifact(payload: any): ReleaseArtifact {
  return {
    platform: nullableString(payload, "platform"),
    sha256: optionalString(pick(payload, "sha256")) ?? "",
    source: requiredString(pick(payload, "source"), "artifact.source"),
  };
}

export function normalizePackage(payload: any): ReleasePackage {
  const rawArtifacts = pick(payload, "artifacts");
  return {
    component: optionalString(pick(payload, "component")) ?? "",
    version: requiredString(payload.version, "release.version"),
    artifacts: Array.isArray(rawArtifacts)
      ? rawArtifacts.map(normalizeReleaseArtifact)
      : [],
    status: requiredString(payload.status, "release.status"),
    publishedAt: requiredString(
      pick(payload, "published_at", "publishedAt"),
      "release.publishedAt",
    ),
    compat: normalizeCompatManifest(pick(payload, "compat")),
    compatibility: normalizeCompatReport(
      pick(payload, "compatibility", "compatibility_report"),
    ),
  };
}

/** `component → range` 这种平表；缺 / 不是对象 → 空表（不让缺字段把整行读失败）。 */
function normalizeStringMap(payload: unknown): Record<string, string> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {};
  }
  const map: Record<string, string> = {};
  for (const [key, value] of Object.entries(
    payload as Record<string, unknown>,
  )) {
    if (value === null || value === undefined) continue;
    map[key] = String(value);
  }
  return map;
}

const COMPAT_STATUSES: readonly CompatStatus[] = [
  "ok",
  "warn",
  "error",
  "unknown",
];

/** 包内 `compat.json` → 视图类型；没有 / 不是对象 → null。 */
export function normalizeCompatManifest(
  payload: unknown,
): CompatManifest | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  const bridge = record.bridge;
  return {
    component: optionalString(record.component) ?? "",
    version: optionalString(record.version) ?? "",
    requires: normalizeStringMap(record.requires),
    supports: normalizeStringMap(record.supports),
    coexistsWith: normalizeStringMap(
      record.coexists_with ?? record.coexistsWith,
    ),
    compatMode: record.compat_mode === true || record.compatMode === true,
    bridge: Array.isArray(bridge) ? bridge.map((item) => String(item)) : [],
    reversible: record.reversible === true,
  };
}

/** 兼容性报告 → 视图类型；缺 `status` 视为「未检查」→ null（不臆造 ok）。 */
export function normalizeCompatReport(payload: unknown): CompatReport | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  const status = optionalString(record.status) as CompatStatus | null;
  if (!status || !COMPAT_STATUSES.includes(status)) return null;
  const rawChecks = record.checks;
  return {
    status,
    checkedAt: optionalString(record.checked_at ?? record.checkedAt) ?? "",
    current: normalizeStringMap(record.current),
    checks: Array.isArray(rawChecks)
      ? rawChecks
          .filter((item) => item && typeof item === "object")
          .map((item) => {
            const check = item as Record<string, unknown>;
            return {
              package: optionalString(check.package) ?? "",
              version: optionalString(check.version) ?? "",
              peer: optionalString(check.peer) ?? "",
              required: optionalString(check.required) ?? "",
              actual: optionalString(check.actual) ?? "",
              ok: check.ok === true,
              severity: (optionalString(check.severity) ??
                "warn") as CompatSeverity,
              message: optionalString(check.message) ?? "",
            };
          })
      : [],
  };
}

function normalizeRolloutPhase(payload: any): RolloutPhase {
  const raw = pick(payload, "target_ids", "targetIds");
  return {
    phaseIndex: requiredNumber(
      pick(payload, "phase_index", "phaseIndex"),
      "phase.phaseIndex",
    ),
    targetIds: Array.isArray(raw) ? (raw as string[]) : [],
    advanceRule: requiredString(
      pick(payload, "advance_rule", "advanceRule"),
      "phase.advanceRule",
    ),
    status: requiredString(payload.status, "phase.status"),
  };
}

/** 空串也归成 null（语义上的「没有」；避免「客户 acme · 未绑定」这类自相矛盾的行）。 */
function emptyStringToNull(value: string | null): string | null {
  return value === null || value === "" ? null : value;
}

/** 可空字符串：缺失 / `null` → null；否则原样。 */
function optionalString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function optionalNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

/** 字符串列表（`ip_addresses`）：非数组 / 非字符串项一律丢掉，不把 `null` 渲染成 `[""]`。 */
function stringList(payload: any, ...keys: string[]): string[] {
  const raw = pick(payload, ...keys);
  return Array.isArray(raw)
    ? raw.filter((item: unknown): item is string => typeof item === "string")
    : [];
}

/**
 * 可空字符串列表：缺失 / `null` → `null`（生产者未上报），
 * 空数组 → `[]`（确实一个都没有）。两者不能混。
 */
function nullableStringList(payload: any, ...keys: string[]): string[] | null {
  const raw = pick(payload, ...keys);
  if (!Array.isArray(raw)) return null;
  return raw.filter((item: unknown): item is string => typeof item === "string");
}

function normalizeRolloutPlan(payload: any): RolloutPlan {
  const rawPhases = pick(payload, "phases");
  return {
    planId: requiredString(pick(payload, "plan_id", "planId"), "plan.planId"),
    action: requiredString(payload.action, "plan.action"),
    spec: requiredString(payload.spec, "plan.spec"),
    deadlineAt: optionalString(pick(payload, "deadline_at", "deadlineAt")),
    timeoutSeconds: requiredNumber(
      pick(payload, "timeout_seconds", "timeoutSeconds"),
      "plan.timeoutSeconds",
    ),
    phases: Array.isArray(rawPhases)
      ? rawPhases.map(normalizeRolloutPhase)
      : [],
    batchSize: requiredNumber(
      pick(payload, "batch_size", "batchSize"),
      "plan.batchSize",
    ),
    currentPhase: requiredNumber(
      pick(payload, "current_phase", "currentPhase"),
      "plan.currentPhase",
    ),
    status: requiredString(payload.status, "plan.status"),
    createdBy: requiredString(
      pick(payload, "created_by", "createdBy"),
      "plan.createdBy",
    ),
    createdAt: requiredString(
      pick(payload, "created_at", "createdAt"),
      "plan.createdAt",
    ),
    approvedBy: optionalString(pick(payload, "approved_by", "approvedBy")),
    approvedAt: optionalString(pick(payload, "approved_at", "approvedAt")),
    archivedAt: optionalString(pick(payload, "archived_at", "archivedAt")),
  };
}

function normalizeRolloutEntry(payload: any): RolloutPlanEntry {
  return {
    targetId: requiredString(
      pick(payload, "target_id", "targetId"),
      "entry.targetId",
    ),
    workId: optionalString(pick(payload, "work_id", "workId")),
    status: requiredString(payload.status, "entry.status"),
    detail: optionalString(payload.detail) ?? "",
    taskId: optionalString(pick(payload, "task_id", "taskId")),
    logDir: optionalString(pick(payload, "log_dir", "logDir")),
    logExcerpt: optionalString(pick(payload, "log_excerpt", "logExcerpt")),
    updatedAt: requiredString(
      pick(payload, "updated_at", "updatedAt"),
      "entry.updatedAt",
    ),
  };
}

function normalizeRolloutPlanDetail(payload: any): RolloutPlanDetail {
  const rawEntries = pick(payload, "entries");
  return {
    plan: normalizeRolloutPlan(payload?.plan ?? payload),
    entries: Array.isArray(rawEntries)
      ? rawEntries.map(normalizeRolloutEntry)
      : [],
  };
}

// ── example 数据 ──

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/** 富化字段的空值（示例数据用：老后端不带这些）。 */
const NO_GATEWAY_EXTRAS = {
  gopsVersion: null,
  gxVersion: null,
  gwlinkdVersion: null,
  deploymentMode: null,
  publicBaseUrl: null,
  uptimeSeconds: null,
  agentCount: null,
  onlineAgents: null,
  offlineAgents: null,
  lastSeenLagSeconds: null,
  storeBytes: null,
  ingestAcceptedTotal: null,
  ingestRejectedTotal: null,
  lastIngestAt: null,
  memoryTotalBytes: null,
  load1m: null,
  load5m: null,
  load15m: null,
  diskUsagePercent: null,
  diskTotalBytes: null,
  diskAvailableBytes: null,
};

function exampleGatewayStatusView(): GatewayStatusView[] {
  return [
    {
      gatewayId: "gw-001",
      instanceId: "inst-7f2a",
      version: "v2.4.1",
      status: "online",
      health: "healthy",
      memoryBytes: 2 * 1024 ** 3,
      cpuPercent: 35,
      lastSeenAt: isoMinutesAgo(1),
      ...NO_GATEWAY_EXTRAS,
    },
    {
      gatewayId: "gw-002",
      instanceId: "inst-9c31",
      version: "v2.4.1",
      status: "online",
      health: "degraded",
      memoryBytes: 1536 * 1024 ** 2,
      cpuPercent: 68,
      lastSeenAt: isoMinutesAgo(4),
      ...NO_GATEWAY_EXTRAS,
    },
    {
      gatewayId: "gw-003",
      instanceId: "inst-1d8b",
      version: "v2.3.0",
      status: "offline",
      health: "unhealthy",
      memoryBytes: 768 * 1024 ** 2,
      cpuPercent: 12,
      lastSeenAt: isoMinutesAgo(138),
      ...NO_GATEWAY_EXTRAS,
    },
    {
      gatewayId: "gw-004",
      instanceId: "inst-4e77",
      version: "v2.4.0",
      status: "online",
      health: "healthy",
      memoryBytes: 2 * 1024 ** 3,
      cpuPercent: 41,
      lastSeenAt: isoMinutesAgo(2),
      ...NO_GATEWAY_EXTRAS,
    },
    {
      gatewayId: "gw-005",
      instanceId: "inst-aa21",
      version: "v2.2.2",
      status: "offline",
      health: "unhealthy",
      memoryBytes: 512 * 1024 ** 2,
      cpuPercent: 5,
      lastSeenAt: isoMinutesAgo(420),
      ...NO_GATEWAY_EXTRAS,
    },
    {
      gatewayId: "gw-006",
      instanceId: "inst-38c4",
      version: "v2.4.1",
      status: "online",
      health: "healthy",
      memoryBytes: 2 * 1024 ** 3,
      cpuPercent: 28,
      lastSeenAt: isoMinutesAgo(0),
      ...NO_GATEWAY_EXTRAS,
    },
  ];
}

function exampleGatewayListView(): GatewayListView {
  return {
    gatewayCount: 6,
    onlineCount: 4,
    degradedCount: 1,
    offlineCount: 2,
    updatedAt: new Date().toISOString(),
  };
}

// 每个网关稳定的示例在线率（0.5~0.99，由 gateway_id 派生）。
function exampleGatewayUptime(
  gatewayId: string,
  window: string,
): GatewayUptime {
  let hash = 0;
  for (const ch of gatewayId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const uptime = 0.5 + (hash % 50) / 100;
  return { gatewayId, window, uptime };
}

function normalizeGatewayUptime(
  payload: any,
  fallbackGatewayId: string,
  fallbackWindow: string,
): GatewayUptime {
  return {
    gatewayId:
      requiredString(
        pick(payload, "gateway_id", "gatewayId"),
        "uptime.gatewayId",
      ) || fallbackGatewayId,
    window:
      requiredString(pick(payload, "window"), "uptime.window") ||
      fallbackWindow,
    uptime: typeof payload.uptime === "number" ? payload.uptime : null,
  };
}

function exampleGatewayHistory(
  gatewayId: string,
  window: string,
): GatewayHistory {
  let hash = 0;
  for (const ch of gatewayId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const stepSeconds = window === "24h" ? 900 : window === "6h" ? 300 : 60;
  const pointCount = Math.floor(
    (window === "24h" ? 86_400 : window === "6h" ? 21_600 : 3_600) /
      stepSeconds,
  );
  const end = Math.floor(Date.now() / stepSeconds / 1000) * stepSeconds;
  const baseMemory = (1.4 + (hash % 8) / 10) * 1024 ** 3;
  const samples = Array.from({ length: pointCount + 1 }, (_, index) => {
    const phase = (index + (hash % 17)) / 6;
    const agentCount = 3 + (hash % 5);
    const offlineAgents = index === Math.floor(pointCount * 0.28) ? 1 : 0;
    return {
      at: end - (pointCount - index) * stepSeconds,
      online: index === Math.floor(pointCount * 0.28) ? 0 : 1,
      memoryBytes: baseMemory + Math.sin(phase * 0.7) * 110 * 1024 ** 2,
      cpuPercent: 34 + Math.sin(phase) * 11 + Math.cos(phase * 0.35) * 5,
      uptimeSeconds: (index + 1) * stepSeconds,
      agentCount,
      onlineAgents: agentCount - offlineAgents,
      offlineAgents,
      lastSeenLagSeconds: 1 + Math.round(Math.abs(Math.sin(phase * 0.5)) * 4),
      storeBytes: 900 * 1024 ** 2 + Math.sin(phase * 0.4) * 120 * 1024 ** 2,
      load1m: 1.2 + Math.sin(phase * 0.6) * 0.8,
      diskUsagePercent: 58 + Math.sin(phase * 0.2) * 6,
    };
  });
  return { gatewayId, window, stepSeconds, samples };
}

function normalizeGatewayHistory(
  payload: unknown,
  fallbackGatewayId: string,
  fallbackWindow: string,
): GatewayHistory {
  const record =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};
  const rawSamples = pick(record, "samples");
  const samples = Array.isArray(rawSamples)
    ? rawSamples.map((sample, index): GatewayHistorySample => {
        const item =
          typeof sample === "object" && sample !== null
            ? (sample as Record<string, unknown>)
            : {};
        return {
          at: requiredNumber(pick(item, "at"), `history.samples[${index}].at`),
          online: nullableNumber(item, "online"),
          memoryBytes: nullableNumber(item, "memory_bytes", "memoryBytes"),
          cpuPercent: nullableNumber(item, "cpu_percent", "cpuPercent"),
          uptimeSeconds: nullableNumber(
            item,
            "uptime_seconds",
            "uptimeSeconds",
          ),
          agentCount: nullableNumber(item, "agent_count", "agentCount"),
          onlineAgents: nullableNumber(item, "online_agents", "onlineAgents"),
          offlineAgents: nullableNumber(
            item,
            "offline_agents",
            "offlineAgents",
          ),
          lastSeenLagSeconds: nullableNumber(
            item,
            "last_seen_lag_seconds",
            "lastSeenLagSeconds",
          ),
          storeBytes: nullableNumber(item, "store_bytes", "storeBytes"),
          load1m: nullableNumber(item, "load_1m", "load1m"),
          diskUsagePercent: nullableNumber(
            item,
            "disk_usage_percent",
            "diskUsagePercent",
          ),
        };
      })
    : [];
  return {
    gatewayId:
      requiredString(
        pick(record, "gateway_id", "gatewayId"),
        "history.gatewayId",
      ) || fallbackGatewayId,
    window:
      requiredString(pick(record, "window"), "history.window") ||
      fallbackWindow,
    stepSeconds: requiredNumber(
      pick(record, "step_seconds", "stepSeconds"),
      "history.stepSeconds",
    ),
    samples,
  };
}

function exampleAgentHistory(
  gatewayId: string,
  agentId: string,
  window: string,
): AgentHistory {
  let hash = 0;
  for (const ch of agentId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const stepSeconds = window === "24h" ? 900 : window === "6h" ? 300 : 60;
  const pointCount = Math.floor(
    (window === "24h" ? 86_400 : window === "6h" ? 21_600 : 3_600) /
      stepSeconds,
  );
  const end = Math.floor(Date.now() / stepSeconds / 1000) * stepSeconds;
  const samples = Array.from({ length: pointCount + 1 }, (_, index) => {
    const phase = (index + (hash % 19)) / 5;
    return {
      at: end - (pointCount - index) * stepSeconds,
      online: index === Math.floor(pointCount * 0.42) && hash % 3 === 0 ? 0 : 1,
      memoryBytes:
        (0.3 + (hash % 5) / 10) * 1024 ** 3 +
        Math.sin(phase * 0.65) * 32 * 1024 ** 2,
      cpuPercent: 24 + Math.sin(phase) * 15 + Math.cos(phase * 0.32) * 6,
      adminLatencyMs: 8 + Math.round(Math.abs(Math.sin(phase * 0.8)) * 9),
    };
  });
  return { agentId, gatewayId, window, stepSeconds, samples };
}

function normalizeAgentHistory(
  payload: unknown,
  fallbackGatewayId: string,
  fallbackAgentId: string,
  fallbackWindow: string,
): AgentHistory {
  const record =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};
  const rawSamples = pick(record, "samples");
  const samples = Array.isArray(rawSamples)
    ? rawSamples.map((sample, index): AgentHistorySample => {
        const item =
          typeof sample === "object" && sample !== null
            ? (sample as Record<string, unknown>)
            : {};
        return {
          at: requiredNumber(pick(item, "at"), `history.samples[${index}].at`),
          online: nullableNumber(item, "online"),
          memoryBytes: nullableNumber(item, "memory_bytes", "memoryBytes"),
          cpuPercent: nullableNumber(item, "cpu_percent", "cpuPercent"),
          adminLatencyMs: nullableNumber(
            item,
            "admin_latency_ms",
            "adminLatencyMs",
          ),
        };
      })
    : [];
  return {
    gatewayId:
      requiredString(
        pick(record, "gateway_id", "gatewayId"),
        "history.gatewayId",
      ) || fallbackGatewayId,
    agentId:
      requiredString(pick(record, "agent_id", "agentId"), "history.agentId") ||
      fallbackAgentId,
    window:
      requiredString(pick(record, "window"), "history.window") ||
      fallbackWindow,
    stepSeconds: requiredNumber(
      pick(record, "step_seconds", "stepSeconds"),
      "history.stepSeconds",
    ),
    samples,
  };
}

function normalizeLifecycleEvent(payload: any): LifecycleEvent {
  return {
    gatewayId: requiredString(
      pick(payload, "gateway_id", "gatewayId"),
      "lifecycle.gatewayId",
    ),
    fromState:
      (payload.from_state as GatewayInstanceLifecycleState) ??
      (payload.fromState as GatewayInstanceLifecycleState) ??
      null,
    toState: requiredString(
      pick(payload, "to_state", "toState"),
      "lifecycle.toState",
    ) as GatewayInstanceLifecycleState,
    at: requiredString(pick(payload, "at"), "lifecycle.at"),
  };
}

function exampleGatewayLifecycle(gatewayId: string): LifecycleEvent[] {
  return [
    {
      gatewayId,
      fromState: null,
      toState: "Provisioned",
      at: isoMinutesAgo(60 * 24 * 2),
    },
    {
      gatewayId,
      fromState: "Provisioned",
      toState: "Initializing",
      at: isoMinutesAgo(30),
    },
    {
      gatewayId,
      fromState: "Initializing",
      toState: "Linked",
      at: isoMinutesAgo(5),
    },
  ];
}

function normalizeCollectionReasons(
  payload: unknown,
): AgentCollectionReason[] | null {
  if (!Array.isArray(payload)) return null;
  return payload
    .filter((item) => item && typeof item === "object")
    .map((item): AgentCollectionReason => {
      const record = item as Record<string, unknown>;
      return {
        kind: optionalString(record.kind) ?? "",
        subject: optionalString(record.subject) ?? "",
        detail: optionalString(record.detail) ?? "",
      };
    });
}

function normalizeCollectionTargets(
  payload: unknown,
): AgentCollectionTarget[] | null {
  if (!Array.isArray(payload)) return null;
  return payload
    .filter((item) => item && typeof item === "object")
    .map((item): AgentCollectionTarget => {
      const record = item as Record<string, unknown>;
      return {
        targetRef:
          optionalString(record.target_ref ?? record.targetRef) ?? "",
        resourceRef:
          optionalString(record.resource_ref ?? record.resourceRef) ?? "",
        status: optionalString(record.status) ?? "",
        lastError:
          emptyStringToNull(
            optionalString(record.last_error ?? record.lastError),
          ) ?? null,
      };
    });
}

export function normalizeAgentDataManifest(
  payload: unknown,
): AgentDataManifest | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  const rawCollection = record.collection;
  const rawInvestigations = record.investigations;
  return {
    collectedAt:
      optionalString(record.collected_at ?? record.collectedAt) ?? "",
    investigationGranted: nullableStringList(
      record,
      "investigation_granted",
      "investigationGranted",
    ),
    investigationCapabilities: nullableStringList(
      record,
      "investigation_capabilities",
      "investigationCapabilities",
    ),
    collection: Array.isArray(rawCollection)
      ? rawCollection
          .filter((item) => item && typeof item === "object")
          .map((item): AgentCollectionEntry => {
            const entry = item as Record<string, unknown>;
            const rawInputs = entry.inputs;
            return {
              family: optionalString(entry.family) ?? "",
              workId: optionalString(entry.work_id ?? entry.workId) ?? "",
              status: optionalString(entry.status) ?? "",
              planVersion:
                optionalNumber(entry.plan_version ?? entry.planVersion) ?? 0,
              acknowledgedVersion: optionalNumber(
                entry.acknowledged_version ?? entry.acknowledgedVersion,
              ),
              collectionPrerequisites: emptyStringToNull(
                optionalString(
                  entry.collection_prerequisites ??
                    entry.collectionPrerequisites,
                ),
              ),
              collectionResult: emptyStringToNull(
                optionalString(
                  entry.collection_result ?? entry.collectionResult,
                ),
              ),
              collectionReasons: normalizeCollectionReasons(
                entry.collection_reasons ?? entry.collectionReasons,
              ),
              collectionTargets: normalizeCollectionTargets(
                entry.collection_targets ?? entry.collectionTargets,
              ),
              inputs: Array.isArray(rawInputs)
                ? rawInputs
                    .filter((input) => input && typeof input === "object")
                    .map((input): AgentDataSource => {
                      const source = input as Record<string, unknown>;
                      return {
                        kind: optionalString(source.kind) ?? "",
                        target: optionalString(source.target) ?? "",
                      };
                    })
                : [],
            };
          })
      : [],
    investigations: Array.isArray(rawInvestigations)
      ? rawInvestigations
          .filter((item) => item && typeof item === "object")
          .map((item): AgentInvestigationEntry => {
            const entry = item as Record<string, unknown>;
            return {
              commandId:
                optionalString(entry.command_id ?? entry.commandId) ?? "",
              topic: optionalString(entry.topic) ?? "",
              observedAt:
                optionalString(entry.observed_at ?? entry.observedAt) ?? "",
              overall: optionalString(entry.overall) ?? "unknown",
              verdict: optionalString(entry.verdict) ?? "unknown",
              findingsOk:
                optionalNumber(entry.findings_ok ?? entry.findingsOk) ?? 0,
              findingsWarn:
                optionalNumber(entry.findings_warn ?? entry.findingsWarn) ?? 0,
              findingsFail:
                optionalNumber(entry.findings_fail ?? entry.findingsFail) ?? 0,
              findingsUnknown:
                optionalNumber(
                  entry.findings_unknown ?? entry.findingsUnknown,
                ) ?? 0,
              // 与网关报告读取同口径：老报告没带 → 当作 `true`，不能误标成“仅证据”。
              judged: entry.judged !== false,
            };
          })
      : [],
  };
}

function normalizeAgentStatusView(payload: any): AgentStatusView {
  return {
    agentId: requiredString(
      pick(payload, "agent_id", "agentId"),
      "agent.agentId",
    ),
    instanceId: requiredString(
      pick(payload, "instance_id", "instanceId"),
      "agent.instanceId",
    ),
    version: requiredString(payload.version, "agent.version"),
    status: requiredString(payload.status, "agent.status") as GatewayStatus,
    health: requiredString(payload.health, "agent.health") as GatewayHealth,
    memoryBytes: nullableNumber(payload, "memory_bytes", "memoryBytes"),
    cpuPercent: nullableNumber(payload, "cpu_percent", "cpuPercent"),
    adminLatencyMs: nullableNumber(
      payload,
      "admin_latency_ms",
      "adminLatencyMs",
    ),
    lastSeenAt: requiredString(
      pick(payload, "last_seen_at", "lastSeenAt"),
      "agent.lastSeenAt",
    ),
    nodeId: optionalString(pick(payload, "node_id", "nodeId")),
    hostname: optionalString(payload.hostname),
    ipAddresses: stringList(payload, "ip_addresses", "ipAddresses"),
    dataManifest: normalizeAgentDataManifest(
      pick(payload, "data_manifest", "dataManifest"),
    ),
  };
}

function normalizeAgentFleetView(payload: any): AgentFleetView {
  return {
    ...normalizeAgentStatusView(payload),
    gatewayId: requiredString(
      pick(payload, "gateway_id", "gatewayId"),
      "agent.gatewayId",
    ),
  };
}

function exampleAgentStatus(gatewayId: string): AgentStatusView[] {
  return [
    {
      agentId: `${gatewayId}-agent-1`,
      instanceId: `inst-${gatewayId}-a1`,
      version: "v0.3.2",
      status: "online",
      health: "healthy",
      memoryBytes: 512 * 1024 * 1024,
      cpuPercent: 20,
      adminLatencyMs: 8,
      lastSeenAt: isoMinutesAgo(0),
      nodeId: `${gatewayId}-node-1`,
      hostname: `${gatewayId}-host-1`,
      ipAddresses: ["en0 192.168.1.5/24"],
      // 示例数据只用来撑空态：给它一小份清单，让「采集授权 / 调查数据」两块能被看到。
      dataManifest: {
        collectedAt: isoMinutesAgo(1),
        investigationGranted: [
          "disk",
          "load",
          "accounts",
          "persistence",
          "exposure",
          "logins",
          "telemetry-health",
        ],
        investigationCapabilities: [
          "disk",
          "load",
          "accounts",
          "persistence",
          "exposure",
          "logins",
          "telemetry-health",
        ],
        collection: [
          {
            family: "HostMetrics",
            workId: `${gatewayId}-work-host-metrics`,
            status: "active",
            planVersion: 1,
            acknowledgedVersion: 1,
            collectionPrerequisites: "ready",
            collectionResult: "success",
            collectionReasons: null,
            collectionTargets: [{ targetRef: "host-metrics", resourceRef: "host", status: "succeeded", lastError: null }],
            inputs: [{ kind: "MetricInterval", target: "15s" }],
          },
          {
            family: "DatabaseService",
            workId: `${gatewayId}-work-db-service`,
            status: "active",
            planVersion: 2,
            acknowledgedVersion: 1,
            collectionPrerequisites: "ready",
            collectionResult: "partial",
            collectionReasons: [
              {
                kind: "permission",
                subject: "/var/log/postgresql.log",
                detail: "permission denied",
              },
            ],
            collectionTargets: null,
            inputs: [{ kind: "FileGlob", target: "/var/log/postgresql.log" }],
          },
        ],
        investigations: [
          {
            commandId: "cmd-example-disk",
            topic: "disk",
            observedAt: isoMinutesAgo(30),
            overall: "warn",
            verdict: "Warn",
            findingsOk: 4,
            findingsWarn: 1,
            findingsFail: 0,
            findingsUnknown: 0,
            judged: true,
          },
        ],
      },
    },
    {
      agentId: `${gatewayId}-agent-2`,
      instanceId: `inst-${gatewayId}-a2`,
      version: "v0.3.0",
      status: "online",
      health: "degraded",
      memoryBytes: 384 * 1024 * 1024,
      cpuPercent: 45,
      adminLatencyMs: 15,
      lastSeenAt: isoMinutesAgo(1),
      nodeId: `${gatewayId}-node-2`,
      hostname: `${gatewayId}-host-2`,
      ipAddresses: ["eth0 10.0.3.7/24"],
      // 旧 agentd / 老网关：没报清单 —— 页面要能说“还没上报”，不是“什么数据都没有”。
      dataManifest: null,
    },
  ];
}

function exampleFleetAgents(): AgentFleetView[] {
  return [
    ...exampleAgentStatus("gw-001").map((agent) => ({
      ...agent,
      gatewayId: "gw-001",
    })),
    ...exampleAgentStatus("gw-002")
      .slice(0, 1)
      .map((agent) => ({ ...agent, gatewayId: "gw-002" })),
  ];
}

function exampleGatewayInstance(
  command: CreateGatewayInstanceCommand,
): AdminCreateGatewayInstanceReturned {
  const gatewayId = command.gatewayName.trim();
  return {
    instance: {
      gatewayId,
      instanceId: `inst-${Math.random().toString(36).slice(2, 6)}`,
      lifecycleState: "Provisioned",
      createdAt: new Date().toISOString(),
      initializedAt: null,
      archivedAt: null,
    },
  };
}

function exampleInitialConfig(
  command: GetGatewayInitialConfigCommand,
): GatewayInitialConfig {
  return {
    gatewayId: command.gatewayId,
    controlCenterEndpoint: "https://center.example.com",
    protocolVersion: "1.0",
    serverTlsRequired: true,
    enrollmentTokenId: "ent-example",
    tenantId: null,
    bindingRevision: null,
  };
}

// ── 接口调用 ──

/**
 * 网关状态视图（态势页的数据源）。
 *
 * `includeArchived` = **带上已归档**的网关：默认不带 —— 归档就是把死掉的网关从日常视图里收起来；
 * 想看/恢复它们时才显式带上（实例页的「显示已归档」开关用这个）。
 */
export async function fetchGatewayStatusView(
  includeArchived = false,
): Promise<ExampleResult<GatewayStatusView[]>> {
  const path = includeArchived
    ? "/api/v1/admin/gateways/status?include_archived=true"
    : "/api/v1/admin/gateways/status";
  return fetchOrFallback(path, exampleGatewayStatusView).then(
    async (result) => {
      if (result.source !== "real") return result;
      const raw = result.data as any;
      const items = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.statuses)
          ? raw.statuses
          : Array.isArray(raw?.gateways)
            ? raw.gateways
            : raw?.status
              ? [raw.status]
              : [];
      return { ...result, data: items.map(normalizeGatewayStatusView) };
    },
  );
}

export async function fetchGatewayList(): Promise<
  ExampleResult<GatewayListView>
> {
  return fetchOrFallback("/api/v1/admin/gateways", exampleGatewayListView).then(
    async (result) => {
      if (result.source !== "real") return result;
      const raw = result.data as any;
      return {
        ...result,
        data: normalizeGatewayListView(raw?.list ?? raw),
      };
    },
  );
}

/** 实例总览；`includeArchived = true` 时把**已归档**的实例也带回来（默认隐藏）。 */
export async function fetchGatewayInstances(
  includeArchived = false,
): Promise<ExampleResult<GatewayInstance[]>> {
  const path = includeArchived
    ? "/api/v1/admin/gateways/instances?include_archived=true"
    : "/api/v1/admin/gateways/instances";
  return fetchOrFallback(path, exampleGatewayInstances).then(async (result) => {
    if (result.source !== "real") return result;
    const raw = result.data as any;
    const items = Array.isArray(raw) ? raw : [];
    return { ...result, data: items.map(normalizeGatewayInstance) };
  });
}

/**
 * 归档 / 取消归档一台网关（`AdminSetGatewayArchived`）。
 *
 * 归档是**标记**：默认视图不再显示它，状态/历史/生命周期全留，`archived: false` 随时恢复。
 * 中心**只受理离线网关**（在线的不该被藏起来）→ 在线时回 409。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `createUpgradePlan` 同取舍）。
 */
export async function setGatewayArchived(
  gatewayId: string,
  archived: boolean,
): Promise<GatewayInstance> {
  const raw = await requestJson<any>(
    `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/archive`,
    { method: "POST", body: JSON.stringify({ archived }) },
  );
  return normalizeGatewayInstance(raw);
}

/**
 * 隔离 / 解除隔离一台网关（`AdminSetGatewayQuarantine`）。
 *
 * 隔离是**下发闸门**，与归档正交：隔离后中心不再向它发起任何下发（发布计划 / 命令 / 策略），
 * 但状态上报与只读查询照常 —— 它仍然出现在列表与态势里，只是带一个「已隔离」。
 * **对在线网关同样合法**，且**不会**因为网关重连而自动解除。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `setGatewayArchived` 同取舍）。
 */
export async function setGatewayQuarantined(
  gatewayId: string,
  quarantined: boolean,
  reason?: string,
): Promise<GatewayInstance> {
  const raw = await requestJson<any>(
    `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/quarantine`,
    {
      method: "POST",
      body: JSON.stringify(
        quarantined
          ? { quarantined: true, reason: reason?.trim() || null }
          : { quarantined: false },
      ),
    },
  );
  return normalizeGatewayInstance(raw);
}

function exampleGatewayInstances(): GatewayInstance[] {
  const now = new Date().toISOString();
  return [
    {
      gatewayId: "gw-001",
      instanceId: "inst-7f2a",
      lifecycleState: "Linked",
      createdAt: now,
      initializedAt: now,
      initUrl:
        "https://127.0.0.1:3100/api/v1/gateway/link-upstream?gateway_id=gw-001",
      archivedAt: null,
    },
    {
      gatewayId: "gw-002",
      instanceId: "inst-9c31",
      lifecycleState: "Initializing",
      createdAt: now,
      initializedAt: null,
      initUrl:
        "https://127.0.0.1:3100/api/v1/gateway/link-upstream?gateway_id=gw-002",
      archivedAt: null,
    },
    {
      gatewayId: "gw-003",
      instanceId: "inst-1d8b",
      lifecycleState: "Provisioned",
      createdAt: now,
      initializedAt: null,
      initUrl:
        "https://127.0.0.1:3100/api/v1/gateway/link-upstream?gateway_id=gw-003",
      archivedAt: null,
    },
    {
      gatewayId: "gw-004",
      instanceId: "inst-4e77",
      lifecycleState: "Provisioned",
      createdAt: now,
      initializedAt: null,
      initUrl:
        "https://127.0.0.1:3100/api/v1/gateway/link-upstream?gateway_id=gw-004",
      archivedAt: null,
    },
  ];
}

export async function fetchGatewayUptime(
  gatewayId: string,
  window = "1h",
): Promise<ExampleResult<GatewayUptime>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(
    gatewayId,
  )}/status/uptime?window=${encodeURIComponent(window)}`;
  return fetchOrFallback(path, () =>
    exampleGatewayUptime(gatewayId, window),
  ).then(async (result) => {
    if (result.source !== "real") return result;
    return {
      ...result,
      data: normalizeGatewayUptime(result.data as any, gatewayId, window),
    };
  });
}

/** 获取网关历史趋势；请求失败时返回稳定的示例序列供独立前端演示。 */
export async function fetchGatewayHistory(
  gatewayId: string,
  window = "1h",
): Promise<ExampleResult<GatewayHistory>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(
    gatewayId,
  )}/status/history?window=${encodeURIComponent(window)}`;
  return fetchOrFallback(path, () =>
    exampleGatewayHistory(gatewayId, window),
  ).then(async (result) => {
    if (result.source !== "real") return result;
    return {
      ...result,
      data: normalizeGatewayHistory(result.data, gatewayId, window),
    };
  });
}

/** 获取单个 Agent 的历史趋势；没有真实数据时回退为稳定示例序列。 */
export async function fetchAgentHistory(
  gatewayId: string,
  agentId: string,
  window = "1h",
): Promise<ExampleResult<AgentHistory>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(
    gatewayId,
  )}/agents/${encodeURIComponent(agentId)}/history?window=${encodeURIComponent(
    window,
  )}`;
  return fetchOrFallback(path, () =>
    exampleAgentHistory(gatewayId, agentId, window),
  ).then(async (result) => {
    if (result.source !== "real") return result;
    return {
      ...result,
      data: normalizeAgentHistory(result.data, gatewayId, agentId, window),
    };
  });
}

export async function fetchGatewayAgents(
  gatewayId: string,
): Promise<ExampleResult<AgentStatusView[]>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/agents`;
  return fetchOrFallback(path, () => exampleAgentStatus(gatewayId)).then(
    async (result) => {
      if (result.source !== "real") return result;
      const raw = result.data as any;
      const items = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.agents)
          ? raw.agents
          : [];
      return { ...result, data: items.map(normalizeAgentStatusView) };
    },
  );
}

export async function fetchAllAgents(): Promise<ExampleResult<AgentFleetView[]>> {
  const path = "/api/v1/admin/agents";
  return fetchOrFallback(path, exampleFleetAgents).then(async (result) => {
    if (result.source !== "real") return result;
    const raw = result.data as any;
    const items = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.agents)
        ? raw.agents
        : [];
    return { ...result, data: items.map(normalizeAgentFleetView) };
  });
}

export async function fetchGatewayLifecycle(
  gatewayId: string,
): Promise<ExampleResult<LifecycleEvent[]>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/lifecycle`;
  return fetchOrFallback(path, () => exampleGatewayLifecycle(gatewayId)).then(
    async (result) => {
      if (result.source !== "real") return result;
      const raw = result.data as any;
      const items = Array.isArray(raw) ? raw : [];
      return { ...result, data: items.map(normalizeLifecycleEvent) };
    },
  );
}

/** 一次 `bind-tenant` 命令的可见记录（下发记录）。`null` = 从未下发。 */
export interface GatewayBindCommand {
  commandId: string;
  /** 队列状态：pending / leased / done / failed / expired。 */
  state: string;
  responseStatus: number | null;
  /** 网关回执：数据面是否真的生效（缺省 = 没回执 / 老网关没这个字段）。 */
  wparseApplied: boolean | null;
  /** 网关回执的 apply：`not_configured` / `unchanged`…。 */
  apply: string | null;
  /** 未生效的原因。 */
  reason: string | null;
  error: string | null;
  requestedAt: string;
  updatedAt: string;
}

function normalizeGatewayBindCommand(raw: any): GatewayBindCommand {
  return {
    commandId: requiredString(raw?.command_id, "command_id"),
    state: requiredString(raw?.state, "state"),
    responseStatus:
      typeof raw?.response_status === "number" ? raw.response_status : null,
    wparseApplied:
      typeof raw?.wparse_applied === "boolean" ? raw.wparse_applied : null,
    apply: typeof raw?.apply === "string" ? raw.apply : null,
    reason: typeof raw?.reason === "string" ? raw.reason : null,
    error: typeof raw?.error === "string" ? raw.error : null,
    requestedAt: requiredString(raw?.requested_at, "requested_at"),
    updatedAt: requiredString(raw?.updated_at, "updated_at"),
  };
}

/**
 * 最近一次绑定命令（下发记录）。
 *
 * 绑定是**远程命令**：POST /bind 的同步返回只有绑定事实，命令到底有没有被取走、
 * 回执是什么、数据面是否真生效，只能从这里看。旧中心没有这个路由 → 回落成“没有记录”，
 * 页面要能分清“没下发过”与“中心版本较旧”。
 */
export async function fetchGatewayBindCommand(
  gatewayId: string,
): Promise<ExampleResult<GatewayBindCommand | null>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/bind-command`;
  return fetchOrFallback(path, () => null).then(async (result) => {
    if (result.source !== "real") return result;
    const raw = (result.data as any)?.command;
    return {
      ...result,
      data: raw ? normalizeGatewayBindCommand(raw) : null,
    };
  });
}

/** 换绑审计（升序）：谁在什么时候把该网关绑到哪个客户。 */
export async function fetchGatewayBindingHistory(
  gatewayId: string,
): Promise<ExampleResult<GatewayBindingAuditEvent[]>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/bindings`;
  return fetchOrFallback(path, () => []).then(async (result) => {
    if (result.source !== "real") return result;
    const raw = result.data as any;
    const items = Array.isArray(raw) ? raw : [];
    return { ...result, data: items.map(normalizeGatewayBindingAuditEvent) };
  });
}

export async function fetchGatewayStatus(
  gatewayId: string,
): Promise<ExampleResult<GatewayStatusView | null>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/status`;
  return fetchOrFallback(path, () => null).then(async (result) => {
    if (result.source !== "real") return result;
    const raw = result.data as any;
    const item = raw?.status ?? raw;
    return { ...result, data: item ? normalizeGatewayStatusView(item) : null };
  });
}

export async function createGatewayInstance(
  command: CreateGatewayInstanceCommand,
): Promise<ExampleResult<AdminCreateGatewayInstanceReturned>> {
  return fetchOrFallback(
    "/api/v1/admin/gateways/instances",
    () => exampleGatewayInstance(command),
    {
      method: "POST",
      body: JSON.stringify({
        gateway_name: command.gatewayName,
        requested_by: command.requestedBy,
      }),
    },
  ).then(async (result) => {
    if (result.source === "real") {
      const raw = result.data as any;
      return {
        ...result,
        data: {
          instance: normalizeGatewayInstance(raw.instance ?? raw),
        },
      };
    }
    return result;
  });
}

export async function rotateGatewayLinkToken(
  command: RotateGatewayLinkTokenCommand,
): Promise<ExampleResult<AdminRotateGatewayLinkTokenReturned>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(command.gatewayId)}/link-token`;
  // **刻意不回落示例**：这里签发的是真实凭据（一次性接入券 + CA）。示例券会伪装成真接入物
  // ——曾因此让「示例实例」页生成出一条看似可用、实则 http/无 CA 的链接。真实失败就让它冒出来。
  const raw = (await requestJson<any>(path, {
    method: "POST",
    body: JSON.stringify({
      requested_by: command.requestedBy,
      // self 是后端缺省值，不额外发送字段：老中心（deny_unknown_fields）仍能正常签发。
      ...(command.mode && command.mode !== "self"
        ? { mode: command.mode }
        : {}),
    }),
  })) as any;
  return {
    source: "real",
    data: {
      gatewayId: String(raw.gateway_id ?? command.gatewayId),
      install: normalizeGatewayInstallInfo(raw.install ?? {}),
      linkExpiresAt:
        raw.link_expires_at == null ? null : String(raw.link_expires_at),
    },
  };
}

export async function bindGatewayCustomer(
  command: BindGatewayCustomerCommand,
): Promise<GatewayCustomerBinding> {
  // **写操作不回落示例数据**：绑定失败（400 非法 ID / 404 无此网关 / 500）必须报错，
  // 否则页面会把失败渲染成“绑定成功”的回执。同 `setGatewayArchived` 的口径。
  const raw = await requestJson<any>("/api/v1/admin/gateways/bind", {
    method: "POST",
    body: JSON.stringify({
      gateway_id: command.gatewayId,
      customer_id: command.customerId,
      wp_ins_id: command.wpInsId,
      requested_by: command.requestedBy,
    }),
  });
  return normalizeGatewayCustomerBinding(raw);
}

export async function releaseGatewayWpInsId(
  command: ReleaseGatewayWpInsIdCommand,
): Promise<GatewayCustomerBinding> {
  // 写操作不回落示例数据：非归档 / 无绑定 / 存储失败必须报错。
  const raw = await requestJson<any>(
    `/api/v1/admin/gateways/${encodeURIComponent(command.gatewayId)}/wp-ins-id:release`,
    {
      method: "POST",
      body: JSON.stringify({ requested_by: command.requestedBy }),
    },
  );
  return normalizeGatewayCustomerBinding(raw);
}

export async function fetchGatewayInitialConfig(
  command: GetGatewayInitialConfigCommand,
): Promise<ExampleResult<GatewayInitialConfig>> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(command.gatewayId)}/config`;
  return fetchOrFallback(path, () => exampleInitialConfig(command)).then(
    async (result) => {
      if (result.source === "real") {
        return { ...result, data: normalizeGatewayInitialConfig(result.data) };
      }
      return result;
    },
  );
}

export async function fetchReleases(
  component: string,
): Promise<ExampleResult<ReleasePackage[]>> {
  const path = `/api/v1/admin/releases/${encodeURIComponent(component)}`;
  return fetchOrFallback(path, () => exampleReleases(component)).then(
    async (result) => {
      if (result.source !== "real") return result;
      const raw = result.data as any;
      const items = Array.isArray(raw) ? raw : [];
      return { ...result, data: items.map(normalizePackage) };
    },
  );
}

function exampleReleases(component: string): ReleasePackage[] {
  return [
    {
      component,
      version: "v2.4.1",
      artifacts: [
        {
          platform: "x86_64-unknown-linux-musl",
          sha256: "0".repeat(64),
          source: `http://127.0.0.1:3100/api/v1/releases/artifact/${component}/v2.4.1/${component}-v2.4.1-x86_64-unknown-linux-musl.tar.gz`,
        },
      ],
      status: "published",
      publishedAt: new Date().toISOString(),
      // 示例也要把「兼容范围 + 检查结果」的形状展示出来（后端接入后自动换成真数据）。
      compat: {
        component,
        version: "v2.4.1",
        requires: { "wist-gateway": ">=0.9.0 <0.10.0" },
        supports: { [component]: ">=0.1.12" },
        coexistsWith: { "wist-gateway": ">=0.8.0" },
        compatMode: true,
        bridge: [],
        reversible: false,
      },
      compatibility: {
        status: "warn",
        checkedAt: new Date().toISOString(),
        current: { "wist-gateway": "0.8.6" },
        checks: [
          {
            package: component,
            version: "v2.4.1",
            peer: "wist-gateway",
            required: ">=0.9.0 <0.10.0",
            actual: "0.8.6",
            ok: false,
            severity: "warn",
            message:
              "`wist-gateway` 0.8.6 不在 `>=0.9.0 <0.10.0` 内（兼容模式下可共存）",
          },
        ],
      },
    },
  ];
}

/**
 * 一条**远程包下载任务**（发布端点只入队，worker 后台取包 / 校验 / 镜像 / 落库）。
 *
 * `state`：`queued`（排队）→ `running`（取包中）→ `succeeded` / `failed`；
 * 成功后 `package` 是发布出来的安装包（与旧同步接口回执同形），失败带 `errorCode` / `errorDetail`。
 */
export interface ReleaseDownloadJob {
  jobId: string;
  component: string;
  /** `publish` | `publish_batch`。 */
  kind: string;
  state: string;
  requestedBy: string;
  declaredVersion: string | null;
  artifacts: { artifactUrl: string; expectedSha256: string }[];
  /** 已完成的制品数（多平台任务显示 2/3；单制品 0/1）。 */
  completedArtifacts: number;
  /** 当前步骤的可读说明（如 `取包中（2/3）`）；终态后保留最后一步。 */
  message: string | null;
  package: ReleasePackage | null;
  errorCode: string | null;
  /** 失败对应的 HTTP 状态（兼容旧同步调用时折回同一状态码）。 */
  errorStatus: number | null;
  errorDetail: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/**
 * 任务是否已到**明确终态**：`succeeded` / `failed`。
 *
 * 轮询要用它而不是「是否 queued/running」：老/新中心多一个中间态（例如以后加 `retrying`）时，
 * 按「非终态继续问」才不会把还在跑的任务提前当成结束了。
 */
export function isReleaseJobTerminal(state: string): boolean {
  return state === "succeeded" || state === "failed" || state === "canceled";
}

function normalizeReleaseJob(payload: any): ReleaseDownloadJob {
  const artifacts = Array.isArray(payload.artifacts) ? payload.artifacts : [];
  return {
    jobId: requiredString(pick(payload, "job_id", "jobId"), "releaseJob.jobId"),
    component: requiredString(payload.component, "releaseJob.component"),
    kind: requiredString(payload.kind, "releaseJob.kind"),
    state: requiredString(payload.state, "releaseJob.state"),
    requestedBy:
      optionalString(pick(payload, "requested_by", "requestedBy")) ?? "",
    declaredVersion: optionalString(
      pick(payload, "declared_version", "declaredVersion"),
    ),
    artifacts: artifacts.map((artifact: any) => ({
      artifactUrl:
        optionalString(pick(artifact, "artifact_url", "artifactUrl")) ?? "",
      expectedSha256:
        optionalString(pick(artifact, "expected_sha256", "expectedSha256")) ??
        "",
    })),
    completedArtifacts:
      optionalNumber(
        pick(payload, "completed_artifacts", "completedArtifacts"),
      ) ?? 0,
    message: optionalString(payload.message),
    package:
      pick(payload, "package") == null
        ? null
        : normalizePackage(pick(payload, "package")),
    errorCode: optionalString(pick(payload, "error_code", "errorCode")),
    errorStatus: optionalNumber(pick(payload, "error_status", "errorStatus")),
    errorDetail: optionalString(pick(payload, "error_detail", "errorDetail")),
    createdAt: requiredString(
      pick(payload, "created_at", "createdAt"),
      "releaseJob.createdAt",
    ),
    startedAt: optionalString(pick(payload, "started_at", "startedAt")),
    finishedAt: optionalString(pick(payload, "finished_at", "finishedAt")),
  };
}

/**
 * 发布/提交某组件的新版本：**只入队**，返回下载任务（`202 Accepted`）。
 *
 * `Prefer: respond-async` 让中心不等下载；调用方按 `jobId` 轮询（页面用
 * `useReleaseJobs` / `useReleaseJob`）。旧中心不支持异步时会直接返回安装包（200）——
 * 这里把它包成一条已完成的伪任务，页面不用分叉两个形状。
 *
 * **刻意不回落示例**：写操作，示例回执会把「其实没提交成功」伪装成一张成功卡。
 */
export async function publishRelease(
  component: string,
  command: PublishReleaseCommand,
): Promise<ExampleResult<ReleaseDownloadJob>> {
  const raw = await requestJson<any>(
    `/api/v1/admin/releases/${encodeURIComponent(component)}`,
    {
      method: "POST",
      headers: { prefer: "respond-async" },
      body: JSON.stringify({
        version: command.version?.trim() || undefined,
        artifact_url: command.artifactUrl,
        expected_sha256: command.expectedSha256.trim(),
        requested_by: command.requestedBy,
      }),
    },
  );
  return { source: "real", data: normalizePublishReceipt(component, raw) };
}

/** 旧中心（同步 200）回安装包；新中心（202）回任务。统一成任务形状。 */
function normalizePublishReceipt(
  component: string,
  raw: any,
): ReleaseDownloadJob {
  if (raw && typeof raw === "object" && ("job_id" in raw || "jobId" in raw)) {
    return normalizeReleaseJob(raw);
  }
  const now = new Date().toISOString();
  return {
    jobId: `legacy-${now}`,
    component,
    kind: "publish",
    state: "succeeded",
    requestedBy: "",
    declaredVersion: null,
    artifacts: [],
    completedArtifacts: 0,
    message: null,
    package: normalizePackage(raw),
    errorCode: null,
    errorStatus: null,
    errorDetail: null,
    createdAt: now,
    startedAt: null,
    finishedAt: now,
  };
}

/** 查一条下载任务（`GET /api/v1/admin/release-jobs/{job_id}`）。 */
export async function fetchReleaseJob(
  jobId: string,
): Promise<ReleaseDownloadJob> {
  const raw = await requestJson<any>(
    `/api/v1/admin/release-jobs/${encodeURIComponent(jobId)}`,
  );
  return normalizeReleaseJob(raw);
}

/** 最近的下载任务（新→旧）；`component` 给了就只看该组件。 */
export async function fetchReleaseJobs(
  component?: string,
  limit = 20,
): Promise<ReleaseDownloadJob[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (component) params.set("component", component);
  const raw = await requestJson<any>(
    `/api/v1/admin/release-jobs?${params.toString()}`,
  );
  const items = Array.isArray(raw) ? raw : [];
  return items.map(normalizeReleaseJob);
}

/**
 * 取消一条**排队中**的任务（`POST /api/v1/admin/jobs/{job_id}/cancel`）。
 *
 * 只受理 `queued`：已开始 / 已终结的任务中心回 409。取消后不会再执行，也不会产生发布记录。
 * **刻意不回落示例**：写操作，失败要冒出来。
 */
export async function cancelJob(jobId: string): Promise<void> {
  await requestJson(`/api/v1/admin/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
}

/** 任务进度（与后端 `JobProgress` 同形）。 */
export interface AdminJobProgress {
  completed: number;
  total: number;
  /** 当前步骤的可读说明（如 `取包中（2/3）`）；终态后保留最后一步。 */
  message: string | null;
}

/**
 * 通用后台任务（`GET /api/v1/admin/jobs`）—— 与后端 `infra::jobs::JobRecord` 同形。
 *
 * 与 `ReleaseDownloadJob` 的区别：那个是 release 领域的**投影**（只含组件发布需要的字段）；
 * 这个直接是任务本体，`kind` / `queue` / `subject` 都在，所以任务队列页不需要为每种业务
 * 单独写一套渲染 —— 领域形状（如「取包 2/3」）仍由各自页面解释。
 */
export interface AdminJob {
  jobId: string;
  /** handler kind（如 `release-download`）。 */
  kind: string;
  /** 队列名：同一队列串行执行。 */
  queue: string;
  /** 业务主体（release 任务是组件名）；通用读面按它过滤。 */
  subject: string | null;
  state: string;
  priority: number;
  /** 原始载荷 / 结果：完整摊开，调用方自己决定怎么读。 */
  payload: unknown;
  result: unknown;
  progress: AdminJobProgress;
  errorCode: string | null;
  errorStatus: number | null;
  errorDetail: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/**
 * 任务是否已到**明确终态**：`succeeded` / `failed` / `canceled`。
 *
 * 与 `isReleaseJobTerminal` 同一口径：按「非终态继续问」才不会把还在跑的任务提前当成结束了。
 */
export function isAdminJobTerminal(state: string): boolean {
  return state === "succeeded" || state === "failed" || state === "canceled";
}

function normalizeJobProgress(raw: any): AdminJobProgress {
  const source = pick(raw, "progress") ?? {};
  return {
    completed: optionalNumber(pick(source, "completed")) ?? 0,
    total: optionalNumber(pick(source, "total")) ?? 0,
    message: optionalString(pick(source, "message")),
  };
}

function normalizeAdminJob(raw: any): AdminJob {
  return {
    jobId: requiredString(pick(raw, "job_id", "jobId"), "job.jobId"),
    kind: requiredString(pick(raw, "kind"), "job.kind"),
    queue: requiredString(pick(raw, "queue"), "job.queue"),
    subject: optionalString(pick(raw, "subject")),
    state: requiredString(pick(raw, "state"), "job.state"),
    priority: optionalNumber(pick(raw, "priority")) ?? 0,
    payload: pick(raw, "payload") ?? null,
    result: pick(raw, "result") ?? null,
    progress: normalizeJobProgress(raw),
    errorCode: optionalString(pick(raw, "error_code", "errorCode")),
    errorStatus: optionalNumber(pick(raw, "error_status", "errorStatus")),
    errorDetail: optionalString(pick(raw, "error_detail", "errorDetail")),
    createdAt: requiredString(
      pick(raw, "created_at", "createdAt"),
      "job.createdAt",
    ),
    startedAt: optionalString(pick(raw, "started_at", "startedAt")),
    finishedAt: optionalString(pick(raw, "finished_at", "finishedAt")),
  };
}

/** 任务列表的过滤条件；都可省。 */
export interface AdminJobQuery {
  queue?: string;
  kind?: string;
  state?: string;
  subject?: string;
  limit?: number;
}

/**
 * 通用任务列表（`GET /api/v1/admin/jobs`，新→旧）。
 *
 * **刻意不回落示例**：任务队列的价值在于「真实在跑什么」，示例数据会让人把假的当成现场。
 */
export async function fetchJobs(
  query: AdminJobQuery = {},
): Promise<AdminJob[]> {
  const params = new URLSearchParams({
    limit: String(query.limit ?? 50),
  });
  for (const key of ["queue", "kind", "state", "subject"] as const) {
    const value = query[key]?.trim();
    if (value) params.set(key, value);
  }
  const raw = await requestJson<any>(`/api/v1/admin/jobs?${params.toString()}`);
  const items = Array.isArray(raw) ? raw : [];
  return items.map(normalizeAdminJob);
}

/** 托管状态取值：`published`（在用）/ `expired`（已过期）。 */
export type ReleaseStatus = "published" | "expired";

/**
 * 改某版本的托管状态（如把旧版本标为 `expired`）。
 *
 * **刻意不回落示例**：写操作，失败就让它冒出来（与 `publishRelease` 同取舍）。
 */
export async function setReleaseStatus(
  component: string,
  version: string,
  status: ReleaseStatus,
): Promise<ExampleResult<ReleasePackage>> {
  const raw = await requestJson<any>(
    `/api/v1/admin/releases/${encodeURIComponent(component)}/${encodeURIComponent(version)}/status`,
    { method: "POST", body: JSON.stringify({ status }) },
  );
  return { source: "real", data: normalizePackage(raw) };
}

/** 多平台批量录入的单个制品（平台由中心从包自身解析，不由前端声明）。 */
export interface BatchReleaseArtifact {
  artifactUrl: string;
  expectedSha256: string;
}

export interface PublishReleaseBatchCommand {
  requestedBy: string;
  artifacts: BatchReleaseArtifact[];
}

/**
 * 一次录入**同一版本**的多个平台制品（galaxy-ops 必须 Linux x86_64 / ARM64 两平台齐备；
 * galaxy-flow 等必须 macOS-ARM / Linux-ARM / Linux-X86 三平台齐备）。
 *
 * **只入队**（`202 Accepted`）：中心不再在一次请求里串行下载三个平台，而是把整批交给下载队列；
 * worker 先全部下载 + 校验 + 解析身份，任一不合格即整体失败（不落任何发布记录），
 * 全部通过后再逐个镜像落库。调用方按 `jobId` 轮询。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `publishRelease` 同取舍）。
 */
export async function publishReleaseBatch(
  component: string,
  command: PublishReleaseBatchCommand,
): Promise<ExampleResult<ReleaseDownloadJob>> {
  const raw = await requestJson<any>(
    `/api/v1/admin/releases/${encodeURIComponent(component)}/batch`,
    {
      method: "POST",
      headers: { prefer: "respond-async" },
      body: JSON.stringify({
        requested_by: command.requestedBy,
        artifacts: command.artifacts.map((artifact) => ({
          artifact_url: artifact.artifactUrl,
          expected_sha256: artifact.expectedSha256,
        })),
      }),
    },
  );
  return { source: "real", data: normalizePublishReceipt(component, raw) };
}

/** GitHub Release 里的一个资产（含平台槽位与 sha256）。 */
export interface ResolvedGitHubAsset {
  name: string;
  artifactUrl: string;
  sha256: string | null;
  platform: string | null;
}

export interface ResolvedGitHubRelease {
  version: string;
  assets: ResolvedGitHubAsset[];
}

/**
 * 解析响应归一化：GitHub Release 与 COS 路径两个解析接口**同形**
 * （`{version, assets:[{name, artifact_url, sha256, platform}]}`），共用这一份。
 */
function normalizeResolvedRelease(raw: any): ResolvedGitHubRelease {
  const assets = Array.isArray(raw?.assets) ? raw.assets : [];
  return {
    version: typeof raw?.version === "string" ? raw.version : "",
    assets: assets.map((asset: any) => ({
      name: String(asset?.name ?? ""),
      artifactUrl: String(asset?.artifact_url ?? asset?.artifactUrl ?? ""),
      sha256: typeof asset?.sha256 === "string" ? asset.sha256 : null,
      platform: typeof asset?.platform === "string" ? asset.platform : null,
    })),
  };
}

/** wist-hub 软件源（`[packages.hub]` 配置存在时为非空，不含 token）。 */
export interface PackageHubSourceView {
  baseUrl: string;
  /** 可选的 target 列表（`txc-cn` / `txc-hk` / `ali-cn` / `ali-hk` / `aws-cn` / `aws-hk`）。 */
  targets: string[];
}

/** `GET /api/v1/admin/package-sources`：组件来源列表 + 全局 wist-hub 配置。 */
export interface PackageSourcesConfig {
  sources: PackageSourceView[];
  hub: PackageHubSourceView | null;
}

/** 一个安装包组件的来源位置（`GET /api/v1/admin/package-sources`，配置里的 `[[packages.sources]]`）。 */
export interface PackageSourceView {
  component: string;
  /** `owner/repo`；未配置为 null。 */
  githubRepo: string | null;
  /**
   * GitHub 制品的**镜像 / 加速通道**基地址（如 `https://githubproxy.cc`）；未配置为 null。
   * 配了它，中心解析 GitHub Release 时会把 `artifact_url` 写成 `<通道>/<github 原地址>`
   * （与 COS 同理：写进发布记录的就是镜像地址）。
   */
  githubProxy: string | null;
  cosBucket: string | null;
  cosPrefix: string | null;
  cosRegion: string | null;
}

/** 最新版本探测来源：Hub 优先，失败回退 GitHub / COS。 */
export type PackageLatestSource = "hub" | "github" | "cos";

/** 自动探测到的最新版本（`GET /api/v1/admin/package-sources/latest`）。 */
export interface PackageLatestView {
  component: string;
  source: PackageLatestSource;
  /** 探测的起点（已录入的最近版本 / 手工传入），没有记录时为 null。 */
  baseVersion: string | null;
  version: string;
  /** 该版本是否已经录入过（按版本号忽略 v 前缀比较）。 */
  imported: boolean;
  /** 已是最新（没有任何更新的版本）。 */
  upToDate: boolean;
  /** 新版本的制品；`up_to_date` / 已录入时可能为空。 */
  assets: ResolvedGitHubAsset[];
}

/**
 * 自动探测某组件的最新版本：后端按「Hub（如已配置）→ GitHub → COS」顺序探测；
 * 显式传 `source` 时只看该来源。
 *
 * `useProxy`：录入页的「经镜像通道」勾选框。`false` = 直连（即使配了通道），`true` = 必须走通道
 * （后端没配则 400），不传 = 按来源配置。
 *
 * 返回 `up_to_date` 时 `assets` 为空；新版本则直接带齐解析好的制品，页面可一键填表。
 */
export async function fetchPackageLatest(
  component: string,
  baseVersion?: string,
  source?: PackageLatestSource,
  useProxy?: boolean,
  target?: string,
): Promise<PackageLatestView> {
  const params = new URLSearchParams({ component });
  const base = baseVersion?.trim();
  if (base) params.set("base_version", base);
  if (source) params.set("source", source);
  // 勾选框：显式带 use_proxy=true/false；页面不传时省略 = 按来源配置（与以前一致）。
  if (useProxy !== undefined) params.set("use_proxy", String(useProxy));
  const hubTarget = target?.trim();
  if (hubTarget) params.set("target", hubTarget);
  const raw = await requestJson<any>(
    `/api/v1/admin/package-sources/latest?${params.toString()}`,
  );
  const assets = Array.isArray(raw?.assets) ? raw.assets : [];
  return {
    component: typeof raw?.component === "string" ? raw.component : component,
    source:
      raw?.source === "cos"
        ? "cos"
        : raw?.source === "hub"
          ? "hub"
          : "github",
    baseVersion:
      typeof raw?.base_version === "string" ? raw.base_version : null,
    version: String(raw?.version ?? ""),
    imported: Boolean(raw?.imported),
    upToDate: Boolean(raw?.up_to_date),
    assets: assets.map((asset: any) => ({
      name: String(asset?.name ?? ""),
      artifactUrl: String(asset?.artifact_url ?? asset?.artifactUrl ?? ""),
      sha256: typeof asset?.sha256 === "string" ? asset.sha256 : null,
      platform: typeof asset?.platform === "string" ? asset.platform : null,
    })),
  };
}

/**
 * 安装包来源：录入页据此把操作者填的**版本号**拼成 GitHub Release 地址 / COS 路径，
 * 以及展示是否已配置 wist-hub 来源。
 *
 * 静态配置（启动期读入），不轮询；没配 token 时不请求，页面自动回落到手工粘贴。
 */
export async function fetchPackageSources(): Promise<PackageSourcesConfig> {
  const raw = await requestJson<{
    sources?: Array<Record<string, unknown>>;
    hub?: { base_url?: unknown; targets?: unknown } | null;
  }>("/api/v1/admin/package-sources");
  const sources = Array.isArray(raw?.sources) ? raw.sources : [];
  const hubBaseUrl =
    typeof raw?.hub?.base_url === "string" ? raw.hub.base_url.trim() : "";
  const hubTargets = Array.isArray(raw?.hub?.targets)
    ? raw.hub.targets.filter(
        (target): target is string => typeof target === "string" && !!target,
      )
    : [];
  return {
    sources: sources
      .map((source) => ({
        component: String(source?.component ?? ""),
        githubRepo:
          typeof source?.github_repo === "string"
            ? source.github_repo
            : null,
        githubProxy:
          typeof source?.github_proxy === "string"
            ? source.github_proxy
            : null,
        cosBucket:
          typeof source?.cos_bucket === "string" ? source.cos_bucket : null,
        cosPrefix:
          typeof source?.cos_prefix === "string" ? source.cos_prefix : null,
        cosRegion:
          typeof source?.cos_region === "string" ? source.cos_region : null,
      }))
      .filter((source) => source.component),
    hub: hubBaseUrl ? { baseUrl: hubBaseUrl, targets: hubTargets } : null,
  };
}

/**
 * 解析 GitHub Release 页面地址：拉出 tag（版本）与各平台制品地址（含 sha256），供录入页一键填充。
 *
 * `useProxy` 同 {@link fetchPackageLatest}：录入页「经镜像通道」勾选框。
 *
 * **刻意不回落示例**：这是解析请求，失败要冒出来。
 */
export async function resolveGitHubRelease(
  releaseUrl: string,
  useProxy?: boolean,
): Promise<ResolvedGitHubRelease> {
  const body: Record<string, unknown> = { release_url: releaseUrl };
  if (useProxy !== undefined) body.use_proxy = useProxy;
  const raw = await requestJson<any>("/api/v1/admin/github-release/resolve", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return normalizeResolvedRelease(raw);
}

/**
 * 解析 COS 路径（桶/组件/版本，如 `github-1347593047/wist-gwlinkd/v0.9.3-alpha`）：中心列出该前缀下的
 * 制品、逐个读回 sha256 元数据，供录入页一键填充（与 GitHub 解析**同形**）。
 *
 * **刻意不回落示例**：这是解析请求，失败要冒出来。
 */
export async function resolveCosPath(
  cosPath: string,
): Promise<ResolvedGitHubRelease> {
  const raw = await requestJson<any>("/api/v1/admin/cos/resolve", {
    method: "POST",
    body: JSON.stringify({ cos_path: cosPath }),
  });
  return normalizeResolvedRelease(raw);
}

/**
 * 解析 wist-hub 上的组件（可按版本号，缺省查最新）：返回与 GitHub / COS 解析同形的
 * `{version, assets}`（Hub 返回的下载地址、sha256、平台）。
 *
 * **刻意不回落示例**：这是解析请求，失败要冒出来。
 */
export async function resolveHubRelease(
  component: string,
  version?: string,
  target?: string,
): Promise<ResolvedGitHubRelease> {
  const body: Record<string, unknown> = { component };
  const trimmed = version?.trim();
  if (trimmed) body.version = trimmed;
  const trimmedTarget = target?.trim();
  if (trimmedTarget) body.target = trimmedTarget;
  const raw = await requestJson<any>("/api/v1/admin/hub/resolve", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return normalizeResolvedRelease(raw);
}

/**
 * 列出灰度发布计划（执行记录）。
 *
 * 默认只带**未归档**的；发布执行页要同时显示「已归档」分区，所以显式
 * `includeArchived = true` 取全量，再由页面按 `archivedAt` 分组。
 */
export async function fetchUpgradePlans(
  includeArchived = false,
): Promise<ExampleResult<RolloutPlan[]>> {
  const path = includeArchived
    ? "/api/v1/admin/rollout-plans?include_archived=true"
    : "/api/v1/admin/rollout-plans";
  return fetchOrFallback(path, exampleUpgradePlans).then(async (result) => {
    if (result.source !== "real") return result;
    const raw = result.data as any;
    const items = Array.isArray(raw) ? raw : [];
    return { ...result, data: items.map(normalizeRolloutPlan) };
  });
}

/** 查看一份计划及其逐目标进度（`ViewRolloutPlan`）。 */
export async function fetchUpgradePlan(
  planId: string,
): Promise<ExampleResult<RolloutPlanDetail>> {
  const path = `/api/v1/admin/rollout-plans/${encodeURIComponent(planId)}`;
  return fetchOrFallback(path, () => exampleRolloutPlanDetail(planId)).then(
    async (result) => {
      if (result.source !== "real") return result;
      return { ...result, data: normalizeRolloutPlanDetail(result.data) };
    },
  );
}

function exampleUpgradePlans(): RolloutPlan[] {
  return [
    {
      planId: "plan-example-1",
      action: "upgrade",
      spec: jsonUpgradeSpec([
        { component: "wist-gateway-stack", targetVersion: "0.1.28" },
      ]),
      deadlineAt: null,
      timeoutSeconds: 0,
      phases: [
        {
          phaseIndex: 1,
          targetIds: ["gw-001"],
          advanceRule: "manual",
          status: "rolling",
        },
        {
          phaseIndex: 2,
          targetIds: ["gw-002"],
          advanceRule: "all_succeeded",
          status: "pending",
        },
      ],
      batchSize: 0,
      currentPhase: 1,
      status: "rolling",
      createdBy: "admin",
      createdAt: new Date().toISOString(),
      approvedBy: "admin",
      approvedAt: new Date().toISOString(),
      archivedAt: null,
    },
  ];
}

function exampleRolloutPlanDetail(planId: string): RolloutPlanDetail {
  const plan = exampleUpgradePlans()[0];
  return {
    plan: { ...plan, planId },
    entries: [
      {
        targetId: "gw-001",
        workId: null,
        status: "dispatched",
        detail: "",
        taskId: null,
        logDir: null,
        logExcerpt: null,
        updatedAt: new Date().toISOString(),
      },
      {
        targetId: "gw-002",
        workId: null,
        status: "pending",
        detail: "",
        taskId: null,
        logDir: null,
        logExcerpt: null,
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

/**
 * 创建灰度发布计划（`CreateUpgradePlan`）：① 网关升级 / ② Agent 包下发复用同一端点。
 *
 * **刻意不回落示例**：这是**写操作**，示例回执会把「其实没建成」伪装成一张成功计划
 * （曾把一个 4xx/5xx 掩盖成回执）—— 与 `publishRelease` / `rotateGatewayLinkToken` 同一取舍。
 * 真实失败就让它冒出来（`ApiError`），由页面报错。
 */
export async function createUpgradePlan(
  command: CreateUpgradePlanCommand,
): Promise<ExampleResult<RolloutPlan>> {
  const raw = await requestJson<any>("/api/v1/admin/rollout-plans", {
    method: "POST",
    body: JSON.stringify({
      action: command.action,
      spec: command.spec,
      target_ids: command.targetIds,
      phase_count: command.phaseCount,
      deadline_at: command.deadlineAt,
      timeout_seconds: command.timeoutSeconds,
      batch_size: command.batchSize,
    }),
  });
  return { source: "real", data: normalizeRolloutPlan(raw) };
}

/**
 * 生成单台网关的**手动升级执行脚本**（`POST /api/v1/admin/gateways/{id}/upgrade-script`）。
 *
 * **刻意不回落示例**：脚本是拿回宿主执行的凭据，回落示例会把"其实没生成"伪装成一段可执行命令
 * （与 `publishRelease` / `createUpgradePlan` 同一取舍）。真实失败让它冒出来。
 */
export async function fetchGatewayUpgradeScript(
  command: GatewayUpgradeScriptCommand,
): Promise<GatewayUpgradeScript> {
  const raw = await requestJson<any>(
    `/api/v1/admin/gateways/${encodeURIComponent(command.gatewayId)}/upgrade-script`,
    {
      method: "POST",
      body: JSON.stringify({
        component: command.component,
        version: command.version,
      }),
    },
  );
  return {
    gatewayId: requiredString(
      pick(raw, "gateway_id", "gatewayId"),
      "upgradeScript.gatewayId",
    ),
    component: requiredString(raw.component, "upgradeScript.component"),
    version: requiredString(raw.version, "upgradeScript.version"),
    filename: requiredString(raw.filename, "upgradeScript.filename"),
    script: requiredString(raw.script, "upgradeScript.script"),
    command: requiredString(raw.command, "upgradeScript.command"),
    expiresAt: requiredString(
      pick(raw, "expires_at", "expiresAt"),
      "upgradeScript.expiresAt",
    ),
  };
}

/**
 * 批准计划：`draft → rolling`，进入第一阶段（`ApproveRolloutPlan`）。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `createUpgradePlan` 同取舍）。
 */
export async function approveUpgradePlan(
  command: PlanRefCommand,
): Promise<ExampleResult<RolloutPlan>> {
  const raw = await requestJson<any>("/api/v1/admin/rollout-plans/approve", {
    method: "POST",
    body: JSON.stringify({ plan_id: command.planId }),
  });
  return { source: "real", data: normalizeRolloutPlan(raw) };
}

/**
 * 取消尚未终结的计划（`CancelRolloutPlan`）：`draft` / `rolling` → `canceled`。
 *
 * 取消后中心不再下发后续阶段；已终结的计划中心回 409。
 * **刻意不回落示例**：写操作，失败要冒出来（与 `createUpgradePlan` 同取舍）。
 */
export async function cancelUpgradePlan(
  command: PlanRefCommand,
): Promise<ExampleResult<RolloutPlan>> {
  const raw = await requestJson<any>("/api/v1/admin/rollout-plans/cancel", {
    method: "POST",
    body: JSON.stringify({ plan_id: command.planId }),
  });
  return { source: "real", data: normalizeRolloutPlan(raw) };
}

/**
 * 人工推进到下一阶段（`AdvanceRolloutPlan`）。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `createUpgradePlan` 同取舍）。
 */
export async function advanceUpgradePlan(
  command: PlanRefCommand,
): Promise<ExampleResult<RolloutPlan>> {
  const raw = await requestJson<any>("/api/v1/admin/rollout-plans/advance", {
    method: "POST",
    body: JSON.stringify({ plan_id: command.planId }),
  });
  return { source: "real", data: normalizeRolloutPlan(raw) };
}

/**
 * 重派失败目标（`RetryRolloutPlan`）：中心**新建一份补跑计划**（新 `plan_id`、单阶段、直接放行），
 * 返回的是**那份新计划** —— 原计划原样留作历史。
 *
 * 为什么不是「把原计划的条目改回 pending」：网关按 `plan_id` 去重（落盘游标 `last_plan_id`），
 * 同一份计划改状态会被静默跳过（界面显示待派、网关永不重跑）。新 `plan_id` 才真的重驱。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `createUpgradePlan` 同取舍）。
 */
export async function retryUpgradePlan(
  command: RetryPlanCommand,
): Promise<ExampleResult<RolloutPlan>> {
  const raw = await requestJson<any>("/api/v1/admin/rollout-plans/retry", {
    method: "POST",
    body: JSON.stringify({
      plan_id: command.planId,
      target_ids: command.targetIds ?? [],
    }),
  });
  return { source: "real", data: normalizeRolloutPlan(raw) };
}

/**
 * 归档 / 取消归档一份执行记录（`ArchiveRolloutPlan`）。
 *
 * 归档是**标记**：计划与逐目标条目全留，默认列表不再展示，`archived: false` 随时恢复。
 * 中心只受理**终结态**（completed / failed / canceled）→ 未终结时回 409。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `createUpgradePlan` 同取舍）。
 */
export async function setPlanArchived(
  planId: string,
  archived: boolean,
): Promise<ExampleResult<RolloutPlan>> {
  const raw = await requestJson<any>(
    `/api/v1/admin/rollout-plans/${encodeURIComponent(planId)}/archive`,
    { method: "POST", body: JSON.stringify({ archived }) },
  );
  return { source: "real", data: normalizeRolloutPlan(raw) };
}

/**
 * **删除**一份执行记录（`DeleteRolloutPlan`）。
 *
 * 与归档不同，删除是**物理删除**（计划 + 逐目标条目，不可恢复）；中心只受理**终结态**
 * （completed / failed / canceled）→ 未终结时回 409。回执是**被删前**的计划视图，
 * 页面只需拿它确认「删的是哪一份」。
 *
 * **刻意不回落示例**：写操作，失败要冒出来（与 `createUpgradePlan` 同取舍）。
 */
export async function deletePlan(
  planId: string,
): Promise<ExampleResult<RolloutPlan>> {
  const raw = await requestJson<any>(
    `/api/v1/admin/rollout-plans/${encodeURIComponent(planId)}`,
    { method: "DELETE" },
  );
  return { source: "real", data: normalizeRolloutPlan(raw) };
}

// ── 中心版本（公开端点，无鉴权） ──

/**
 * 中心（后端）版本（`GET /api/v1/version`）。
 *
 * **公开端点**：未带 admin token 也能取 —— 页面左下角在未登录时也要显示后端版本。契约是扁平的
 * `{ version, stack_version? }`；`version` 缺失 / 不是字符串即视为契约漂移，**抛错而不是静默成空串**，
 * 让调用方（版本块）把未知一律显示成 `—`，**绝不回落示例值**（一个假的版本号比没有更误导排障）。
 *
 * `stack_version` 是**可省字段**：老中心不返回它（全栈版本未知，显示 `—`）；一旦存在就必须是
 * 非空字符串 —— 同样不编造。与网关侧 `wist-gateway-web` 同口径。
 */
export interface BackendVersionInfo {
  /** 后端（二进制）版本。 */
  version: string;
  /** 部署这套中心的 center-stack 版本（`center-stack/version.txt`）。 */
  stackVersion?: string;
}

export function normalizeBackendVersion(payload: unknown): BackendVersionInfo {
  const record = payload as
    { version?: unknown; stack_version?: unknown } | null | undefined;
  const version = requiredString(record?.version, "version");
  const raw = record?.stack_version;
  if (raw === undefined || raw === null) {
    return { version };
  }
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error("Invalid API response: missing stack_version");
  }
  return { version, stackVersion: raw.trim() };
}

export async function fetchBackendVersion(): Promise<BackendVersionInfo> {
  // 走 `requestJson`：设了 token 才带 Authorization；端点公开，不带也能取。
  const payload = await requestJson<unknown>("/api/v1/version");
  return normalizeBackendVersion(payload);
}

// ── 网关运行时操作：体检 / 重启（控制命令通道） ──
//
// 与「规则发布」共用同一条命令队列：中心入队 → gwlinkd 短轮询取走执行 → 回执落库。
// 这里只做「下发 + 查状态」，**不等待**——重启会断掉执行者本身。
// 三条命令都是**写操作，刻意不回落示例数据**：假回执比没有更误导。

export type GatewayControlTarget = "gateway" | "gwlinkd";

export interface GatewayControlEnqueued {
  gateway_id: string;
  command_id: string;
  kind: string;
  /** 同 kind 已有在飞命令时复用（连点两次不会跑两次）。 */
  reused?: boolean;
  state?: string;
}

export type DiagnoseCheckStatus = "ok" | "warn" | "fail";

export interface DiagnoseCheck {
  code: string;
  source?: string;
  status: DiagnoseCheckStatus | (string & {});
  title: string;
  detail?: string | null;
  hint?: string | null;
  evidence?: unknown;
}

export interface DiagnoseReport {
  schema_version?: string;
  generated_at?: string;
  summary?: { ok: number; warn: number; fail: number; exit_code: number };
  checks?: DiagnoseCheck[];
}

/** 最近一次体检：`state` 区分“没跑完”（pending/leased）与“跑了”（done/failed）。 */
export interface LatestDiagnose {
  gateway_id: string;
  command_id: string;
  state: string;
  response_status: number | null;
  report: DiagnoseReport | null;
  error: string | null;
  requested_at: string;
  updated_at: string;
}

export interface GatewayControlCommandStatus {
  gateway_id: string;
  command_id: string;
  kind: string;
  state: string;
  response_status: number | null;
  error: string | null;
  updated_at: string;
}

/** 让网关跑一次体检（异步：返回 `command_id`，结果用 `fetchLatestGatewayDiagnose` 取）。 */
export async function enqueueGatewayDiagnose(
  gatewayId: string,
): Promise<GatewayControlEnqueued> {
  return requestJson<GatewayControlEnqueued>(
    `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/diagnose`,
    { method: "POST" },
  );
}

/**
 * 让网关**立即上报一次** Agent 明细 / 数据清单。
 *
 * 与 gwlinkd 的 60s 周期上报同一内核；周期是兜底，这个入口用于页面「立即刷新」。
 * 下发是异步的（中心入队 → gwlinkd 短轮询取走），回执用 `fetchGatewayControlCommand` 查。
 */
export async function enqueueGatewayReportAgents(
  gatewayId: string,
): Promise<GatewayControlEnqueued> {
  return requestJson<GatewayControlEnqueued>(
    `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/agents/refresh`,
    { method: "POST" },
  );
}

/** 最近一次体检报告；从未跑过（404）→ `null`。 */
export async function fetchLatestGatewayDiagnose(
  gatewayId: string,
): Promise<LatestDiagnose | null> {
  const path = `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/diagnose`;
  try {
    return await requestJson<LatestDiagnose>(path);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/** 下发重启指令（`gateway` = 网关栈容器；`gwlinkd` = 宿主常驻）。 */
export async function enqueueGatewayRestart(
  gatewayId: string,
  target: GatewayControlTarget,
): Promise<GatewayControlEnqueued> {
  return requestJson<GatewayControlEnqueued>(
    `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/restart`,
    { method: "POST", body: JSON.stringify({ target }) },
  );
}

/** 查一条控制命令的当前状态（页面轮询重启结果用）。 */
export async function fetchGatewayControlCommand(
  gatewayId: string,
  commandId: string,
): Promise<GatewayControlCommandStatus> {
  return requestJson<GatewayControlCommandStatus>(
    `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/commands/${encodeURIComponent(commandId)}`,
  );
}

// ── 规则 / 配置发布入口（wparse-rules / wparse-infra） ──
//
// tag 列表是**只读候选**；发布复用 wparse-proxy 的命令队列（gwlinkd relay 原样执行）。
// 写操作**刻意不回落示例数据**：发布失败要冒出来（与 createUpgradePlan / 体检同一取舍）。

export interface WparseRepo {
  name: string;
  group: string;
  /** 只作用于某个网关部署模式：self / platform；null = 通用。 */
  mode: string | null;
  provider: string;
  repo: string;
  tagSource: string;
  tokenConfigured: boolean;
  tagsLimit: number;
}

export interface WparseReposView {
  enabled: boolean;
  /** 真正能发布：`enabled` 且 wparse-proxy 已启用。 */
  available: boolean;
  allowManualTag: boolean;
  maxTargets: number;
  repos: WparseRepo[];
}

export interface WparseTag {
  tag: string;
  commit: string | null;
  committedAt: string | null;
}

export interface WparseTagsView {
  name: string;
  group: string;
  mode: string | null;
  repo: string;
  provider: string;
  source: string;
  /** 外部 API 失败时回落的旧缓存。 */
  stale: boolean;
  cachedAt: string | null;
  tags: WparseTag[];
}

export interface WparsePublishResult {
  /**
   * 本次发布落的**灰度发布计划**（`action = wparse-release`）。
   *
   * 与 ①②③ 一致：`POST publish` 只**建计划**（`status = draft`），不直接下发；
   * 到「发布执行」页批准后才由中心入队，逐台进度也在那份计划里。
   */
  plan: RolloutPlan;
  repo: string;
  group: string;
  tag: string;
  commit: string | null;
  tagVerified: boolean;
}

function normalizeWparseRepo(raw: any): WparseRepo {
  return {
    name: requiredString(raw?.name, "name"),
    group: requiredString(raw?.group, "group"),
    mode: nullableString(raw, "mode"),
    provider: requiredString(raw?.provider, "provider"),
    repo: requiredString(raw?.repo, "repo"),
    tagSource: typeof raw?.tag_source === "string" ? raw.tag_source : "manual",
    tokenConfigured: raw?.token_configured === true,
    tagsLimit: typeof raw?.tags_limit === "number" ? raw.tags_limit : 100,
  };
}

function normalizeWparseRepos(raw: any): WparseReposView {
  return {
    enabled: raw?.enabled === true,
    available: raw?.available === true,
    allowManualTag: raw?.allow_manual_tag === true,
    maxTargets: typeof raw?.max_targets === "number" ? raw.max_targets : 20,
    repos: Array.isArray(raw?.repos) ? raw.repos.map(normalizeWparseRepo) : [],
  };
}

function normalizeWparseTag(raw: any): WparseTag {
  return {
    tag: requiredString(raw?.tag, "tag"),
    commit: nullableString(raw, "commit"),
    committedAt: nullableString(raw, "committed_at", "committedAt"),
  };
}

function normalizeWparseTags(raw: any): WparseTagsView {
  return {
    name: requiredString(raw?.name, "name"),
    group: requiredString(raw?.group, "group"),
    mode: nullableString(raw, "mode"),
    repo: requiredString(raw?.repo, "repo"),
    provider: requiredString(raw?.provider, "provider"),
    source: typeof raw?.source === "string" ? raw.source : "manual",
    stale: raw?.stale === true,
    cachedAt: nullableString(raw, "cached_at", "cachedAt"),
    tags: Array.isArray(raw?.tags) ? raw.tags.map(normalizeWparseTag) : [],
  };
}

function normalizeWparsePublishResult(raw: any): WparsePublishResult {
  return {
    plan: normalizeRolloutPlan(raw?.plan),
    repo: requiredString(raw?.repo, "repo"),
    group: requiredString(raw?.group, "group"),
    tag: requiredString(raw?.tag, "tag"),
    commit: nullableString(raw, "commit"),
    tagVerified: raw?.tag_verified === true,
  };
}

/** 列出配置的两个发布入口（不返回 token）。 */
export async function fetchWparseRepos(): Promise<WparseReposView> {
  const raw = await requestJson<any>("/api/v1/admin/wparse/repos");
  return normalizeWparseRepos(raw);
}

/** 读某个入口的 tag 候选。`refresh=true` 绕过服务端缓存。 */
export async function fetchWparseTags(
  name: string,
  options?: { limit?: number; refresh?: boolean },
): Promise<WparseTagsView> {
  const query = new URLSearchParams();
  if (options?.limit) query.set("limit", String(options.limit));
  if (options?.refresh) query.set("refresh", "true");
  const suffix = query.toString() ? `?${query.toString()}` : "";
  const raw = await requestJson<any>(
    `/api/v1/admin/wparse/repos/${encodeURIComponent(name)}/tags${suffix}`,
  );
  return normalizeWparseTags(raw);
}

/** 建一份**待审批**的发布计划（不直接下发：批准由「发布执行」页统一完成）。 */
export async function publishWparseRelease(
  name: string,
  input: {
    tag: string;
    gatewayIds: string[];
    reason?: string;
    verifyTag?: boolean;
  },
): Promise<WparsePublishResult> {
  const raw = await requestJson<any>(
    `/api/v1/admin/wparse/repos/${encodeURIComponent(name)}/publish`,
    {
      method: "POST",
      body: JSON.stringify({
        tag: input.tag,
        gateway_ids: input.gatewayIds,
        ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
        ...(input.verifyTag === false ? { verify_tag: false } : {}),
      }),
    },
  );
  return normalizeWparsePublishResult(raw);
}

// ── 中心下发调查（center → gwlinkd → gateway → agentd）────────────────────

function investigationEvidenceUrl(
  gatewayId: string,
  agentId: string,
  suffix = "",
): string {
  return `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/agents/${encodeURIComponent(
    agentId,
  )}/investigations${suffix}`;
}

export function normalizeInvestigationTask(
  payload: any,
): AgentInvestigationTask {
  const evidence = payload?.evidence ?? {};
  return {
    commandId: requiredString(
      pick(payload, "command_id", "commandId"),
      "investigation.commandId",
    ),
    topic: requiredString(payload?.topic, "investigation.topic"),
    state: requiredString(payload?.state, "investigation.state"),
    requestedAt: requiredString(
      pick(payload, "requested_at", "requestedAt"),
      "investigation.requestedAt",
    ),
    claimedAt: (pick(payload, "claimed_at", "claimedAt") as string) ?? null,
    ackedAt: (pick(payload, "acked_at", "ackedAt") as string) ?? null,
    outcome: (payload?.outcome as string) ?? null,
    detail: (payload?.detail as string) ?? null,
    evidence: {
      available: Boolean(evidence?.available),
      reason: evidence?.reason ?? undefined,
      kind: evidence?.kind ?? undefined,
      verdict: evidence?.verdict ?? undefined,
      sizeBytes:
        (pick(evidence, "size_bytes", "sizeBytes") as number) ?? undefined,
      sensitivity: evidence?.sensitivity ?? undefined,
      retentionDays:
        (pick(evidence, "retention_days", "retentionDays") as number) ??
        undefined,
    },
  };
}

/** 下发回执（后端可能返回 snake_case；也可能根本没有）。 */
export function normalizeDispatchResult(
  payload: any,
): AgentInvestigationDispatchResult | null {
  if (!payload || typeof payload !== "object") return null;
  return {
    commandId: requiredString(
      pick(payload, "command_id", "commandId"),
      "lastDispatch.commandId",
    ),
    state: requiredString(payload?.state, "lastDispatch.state"),
    requestedAt: requiredString(
      pick(payload, "requested_at", "requestedAt"),
      "lastDispatch.requestedAt",
    ),
    resultStatus:
      (pick(payload, "result_status", "resultStatus") as number) ?? undefined,
    resultError:
      (pick(payload, "result_error", "resultError") as string) ?? undefined,
  };
}

/**
 * 按题面构造下发请求体：只带该题允许的参数（跨题/未知参数会被中心与网关拒绝）。
 * 与 `wist-contracts` 的题面 `params` 元数据同口径。
 */
export function buildInvestigationLaunchBody(
  input: LaunchAgentInvestigationInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = { topic: input.topic };
  if (input.topic === "disk") {
    if (input.top !== undefined) body.top = input.top;
    if (input.minSize !== undefined) body.min_size = input.minSize;
    if (input.depth !== undefined) body.depth = input.depth;
    if (input.maxSeconds !== undefined) body.max_seconds = input.maxSeconds;
  } else if (input.topic === "logins") {
    if (input.since !== undefined) body.since = input.since;
    if (input.limit !== undefined) body.limit = input.limit;
    const source = input.source?.trim();
    if (source) body.source = source;
  } else if (input.topic === "weak-passwords") {
    if (input.limit !== undefined) body.limit = input.limit;
    if (input.maxSeconds !== undefined) body.max_seconds = input.maxSeconds;
  }
  const reason = input.reason?.trim();
  if (reason) body.reason = reason;
  return body;
}

function normalizeAgentLightProbe(raw: any): AgentLightProbeOutcome | null {
  if (!raw || typeof raw !== "object") return null;
  const queued = Boolean(pick(raw, "queued"));
  const lighthousesRaw = pick(raw, "lighthouses");
  const lighthouses = Array.isArray(lighthousesRaw)
    ? lighthousesRaw.map((item) => ({
        lighthouseId: requiredString(
          pick(item, "lighthouse_id", "lighthouseId"),
          "lightProbe.lighthouseId",
        ),
        vantageId: optionalString(pick(item, "vantage_id", "vantageId")) ?? "",
        kind: optionalString(pick(item, "kind")) ?? "",
        probeId: optionalString(pick(item, "probe_id", "probeId")) ?? "",
        endpoint: optionalString(pick(item, "endpoint")) ?? "",
      }))
    : undefined;
  const targetsRaw = pick(raw, "targets");
  const targets = Array.isArray(targetsRaw)
    ? targetsRaw.filter((port): port is number => typeof port === "number")
    : undefined;
  return {
    queued,
    reason: nullableString(raw, "reason") ?? undefined,
    mode: nullableString(raw, "mode") ?? undefined,
    portsSource:
      nullableString(raw, "ports_source", "portsSource") ?? undefined,
    targets,
    lighthouses,
    expiresAt: nullableString(raw, "expires_at", "expiresAt") ?? undefined,
  };
}

/** 对某台 Agent 发起一次调查（中心铸 `command_id`，一路透传到报告与证据库索引）。 */
export async function launchAgentInvestigation(
  gatewayId: string,
  agentId: string,
  input: LaunchAgentInvestigationInput,
): Promise<AgentInvestigationDispatched> {
  const raw = await requestJson<any>(
    investigationEvidenceUrl(gatewayId, agentId),
    {
      method: "POST",
      body: JSON.stringify(buildInvestigationLaunchBody(input)),
    },
  );
  return {
    gatewayId: requiredString(
      pick(raw, "gateway_id", "gatewayId"),
      "investigation.gatewayId",
    ),
    agentId: requiredString(
      pick(raw, "agent_id", "agentId"),
      "investigation.agentId",
    ),
    commandId: requiredString(
      pick(raw, "command_id", "commandId"),
      "investigation.commandId",
    ),
    topic: requiredString(raw?.topic, "investigation.topic"),
    state: requiredString(raw?.state, "investigation.state"),
    lightProbe: normalizeAgentLightProbe(
      pick(raw, "light_probe", "lightProbe"),
    ),
  };
}

/** 最近几条调查任务的进度 + 证据是否就绪。 */
export async function fetchAgentInvestigations(
  gatewayId: string,
  agentId: string,
): Promise<AgentInvestigationList> {
  const raw = await requestJson<any>(
    investigationEvidenceUrl(gatewayId, agentId),
  );
  const tasks = Array.isArray(raw?.tasks) ? raw.tasks : [];
  return {
    gatewayId: requiredString(
      pick(raw, "gateway_id", "gatewayId"),
      "investigation.gatewayId",
    ),
    agentId: requiredString(
      pick(raw, "agent_id", "agentId"),
      "investigation.agentId",
    ),
    reportedAt: (pick(raw, "reported_at", "reportedAt") as string) ?? null,
    lastDispatch: normalizeDispatchResult(
      pick(raw, "last_dispatch", "lastDispatch"),
    ),
    tasks: tasks.map(normalizeInvestigationTask),
  };
}

/**
 * 读报告正文（中心代理证据库，不落盘）。
 *
 * 为什么不是一条 `<a href>`：读口要 `Authorization`，浏览器直连带不上。
 */
export async function fetchAgentInvestigationContent(
  gatewayId: string,
  agentId: string,
  commandId: string,
): Promise<string> {
  const path = investigationEvidenceUrl(
    gatewayId,
    agentId,
    `/${encodeURIComponent(commandId)}/content`,
  );
  const adminToken = getAdminApiToken();
  const response = await fetch(path, {
    headers: {
      ...(adminToken ? { authorization: `Bearer ${adminToken}` } : {}),
    },
  });
  if (!response.ok) {
    const { code, detail } = await readAdminApiError(response);
    throw new ApiError(response.status, path, { code, detail });
  }
  return response.text();
}

// ── 开放面（第三方调查 API）：探活 + OpenAPI 清单 ──
//
// 这份数据只给控制台的「接口可用性」页用：探活由中心自己打（回环），
// 接口清单由中心自己输出 —— 页面不维护第二份路径 / 参数。

export interface OpenApiSchema {
  $ref?: string;
  type?: string | string[];
  format?: string;
  nullable?: boolean;
  enum?: unknown[];
  description?: string;
  example?: unknown;
  items?: OpenApiSchema;
  properties?: Record<string, OpenApiSchema>;
  required?: string[];
  oneOf?: OpenApiSchema[];
  anyOf?: OpenApiSchema[];
}

export interface OpenApiParameter {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: OpenApiSchema;
}

export interface OpenApiMediaType {
  schema?: OpenApiSchema;
  example?: unknown;
}

export interface OpenApiRequestBody {
  description?: string;
  required?: boolean;
  content?: Record<string, OpenApiMediaType>;
}

export interface OpenApiResponse {
  description?: string;
  content?: Record<string, OpenApiMediaType>;
}

export interface OpenApiOperation {
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: OpenApiParameter[];
  requestBody?: OpenApiRequestBody;
  responses?: Record<string, OpenApiResponse>;
  security?: Record<string, string[]>[];
}

export interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string; description?: string };
  servers?: { url: string; description?: string }[];
  /** `{ [path]: { get: OpenApiOperation, … } }` */
  paths: Record<string, Record<string, OpenApiOperation>>;
  security?: Record<string, string[]>[];
  components?: {
    schemas?: Record<string, OpenApiSchema>;
    securitySchemes?: Record<string, unknown>;
  };
}

export type OpenApiInterfaceStatus =
  | "ok"
  | "warning"
  | "unavailable"
  | "not_configured"
  | "not_verified"
  | (string & {});

/** 一条探活结果。`not_configured` 是「未启用」，不是故障。 */
export interface OpenApiInterface {
  id: string;
  label: string;
  url: string;
  status: OpenApiInterfaceStatus;
  detail?: string;
  covers?: string;
  latency_ms?: number;
  checked_at_ms: number;
}

/** 接口分组的鉴权描述（页面据此拼 curl 示例）。 */
export interface OpenApiGroupAuth {
  scheme: string;
  label: string;
  token_var?: string;
  cert_var?: string;
  key_var?: string;
  required_role?: string;
}

/** 一个接口面：客户侧 / 平台服务面 / 开放面。 */
export interface OpenApiGroup {
  id: string;
  label: string;
  description?: string;
  prefix?: string;
  enabled: boolean;
  listen_addr: string | null;
  base_url: string | null;
  auth: OpenApiGroupAuth;
  required_role?: string;
  credentials_enabled?: boolean;
  checked_at_ms: number;
  interfaces: OpenApiInterface[];
  openapi: OpenApiDocument;
  openapi_url?: string | null;
  llms_txt_url?: string | null;
  /** 合并分组下的子面（平台侧接口 = internal + open）。 */
  faces?: OpenApiGroup[];
}

export interface OpenApiStatus {
  enabled: boolean;
  listen_addr: string | null;
  base_url: string | null;
  required_role: string;
  credentials_enabled: boolean;
  checked_at_ms: number;
  interfaces: OpenApiInterface[];
  openapi: OpenApiDocument;
  /** 客户侧接口 / 平台侧接口（组内 faces = 平台服务面 + 第三方开放面）。 */
  groups?: OpenApiGroup[];
}

/** 开放面自述：探活结果 + OpenAPI 清单（中心自己输出）。 */
export async function fetchOpenApiStatus(): Promise<OpenApiStatus> {
  return requestJson<OpenApiStatus>("/api/v1/admin/open-api");
}

/** 「执行自检」的一条结果：期望码 / 实际码 / 是否成立 / 返回体。 */
export interface OpenApiExeCheck {
  id: string;
  label: string;
  method?: string;
  path?: string;
  expect?: number | number[];
  http_status?: number | null;
  /** `null` = 这条被跳过了（例如库里没有可用样机）。 */
  ok?: boolean | null;
  latency_ms?: number;
  detail?: string;
  body?: unknown;
}

export interface OpenApiExeReport {
  checked_at_ms: number;
  listen_addr: string | null;
  base_url: string | null;
  required_role: string;
  results: OpenApiExeCheck[];
}

/**
 * 拿第三方的 `api` 令牌，让**中心**在本机回环真调一次。
 *
 * 不是浏览器直连开放面：开放面绑内网 IP + 独立端口，员工电脑连不到；
 * 中心只收令牌，调哪几条写死在中心里（所以它不是通用代理）。
 */
export async function runOpenApiExe(token: string): Promise<OpenApiExeReport> {
  return requestJson<OpenApiExeReport>("/api/v1/admin/open-api/exe", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

// ── 客户列表（中心客户 + 外部地址快照） ──

/** 客户的一条外部地址（来自 Atlas → Center 的 `external-addresses` 快照）。 */
export interface CustomerExternalAddress {
  ip: string;
  family: string;
  /** eip | wan_ip | eni_public_ip | nat_public_ip | load_balancer_vip | unknown */
  kind: string;
  /** dedicated | shared | unknown */
  sharing: string;
  provider: string | null;
  externalRef: string | null;
  portHints: number[];
}

export interface CustomerListItem {
  tenantId: string;
  gatewayIds: string[];
  externalAddresses: CustomerExternalAddress[];
  /** 外部地址快照接收时间（未推过 = null）。 */
  receivedAt: string | null;
  /** 快照自报的观测时间（无快照/解析失败 = null）。 */
  observedAt: string | null;
  warnings: string[];
  errors: string[];
}

function normalizeCustomerExternalAddress(raw: any): CustomerExternalAddress {
  const hintsRaw = pick(raw, "port_hints", "portHints");
  const portHints = Array.isArray(hintsRaw)
    ? hintsRaw.filter((port): port is number => typeof port === "number")
    : [];
  return {
    ip: requiredString(pick(raw, "ip"), "customer.externalAddress.ip"),
    family: optionalString(pick(raw, "family")) ?? "v4",
    kind: optionalString(pick(raw, "kind")) ?? "unknown",
    sharing: optionalString(pick(raw, "sharing")) ?? "unknown",
    provider: nullableString(raw, "provider"),
    externalRef: nullableString(raw, "external_ref", "externalRef"),
    portHints,
  };
}

function normalizeCustomer(raw: any): CustomerListItem {
  const gatewaysRaw = pick(raw, "gateway_ids", "gatewayIds");
  const gatewayIds = Array.isArray(gatewaysRaw)
    ? gatewaysRaw.filter(
        (gateway): gateway is string =>
          typeof gateway === "string" && gateway.length > 0,
      )
    : [];
  const addressesRaw = pick(raw, "external_addresses", "externalAddresses");
  const externalAddresses = Array.isArray(addressesRaw)
    ? addressesRaw.map(normalizeCustomerExternalAddress)
    : [];
  const list = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  return {
    tenantId: requiredString(
      pick(raw, "tenant_id", "tenantId"),
      "customer.tenantId",
    ),
    gatewayIds,
    externalAddresses,
    receivedAt: nullableString(
      raw,
      "external_addresses_received_at",
      "externalAddressesReceivedAt",
    ),
    observedAt: nullableString(
      raw,
      "external_addresses_observed_at",
      "externalAddressesObservedAt",
    ),
    warnings: list(pick(raw, "warnings")),
    errors: list(pick(raw, "errors")),
  };
}

/**
 * 客户列表 + 每个客户的外部地址（`GET /api/v1/admin/customers`）。
 *
 * **刻意不回落示例**：客户与外部 IP 是运维据此排查的真实资产，示例数据会误导。
 */
export async function fetchCustomers(): Promise<CustomerListItem[]> {
  const raw = await requestJson<any>("/api/v1/admin/customers");
  const items = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.customers)
      ? raw.customers
      : [];
  return items.map(normalizeCustomer);
}

// ── 客户探测授权（中心签发的灯塔测试许可） ──

/** 授权状态：待灯塔拉取 / 已被拉取 / 已过期（后端由 expires_at + pulled_at 推导）。 */
export type LightAuthorizationStatus =
  | "pending"
  | "pulled"
  | "expired"
  | (string & {});

export interface LightAuthorization {
  probeId: string;
  lighthouseId: string;
  vantageId: string;
  /** `internet`（共享互联网灯塔）| `internal`（gateway-stack 办公灯塔）。 */
  kind: string;
  /** 被测试客户（tenant）。 */
  tenantId: string;
  envId: string;
  agentId: string;
  mode: string;
  ports: number[];
  status: LightAuthorizationStatus;
  createdAt: string;
  expiresAt: string;
  pulledAt: string | null;
  lighthouseEndpoint: string | null;
  nodeGatewayId: string | null;
}

export interface LightAuthorizationQuery {
  tenantId?: string;
  lighthouseId?: string;
  agentId?: string;
  limit?: number;
}

function normalizeLightAuthorization(raw: any): LightAuthorization {
  const portsRaw = pick(raw, "ports");
  const ports = Array.isArray(portsRaw)
    ? portsRaw.filter((port): port is number => typeof port === "number")
    : [];
  return {
    probeId: requiredString(
      pick(raw, "probe_id", "probeId"),
      "lightAuthorization.probeId",
    ),
    lighthouseId: requiredString(
      pick(raw, "lighthouse_id", "lighthouseId"),
      "lightAuthorization.lighthouseId",
    ),
    vantageId:
      optionalString(pick(raw, "vantage_id", "vantageId")) ?? "",
    kind: requiredString(pick(raw, "kind"), "lightAuthorization.kind"),
    tenantId: requiredString(
      pick(raw, "tenant_id", "tenantId"),
      "lightAuthorization.tenantId",
    ),
    envId: optionalString(pick(raw, "env_id", "envId")) ?? "",
    agentId: requiredString(
      pick(raw, "agent_id", "agentId"),
      "lightAuthorization.agentId",
    ),
    mode: optionalString(pick(raw, "mode")) ?? "",
    ports,
    status: requiredString(
      pick(raw, "status"),
      "lightAuthorization.status",
    ) as LightAuthorizationStatus,
    createdAt: requiredString(
      pick(raw, "created_at", "createdAt"),
      "lightAuthorization.createdAt",
    ),
    expiresAt: requiredString(
      pick(raw, "expires_at", "expiresAt"),
      "lightAuthorization.expiresAt",
    ),
    pulledAt: nullableString(raw, "pulled_at", "pulledAt"),
    lighthouseEndpoint: nullableString(
      raw,
      "lighthouse_endpoint",
      "lighthouseEndpoint",
    ),
    nodeGatewayId: nullableString(raw, "node_gateway_id", "nodeGatewayId"),
  };
}

/**
 * 中心签发给客户的探测授权列表（`GET /api/v1/admin/lighthouse/tasks`，新→旧）。
 *
 * **刻意不回落示例**：授权列表要回答「给哪个客户授过权、灯塔拉了没有」，
 * 示例数据会让人把假授权当成真实签发记录。
 */
export async function fetchLightAuthorizations(
  query: LightAuthorizationQuery = {},
): Promise<LightAuthorization[]> {
  const params = new URLSearchParams({
    limit: String(query.limit ?? 200),
  });
  for (const [key, value] of [
    ["tenant_id", query.tenantId],
    ["lighthouse_id", query.lighthouseId],
    ["agent_id", query.agentId],
  ] as const) {
    const trimmed = value?.trim();
    if (trimmed) params.set(key, trimmed);
  }
  const raw = await requestJson<any>(
    `/api/v1/admin/lighthouse/tasks?${params.toString()}`,
  );
  const items = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.tasks)
      ? raw.tasks
      : [];
  return items.map(normalizeLightAuthorization);
}

/** 已注册灯塔节点（`GET /api/v1/admin/lighthouse/nodes`）。 */
export interface LighthouseNodeView {
  lighthouseId: string;
  /** 注册该灯塔的 gateway 身份（关联 gateway_id）。 */
  nodeGatewayId: string;
  /** `internet`（共享互联网灯塔 / 探灯）| `internal`（gateway-stack 办公灯塔）。 */
  kind: string;
  vantageId: string;
  tenantId: string | null;
  endpoint: string;
  registeredAt: string;
  updatedAt: string;
}

function normalizeLighthouseNode(raw: any): LighthouseNodeView {
  return {
    lighthouseId: requiredString(
      pick(raw, "lighthouse_id", "lighthouseId"),
      "lighthouseNode.lighthouseId",
    ),
    nodeGatewayId: requiredString(
      pick(raw, "node_gateway_id", "nodeGatewayId"),
      "lighthouseNode.nodeGatewayId",
    ),
    kind: requiredString(pick(raw, "kind"), "lighthouseNode.kind"),
    vantageId: optionalString(pick(raw, "vantage_id", "vantageId")) ?? "",
    tenantId: nullableString(raw, "tenant_id", "tenantId"),
    endpoint: requiredString(
      pick(raw, "endpoint"),
      "lighthouseNode.endpoint",
    ),
    registeredAt:
      optionalString(pick(raw, "registered_at", "registeredAt")) ?? "",
    updatedAt: optionalString(pick(raw, "updated_at", "updatedAt")) ?? "",
  };
}

/**
 * 已注册的灯塔节点列表（管理面）。
 *
 * **刻意不回落示例**：节点态势据此把节点标为「探灯」，示例数据会把普通节点误标。
 */
export async function fetchLighthouseNodes(): Promise<LighthouseNodeView[]> {
  const raw = await requestJson<any>("/api/v1/admin/lighthouse/nodes");
  const items = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.nodes)
      ? raw.nodes
      : [];
  return items.map(normalizeLighthouseNode);
}

/** 中心灯塔实测运行态开关（`GET/PUT /api/v1/admin/light/settings`）。 */
export interface LightSettingsView {
  enabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

function normalizeLightSettings(raw: any): LightSettingsView {
  return {
    enabled: raw?.enabled !== false,
    updatedBy: nullableString(raw, "updated_by", "updatedBy"),
    updatedAt: nullableString(raw, "updated_at", "updatedAt"),
  };
}

/** 读取中心灯塔实测开关（未设置时后端返回开启）。 */
export async function fetchLightSettings(): Promise<LightSettingsView> {
  const raw = await requestJson<any>("/api/v1/admin/light/settings");
  return normalizeLightSettings(raw);
}

/** 切换中心灯塔实测开关（运行态，热生效；不重启服务）。 */
export async function updateLightSettings(
  enabled: boolean,
  requestedBy = "admin",
): Promise<LightSettingsView> {
  const raw = await requestJson<any>("/api/v1/admin/light/settings", {
    method: "PUT",
    body: JSON.stringify({ enabled, requested_by: requestedBy }),
  });
  return normalizeLightSettings(raw);
}

// ── 指令（Command）资源：`/api/v1/admin/commands` ──
//
// 契约见 `wist-design/doc/design/center/center-open-api.md` §6：
//   - `create` 受理并冻结（写 `commands`；`dispatch_now=false` 时停在 `validated`，等显式下发）；
//   - `dispatch` 把目标展开进 `gateway_commands` 队列（只接受 `validated`）；
//   - `cancel` 只接受 `validated`（已入队的行没有撤回 API）；
//   - `Idempotency-Key` 必填：同一个 key 同参数重试返回原指令，不同参数 409。
//
// **刻意不回落示例数据**：下发指令是写操作，失败必须冒出来（与体检 / 重启同一取舍）。

/** 指令状态（`commands.state`）：`validated` 还没投递，其余见后端聚合状态机。 */
export type AdminCommandState =
  | "validated"
  | "queued"
  | "leased"
  | "succeeded"
  | "partial"
  | "failed"
  | "rejected"
  | "cancelled"
  | "expired"
  | (string & {});

export interface AdminCommandTargetView {
  targetId: string;
  targetCommandId: string;
  state: string;
  attempts: number;
  resultStatus: number | null;
  resultError: string | null;
}

export interface AdminCommandView {
  commandId: string;
  requestId: string;
  kind: string;
  state: AdminCommandState;
  target: { targetType: string; ids: string[] };
  payload: unknown;
  reason: string | null;
  requestedBy: string | null;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  dispatchedAt: string | null;
  dispatchedBy: string | null;
  cancelledAt: string | null;
  lastError: string | null;
  /**
   * 暴露面调查在**派发**时自动签发的灯塔探测授权摘要（与 Agent 详情「调查」回执同口径）：
   * `dispatch` 回执才有，列表 / 创建回执为 `null`（端点未签发或非暴露面调查）。
   */
  lightProbe: AgentLightProbeOutcome | null;
  targets: AdminCommandTargetView[];
}

/** 单目标结果体（比列表视图多一个原始 `result_body`）。 */
export interface AdminCommandTargetDetail extends AdminCommandTargetView {
  resultBody: string | null;
}

export interface AdminCommandListQuery {
  kind?: string;
  state?: string;
  limit?: number;
}

export interface CreateAdminCommandInput {
  kind: string;
  targetType: string;
  targetIds: string[];
  payload?: Record<string, unknown>;
  reason?: string;
  dispatchNow?: boolean;
  expiresAt?: string;
}

function normalizeAdminCommandTarget(payload: any): AdminCommandTargetView {
  return {
    targetId: requiredString(
      pick(payload, "target_id", "targetId"),
      "command.target.targetId",
    ),
    targetCommandId: requiredString(
      pick(payload, "target_command_id", "targetCommandId"),
      "command.target.targetCommandId",
    ),
    state: requiredString(payload?.state, "command.target.state"),
    attempts: typeof payload?.attempts === "number" ? payload.attempts : 0,
    resultStatus: nullableNumber(payload, "result_status", "resultStatus"),
    resultError: nullableString(payload, "result_error", "resultError"),
  };
}

/** 指令视图归一（后端 snake_case；示例/未来直出 camelCase 也能读）。 */
export function normalizeAdminCommand(payload: any): AdminCommandView {
  const targetRaw = payload?.target ?? {};
  const idsRaw = pick(targetRaw, "ids");
  const targetsRaw = Array.isArray(payload?.targets) ? payload.targets : [];
  return {
    commandId: requiredString(
      pick(payload, "command_id", "commandId"),
      "command.commandId",
    ),
    requestId: optionalString(pick(payload, "request_id", "requestId")) ?? "",
    kind: requiredString(payload?.kind, "command.kind"),
    state: requiredString(payload?.state, "command.state"),
    target: {
      targetType:
        optionalString(pick(targetRaw, "type", "target_type", "targetType")) ??
        "gateway",
      ids: Array.isArray(idsRaw)
        ? idsRaw.filter(
            (item: unknown): item is string => typeof item === "string",
          )
        : [],
    },
    payload: payload?.payload ?? {},
    reason: nullableString(payload, "reason"),
    requestedBy: nullableString(payload, "requested_by", "requestedBy"),
    createdBy: optionalString(pick(payload, "created_by", "createdBy")) ?? "",
    createdAt: requiredString(
      pick(payload, "created_at", "createdAt"),
      "command.createdAt",
    ),
    expiresAt: nullableString(payload, "expires_at", "expiresAt"),
    dispatchedAt: nullableString(payload, "dispatched_at", "dispatchedAt"),
    dispatchedBy: nullableString(payload, "dispatched_by", "dispatchedBy"),
    cancelledAt: nullableString(payload, "cancelled_at", "cancelledAt"),
    lastError: nullableString(payload, "last_error", "lastError"),
    lightProbe: normalizeAgentLightProbe(
      pick(payload, "light_probe", "lightProbe"),
    ),
    targets: targetsRaw.map(normalizeAdminCommandTarget),
  };
}

/** 幂等键：同一个 key 同参数重试返回原指令（页面每次提交意图只生成一次）。 */
export function newIdempotencyKey(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } })
    .crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 指令列表（默认最近 20 条；`kind` / `state` 是可选的精确过滤）。 */
export async function fetchAdminCommands(
  query: AdminCommandListQuery = {},
): Promise<AdminCommandView[]> {
  const params = new URLSearchParams();
  if (query.kind) params.set("kind", query.kind);
  if (query.state) params.set("state", query.state);
  if (query.limit) params.set("limit", String(query.limit));
  const suffix = params.toString();
  const raw = await requestJson<any>(
    suffix ? `/api/v1/admin/commands?${suffix}` : "/api/v1/admin/commands",
  );
  const items = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.commands)
      ? raw.commands
      : [];
  return items.map(normalizeAdminCommand);
}

/** 单条指令详情（含逐目标状态）。 */
export async function fetchAdminCommand(
  commandId: string,
): Promise<AdminCommandView> {
  const raw = await requestJson<any>(
    `/api/v1/admin/commands/${encodeURIComponent(commandId)}`,
  );
  return normalizeAdminCommand(raw);
}

/** 创建一条指令（高危 kind 必须 `dispatchNow: false`，由 `dispatchAdminCommand` 显式下发）。 */
export async function createAdminCommand(
  input: CreateAdminCommandInput,
): Promise<AdminCommandView> {
  const body: Record<string, unknown> = {
    kind: input.kind,
    target: { type: input.targetType, ids: input.targetIds },
  };
  if (input.payload !== undefined) body.payload = input.payload;
  const reason = input.reason?.trim();
  if (reason) body.reason = reason;
  if (input.dispatchNow !== undefined) body.dispatch_now = input.dispatchNow;
  if (input.expiresAt) body.expires_at = input.expiresAt;
  const raw = await requestJson<any>("/api/v1/admin/commands", {
    method: "POST",
    headers: { "Idempotency-Key": newIdempotencyKey() },
    body: JSON.stringify(body),
  });
  return normalizeAdminCommand(raw);
}

/** 显式下发（只接受 `validated`；`targetIds` 只能在创建时冻结的集合内收窄）。 */
export async function dispatchAdminCommand(
  commandId: string,
  targetIds?: string[],
): Promise<AdminCommandView> {
  const body: Record<string, unknown> = {};
  if (targetIds && targetIds.length > 0) body.target_ids = targetIds;
  const raw = await requestJson<any>(
    `/api/v1/admin/commands/${encodeURIComponent(commandId)}/dispatch`,
    { method: "POST", body: JSON.stringify(body) },
  );
  return normalizeAdminCommand(raw);
}

/** 取消一条**尚未下发**（`validated`）的指令。 */
export async function cancelAdminCommand(
  commandId: string,
): Promise<AdminCommandView> {
  const raw = await requestJson<any>(
    `/api/v1/admin/commands/${encodeURIComponent(commandId)}/cancel`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return normalizeAdminCommand(raw);
}

/** 读单目标的原始回执体（诊断用：体检报告 / 调查任务 detail 等）。 */
export async function fetchAdminCommandTarget(
  commandId: string,
  targetCommandId: string,
): Promise<AdminCommandTargetDetail> {
  const raw = await requestJson<any>(
    `/api/v1/admin/commands/${encodeURIComponent(commandId)}/targets/${encodeURIComponent(targetCommandId)}`,
  );
  return {
    ...normalizeAdminCommandTarget(raw),
    resultBody: nullableString(raw, "result_body", "resultBody"),
  };
}

// ── 迁出通道（自检 / 限时观测 / 事实抽取）的管理面下发入口 ──
//
// 三个端点的契约见 `wist-contracts::agent_channel` 与 `wist-center/src/api/agent_channels.rs`：
// 路径段 `self-check` / `watch-flows` / `facts/extract`，请求体 `deny_unknown_fields`。

export interface AgentChannelLaunchReceipt {
  gatewayId: string;
  agentId: string;
  channel: string;
  commandId: string;
  state: string;
  lastError: string | null;
}

async function postAgentChannel(
  path: string,
  body: Record<string, unknown>,
): Promise<AgentChannelLaunchReceipt> {
  const raw = await requestJson<any>(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return {
    gatewayId: requiredString(
      pick(raw, "gateway_id", "gatewayId"),
      "channel.gatewayId",
    ),
    agentId: requiredString(
      pick(raw, "agent_id", "agentId"),
      "channel.agentId",
    ),
    channel: requiredString(raw?.channel, "channel.channel"),
    commandId: requiredString(
      pick(raw, "command_id", "commandId"),
      "channel.commandId",
    ),
    state: requiredString(raw?.state, "channel.state"),
    lastError: nullableString(raw, "last_error", "lastError"),
  };
}

function agentChannelUrl(
  gatewayId: string,
  agentId: string,
  segment: string,
): string {
  return `/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/agents/${encodeURIComponent(agentId)}/${segment}`;
}

/** 自检（`diagnose`）：只接受可选 `reason`。 */
export async function launchAgentSelfCheck(
  gatewayId: string,
  agentId: string,
  reason?: string,
): Promise<AgentChannelLaunchReceipt> {
  const body: Record<string, unknown> = {};
  const trimmed = reason?.trim();
  if (trimmed) body.reason = trimmed;
  return postAgentChannel(
    agentChannelUrl(gatewayId, agentId, "self-check"),
    body,
  );
}

export interface LaunchAgentWatchFlowInput {
  durationSeconds?: number;
  cidrs?: string[];
  ports?: number[];
  ifname?: string;
  reason?: string;
}

/** 限时观测（`watch_flow`）。 */
export async function launchAgentWatchFlow(
  gatewayId: string,
  agentId: string,
  input: LaunchAgentWatchFlowInput,
): Promise<AgentChannelLaunchReceipt> {
  const body: Record<string, unknown> = {};
  if (input.durationSeconds !== undefined) {
    body.duration_seconds = input.durationSeconds;
  }
  if (input.cidrs && input.cidrs.length > 0) body.cidrs = input.cidrs;
  if (input.ports && input.ports.length > 0) body.ports = input.ports;
  if (input.ifname?.trim()) body.ifname = input.ifname.trim();
  if (input.reason?.trim()) body.reason = input.reason.trim();
  return postAgentChannel(
    agentChannelUrl(gatewayId, agentId, "watch-flows"),
    body,
  );
}

export interface LaunchAgentFactExtractInput {
  factKind: string;
  maxEntries?: number;
  reason?: string;
}

/** 事实抽取（`extract_fact`）。 */
export async function launchAgentFactExtract(
  gatewayId: string,
  agentId: string,
  input: LaunchAgentFactExtractInput,
): Promise<AgentChannelLaunchReceipt> {
  const body: Record<string, unknown> = { fact_kind: input.factKind };
  if (input.maxEntries !== undefined) body.max_entries = input.maxEntries;
  if (input.reason?.trim()) body.reason = input.reason.trim();
  return postAgentChannel(
    agentChannelUrl(gatewayId, agentId, "facts/extract"),
    body,
  );
}

/** 发现快照立即重采（`fact-refresh`）：让 Agent 重采事实并上送一帧 DSNAP。 */
export async function launchAgentFactRefresh(
  gatewayId: string,
  agentId: string,
  reason?: string,
): Promise<AgentChannelLaunchReceipt> {
  const body: Record<string, unknown> = {};
  const trimmed = reason?.trim();
  if (trimmed) body.reason = trimmed;
  return postAgentChannel(
    agentChannelUrl(gatewayId, agentId, "fact-refresh"),
    body,
  );
}
