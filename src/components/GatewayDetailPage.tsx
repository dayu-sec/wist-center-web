import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import type { LifecycleEvent } from "../api";
import { customerGatewayPath } from "../customerScope";
import {
  useAgentHistories,
  useGatewayAgents,
  useGatewayHistory,
  useGatewayInstances,
  useGatewayLifecycle,
  useGatewayStatus,
  useGatewayUptimes,
  useReportGatewayAgents,
  useSetGatewayQuarantined,
} from "../hooks";
import {
  Badge,
  formatBytes,
  formatDuration,
  formatPercent,
  formatRelativeTime,
  lifecycleLabel,
  lifecycleTone,
  bindingStatusLabel,
  LoadingDots,
  PageShell,
} from "./ui";
import { GatewayHealthBadge } from "./GatewayHealthBadge";
import { AgentDataManifestView } from "./AgentDataManifestView";
import { AgentResourceTrend } from "./AgentResourceTrend";
import { GatewayCustomerBindPanel } from "./GatewayCustomerBindPanel";
import { gatewayTabs, resolveGatewayTab } from "./gatewayDetailTabs";
import { agentDetailPath } from "./agentRoutes";
import { GatewayHistoryChart } from "./GatewayHistoryChart";
import { GatewayManualUpgradePanel } from "./GatewayManualUpgradePanel";
import { GatewayOpsPanel } from "./GatewayOpsPanel";
import {
  gatewayConsolePath,
  gatewayConsoleUnavailableReason,
} from "./gatewayConsole";
import { GatewayOnlineStatusBadge } from "./GatewayOnlineStatusBadge";
import { effectivenessOf, type Effectiveness } from "./gatewayValidity";
import { reachabilityOf } from "./gatewayReachability";
import { GatewayVersionText } from "./GatewayVersionText";
import styles from "./GatewayDetailPage.module.css";

export function GatewayDetailPage() {
  const { gatewayId = "", tenantId } = useParams();
  const location = useLocation();
  const tab = resolveGatewayTab(location.pathname);
  const { data: statusData, isLoading } = useGatewayStatus(gatewayId);
  const { data: agentsData } = useGatewayAgents(gatewayId);
  const refreshAgents = useReportGatewayAgents();
  // 换网关时清掉上一台的下发回执，避免把 A 的 command_id / 成功提示串到 B。
  const resetRefreshAgents = refreshAgents.reset;
  useEffect(() => {
    resetRefreshAgents();
  }, [gatewayId, resetRefreshAgents]);
  const { data: historyData, isLoading: isHistoryLoading } =
    useGatewayHistory(gatewayId);
  // 卡片上的资源趋势（每台 Agent 一条）：只画形状、不标数值。
  const agentIds = agentsData?.data?.map((agent) => agent.agentId) ?? [];
  const { data: agentHistoriesData } = useAgentHistories(gatewayId, agentIds);
  const { data: uptimesData } = useGatewayUptimes([gatewayId]);
  const { data: lifecycleData } = useGatewayLifecycle(gatewayId);
  const quarantine = useSetGatewayQuarantined();
  const lifecycle = lifecycleData?.data ?? [];
  // 绑定事实在**实例视图**里（状态接口不带绑定字段）。
  // `includeArchived=true`：已归档网关也可能要在这里看当前绑定 / 释放实例号，
  // 默认视图会把它们过滤掉，导致面板拿不到 `archivedAt` 与绑定事实。
  const { data: instancesData } = useGatewayInstances(true);
  const instance = instancesData?.data.find(
    (item) => item.gatewayId === gatewayId,
  );

  const gateway = statusData?.data ?? null;
  const agents = agentsData?.data ?? [];
  const uptime = gatewayId ? uptimesData?.[gatewayId] : undefined;
  const uptimeText =
    uptime === null || uptime === undefined
      ? "—"
      : `${(uptime * 100).toFixed(1)}%`;
  // 当前生命周期状态 = 最近一次转变的目标状态（明显位置展示）。
  const chain = lifecycleChain(lifecycle);
  const currentState =
    lifecycle.length > 0 ? lifecycle[lifecycle.length - 1].toState : null;
  // 隔离在实例视图里（状态接口不带它）；旧后端没有这个字段时视为未隔离。
  const quarantined = Boolean(instance?.quarantinedAt);
  const archived = Boolean(instance?.archivedAt);
  // 隔离 / 归档的网关闭塞控制台入口（与中心代理侧拒绝条件一致）：点击后才 409 体验太差。
  const consoleUnavailableReason = gatewayConsoleUnavailableReason({
    quarantined,
    archived,
  });
  // 「有效」= 可达 × 健康（文档 §3.6）：可达性优先用实例视图的三值，老后端退回状态视图。
  const effectiveness = effectivenessOf(
    reachabilityOf(instance ?? {}, gateway ?? undefined),
    gateway?.health,
  );
  // 隔离前先填原因（可空）：这一步让人少一次「先点了再想为什么」。
  const [quarantineDrafting, setQuarantineDrafting] = useState(false);
  const [quarantineReason, setQuarantineReason] = useState("");
  // 换网关时把「正在填原因」收起来，避免把 A 的草稿带成 B 的隔离原因。
  useEffect(() => {
    setQuarantineDrafting(false);
    setQuarantineReason("");
  }, [gatewayId]);
  // 客户视图内打开详情时沿用客户路由，tab 切换 / Agent 详情都留在客户导航里。
  const base = tenantId
    ? customerGatewayPath(tenantId, gatewayId)
    : `/gateways/${encodeURIComponent(gatewayId)}`;

  return (
    <PageShell title={gateway ? `节点 ${gateway.gatewayId}` : "节点详情"}>
      {/* 分区（tab）而不是一页叠到底：绑定、体检/重启、升级都是"动作"，
          与"看状态"混在一页里时，动手前得先滑过整张性能卡（现场反馈「运行时控制需要独立 tab」）。 */}
      <nav className={styles.tabs} aria-label="节点详情分区">
        {gatewayTabs(base).map((item) => (
          <Link
            key={item.key}
            to={item.to}
            className={
              item.key === tab
                ? `${styles.tab} ${styles.tabActive}`
                : styles.tab
            }
            aria-current={item.key === tab ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
        {/* 同一标签页打开：控制台与中心同源，靠本会话里的中心 admin token 鉴权；新开标签页拿不到 sessionStorage。 */}
        {consoleUnavailableReason ? (
          <span
            className={`${styles.consoleLink} ${styles.consoleLinkDisabled}`}
            aria-disabled="true"
            title={consoleUnavailableReason}
          >
            网关控制台
          </span>
        ) : (
          <a
            className={styles.consoleLink}
            href={gatewayConsolePath(gatewayId)}
            title="打开该网关的控制台（维护码由平台托管）"
          >
            网关控制台
          </a>
        )}
      </nav>

      {isLoading && !gateway ? <LoadingDots /> : null}

      {gateway && tab === "overview" ? (
        <section className={styles.section}>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.headerRow}>
                <div className={styles.gatewayId}>{gateway.gatewayId}</div>
                {currentState ? (
                  <Badge tone={lifecycleTone(currentState)}>
                    {lifecycleLabel(currentState)}
                  </Badge>
                ) : null}
                {quarantined ? <Badge tone="amber">已隔离</Badge> : null}
                <EffectivenessBadge value={effectiveness} />
                <button
                  type="button"
                  className={styles.quarantineButton}
                  disabled={quarantine.isPending}
                  onClick={() => {
                    if (quarantined) {
                      quarantine.mutate({
                        gatewayId: gateway.gatewayId,
                        quarantined: false,
                      });
                      return;
                    }
                    setQuarantineDrafting((value) => !value);
                  }}
                  title={
                    quarantined
                      ? "解除隔离：之后它又能被选成下发目标"
                      : "隔离这台节点：中心不再向它下发发布计划 / 命令（状态上报与页面查看照常）"
                  }
                >
                  {quarantined
                    ? "解除隔离"
                    : quarantineDrafting
                      ? "取消隔离"
                      : "隔离"}
                </button>
              </div>
              <div className={styles.instanceId}>{gateway.instanceId}</div>
              {instance ? (
                <div className={styles.customerLine}>
                  {instance.customerId ? (
                    <>
                      客户 <strong>{instance.customerId}</strong>
                      <span className={styles.customerMeta}>
                        {" · "}
                        {bindingStatusLabel(instance.bindingStatus)}
                      </span>
                    </>
                  ) : (
                    <span className={styles.customerMuted}>未绑定客户</span>
                  )}
                </div>
              ) : null}
              {quarantineDrafting && !quarantined ? (
                <div className={styles.quarantineForm}>
                  <input
                    className={styles.quarantineInput}
                    value={quarantineReason}
                    maxLength={200}
                    placeholder="隔离原因（可选：为什么 / 谁来接手）"
                    onChange={(event) =>
                      setQuarantineReason(event.target.value)
                    }
                  />
                  <button
                    type="button"
                    className={styles.quarantineConfirm}
                    disabled={quarantine.isPending}
                    onClick={() => {
                      quarantine.mutate({
                        gatewayId: gateway.gatewayId,
                        quarantined: true,
                        reason: quarantineReason,
                      });
                      setQuarantineDrafting(false);
                      setQuarantineReason("");
                    }}
                  >
                    确认隔离
                  </button>
                </div>
              ) : null}
              {quarantined ? (
                <p className={styles.quarantineHint}>
                  隔离中
                  {instance?.quarantinedAt
                    ? ` · ${formatRelativeTime(instance.quarantinedAt)}`
                    : ""}
                  ：中心不再向它下发发布计划 / 命令（状态上报与页面查看照常）。
                  {instance?.quarantineReason
                    ? `原因：${instance.quarantineReason}`
                    : null}
                </p>
              ) : null}
              {quarantine.error ? (
                <p className={styles.quarantineError}>
                  隔离变更失败：{String(quarantine.error)}
                </p>
              ) : null}
            </div>
            {/* 14 项按语义分三组：连接 / 规模与版本 / 资源。原来铺成一张 5 列大表，
                行与行之间没有关系、也看不出哪几项是最该看的（现场反馈「不太美观」）。
                在线率与 Agent 在线数是**主指标**，字号单独提一档。 */}
            <div className={styles.metricGroups}>
              <section className={styles.metricGroup}>
                <h3 className={styles.groupTitle}>连接</h3>
                <div className={styles.metricGrid}>
                  <Metric label="状态">
                    <GatewayOnlineStatusBadge value={gateway.status} />
                  </Metric>
                  <Metric label="健康">
                    <GatewayHealthBadge value={gateway.health} />
                  </Metric>
                  <Metric label="在线率（1h）" primary>
                    {uptimeText}
                  </Metric>
                  <Metric label="最后上报">
                    {formatRelativeTime(gateway.lastSeenAt)}
                  </Metric>
                </div>
              </section>

              <section className={styles.metricGroup}>
                <h3 className={styles.groupTitle}>规模与版本</h3>
                <div className={styles.metricGrid}>
                  <Metric label="版本">
                    <GatewayVersionText value={gateway.version} />
                  </Metric>
                  <Metric label="gops">{gateway.gopsVersion ?? "—"}</Metric>
                  <Metric label="gx">{gateway.gxVersion ?? "—"}</Metric>
                  <Metric label="gwlinkd">
                    {gateway.gwlinkdVersion ?? "—"}
                  </Metric>
                  <Metric label="Agent 在线 / 离线" primary>
                    {gateway.onlineAgents ?? "—"} /{" "}
                    {gateway.offlineAgents ?? "—"}
                    <span className={styles.metricSub}>
                      （共 {gateway.agentCount ?? "—"}）
                    </span>
                  </Metric>
                  <Metric label="运行时长">
                    {formatDuration(gateway.uptimeSeconds)}
                  </Metric>
                  <Metric label="数据面接收（累计）">
                    收 {gateway.ingestAcceptedTotal ?? "—"} / 拒{" "}
                    {gateway.ingestRejectedTotal ?? "—"}
                  </Metric>
                </div>
              </section>

              <section className={styles.metricGroup}>
                <h3 className={styles.groupTitle}>资源</h3>
                <div className={styles.metricGrid}>
                  <Metric label="内存">
                    {formatBytes(gateway.memoryBytes)}
                  </Metric>
                  <Metric label="CPU">
                    {formatPercent(gateway.cpuPercent)}
                  </Metric>
                  <Metric label="磁盘">
                    {formatPercent(gateway.diskUsagePercent)}
                  </Metric>
                  <Metric label="负载（1m）">
                    {gateway.load1m === null ? "—" : gateway.load1m.toFixed(2)}
                  </Metric>
                  <Metric label="存储">
                    {formatBytes(gateway.storeBytes)}
                  </Metric>
                  <Metric label="主机内存">
                    {formatBytes(gateway.memoryTotalBytes)}
                  </Metric>
                </div>
              </section>
            </div>
            <div className={styles.chartBlock}>
              <GatewayHistoryChart
                history={historyData?.data}
                loading={isHistoryLoading}
                source={historyData?.source}
              />
            </div>
          </div>
        </section>
      ) : null}

      {gateway && tab === "agents" ? (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitle}>Agent 状态</div>
            <div className={styles.sectionActions}>
              <span className={styles.sectionMeta}>{agents.length} 个</span>
              {/* 60s 周期上报是兜底；这里让中心可以「现在就要一份」。 */}
              <button
                type="button"
                className={styles.agentRefresh}
                disabled={refreshAgents.isPending}
                onClick={() => refreshAgents.mutate(gateway.gatewayId)}
              >
                {refreshAgents.isPending ? "下发中…" : "立即刷新"}
              </button>
            </div>
          </div>
          {refreshAgents.error ? (
            <div className={styles.agentRefreshNotice}>
              下发刷新失败：{String(refreshAgents.error)}
            </div>
          ) : null}
          {refreshAgents.isSuccess ? (
            <div className={styles.agentRefreshHint}>
              已下发刷新（{refreshAgents.data?.command_id ?? "-"}
              ），几秒内更新。
            </div>
          ) : null}
          {agents.length === 0 ? (
            <div className={styles.empty}>该节点尚未上报 Agent 状态。</div>
          ) : (
            <div className={styles.agentGrid}>
              {agents.map((agent) => (
                <div key={agent.agentId} className={styles.agentCard}>
                  <div className={styles.agentHeader}>
                    <div className={styles.agentId} title={agent.agentId}>
                      {agent.agentId}
                    </div>
                    <GatewayOnlineStatusBadge value={agent.status} />
                  </div>
                  <div className={styles.agentMeta}>
                    {agent.hostname ? (
                      <span className={styles.agentHost} title={agent.hostname}>
                        {agent.hostname}
                      </span>
                    ) : (
                      <span className={styles.agentHost} />
                    )}
                    <span className={styles.agentVersion}>
                      版本 {agent.version}
                    </span>
                    <GatewayHealthBadge value={agent.health} />
                  </div>
                  <div className={styles.agentMetrics}>
                    <span>内存 {formatBytes(agent.memoryBytes)}</span>
                    <span>CPU {formatPercent(agent.cpuPercent)}</span>
                    <span>时延 {agent.adminLatencyMs ?? "—"}ms</span>
                  </div>
                  <AgentDataManifestView manifest={agent.dataManifest} />
                  {/* 资源占用用图看趋势，数值就在上面那行里（图上不重复标数）。 */}
                  <AgentResourceTrend
                    history={agentHistoriesData?.[agent.agentId]?.data}
                  />
                  {/* 卡片的唯一操作位：内容看完了再决定要不要进去。
                      放在头部会与「在线/健康」徽标混成一个视觉层次。 */}
                  <div className={styles.agentFooter}>
                    <span className={styles.agentLastSeen}>
                      最后上报 {formatRelativeTime(agent.lastSeenAt)}
                    </span>
                    <Link
                      to={agentDetailPath(gatewayId, agent.agentId, tenantId)}
                      className={styles.agentDetailLink}
                    >
                      详情 →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* 业务身份绑定：运行中的网关只从这个页面进来（列表点进去就是 /gateways/:id），
          所以绑客户必须在这里可见 —— 只在「接入材料」页有等于没有。 */}
      {gateway && tab === "binding" ? (
        <section className={styles.section}>
          <GatewayCustomerBindPanel
            gatewayId={gateway.gatewayId}
            current={{
              customerId: instance?.customerId,
              status: instance?.bindingStatus,
              revision: instance?.bindingRevision,
              wpInsId: instance?.wpInsId,
              wpInsIdReleasedAt: instance?.wpInsIdReleasedAt,
              wpInsIdReleasedBy: instance?.wpInsIdReleasedBy,
              archivedAt: instance?.archivedAt,
              appliedRevision: instance?.bindingAppliedRevision,
              appliedAt: instance?.bindingAppliedAt,
              lastError: instance?.bindingLastError,
              reportedTenantId: instance?.reportedTenantId,
            }}
          />
        </section>
      ) : null}

      {gateway && tab === "runtime" ? (
        <section className={styles.section}>
          <GatewayOpsPanel
            gatewayId={gateway.gatewayId}
            consoleDisabledReason={consoleUnavailableReason}
          />
        </section>
      ) : null}

      {gateway && tab === "upgrade" ? (
        <section className={styles.section}>
          <GatewayManualUpgradePanel
            gatewayId={gateway.gatewayId}
            gatewayStatus={gateway.status}
          />
        </section>
      ) : null}

      {/*
        这台页面只有**已上报**的网关才进得来（状态接口对「从未上报」回 404，`gateway` 就不会有值），
        也就是**已经接入成功**的网关 —— 所以这里不再铺「安装代码 / 接入券」：那两样是给
        **还没接入**的机器（或重装）用的。以前这里是一整张卡片讲「不需要安装材料」，占掉半屏却什么
        也没提供（现场反馈「这个展示也有问题」）—— 现在收成一行提示，只留「接入材料」这个入口。
      */}
      {gateway && tab === "overview" ? (
        <p className={styles.installedNote}>
          <span className={styles.installedIcon} aria-hidden="true">
            ✓
          </span>
          这台节点已完成接入并在上报（上面的状态就是它自己报的）。脚本安装命令与一次性接入券只在
          <strong>重新安装</strong>时才用得到：
          <Link
            className={styles.installedLink}
            to={`/instance/${encodeURIComponent(gateway.gatewayId)}`}
          >
            接入材料（打开会轮换接入券，旧券立即作废）
            <span aria-hidden="true"> →</span>
          </Link>
        </p>
      ) : null}

      {tab === "overview" ? (
        <>
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>生命周期过程</div>
              <span className={styles.sectionMeta}>
                {lifecycle.length} 次转变
              </span>
            </div>
            {chain.length === 0 ? (
              <div className={styles.empty}>尚无生命周期记录。</div>
            ) : (
              /*
            状态迁移的经典表达：**节点是状态、不是转变记录**，**横向**排开（从左到右就是时间顺序）。
            每个状态一列：圆点在一条横轨上，下面状态名，再下面「什么时候到这个状态」；末列是当前态。
          */
              <ol
                className={styles.chain}
                style={{ "--steps": chain.length } as React.CSSProperties}
              >
                {chain.map((step, index) => {
                  const isCurrent = index === chain.length - 1;
                  return (
                    <li
                      key={`${step.state ?? "created"}-${index}`}
                      className={
                        isCurrent
                          ? `${styles.chainStep} ${styles.chainStepCurrent}`
                          : styles.chainStep
                      }
                    >
                      <span
                        className={styles.chainDot}
                        data-tone={lifecycleTone(step.state ?? "")}
                        aria-hidden="true"
                      />
                      <span className={styles.chainLabel}>
                        {step.label}
                        {isCurrent ? (
                          <span className={styles.chainNow}>当前</span>
                        ) : null}
                      </span>
                      <span className={styles.chainTime}>
                        {step.arrivedAt
                          ? formatRelativeTime(step.arrivedAt)
                          : "—"}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </>
      ) : null}
    </PageShell>
  );
}

interface ChainStep {
  /** 生命周期状态；`null` = 创建（还没进入任何状态）。 */
  state: string | null;
  label: string;
  /** 进入该状态的时刻；创建那一格没有（它是第一个转变的 from）。 */
  arrivedAt: string | null;
}

/**
 * 把「一次转变一条」的记录折成**状态链**：每个状态一个节点，相邻重复的状态合并。
 *
 * 为什么不是逐条列出转变：`A → B` 与 `B → C` 两条记录会让 B 出现两次，读起来像流水账；
 * 状态迁移的经典画法是**状态是节点、转变是边**，这里按时间顺序把走过的状态串成一条链，
 * 每个节点标「什么时候到这个状态」，最后一个节点就是当前态。
 */
function lifecycleChain(events: LifecycleEvent[]): ChainStep[] {
  const steps: ChainStep[] = [];
  for (const event of events) {
    if (steps.length === 0) {
      steps.push({
        state: event.fromState,
        label: event.fromState ? lifecycleLabel(event.fromState) : "创建实例",
        // 第一条转变的 from 就是「创建」：实例是那一刻建的，时间用它，别显示成缺失。
        arrivedAt: event.at,
      });
    }
    steps.push({
      state: event.toState,
      label: lifecycleLabel(event.toState),
      arrivedAt: event.at,
    });
  }
  // 相邻同状态（例如某次转变的 from 与上一次的 to 相同以外的重复）只留最后一个。
  return steps.filter(
    (step, index) =>
      index === steps.length - 1 || step.state !== steps[index + 1].state,
  );
}

/**
 * 「有效」= 可达 × 健康（文档 `docs/design/gateway-instance-states.md` §3.6）。
 *
 * 在线才谈「当前」；离线只报「上次」。两个反例：离线三天的 `healthy` 不是「现在有效」；
 * `unknown` 也不是「异常」——它是「还没数据」，处置方向相反。
 */
function EffectivenessBadge({ value }: { value: Effectiveness }) {
  if (value.kind === "unknown") {
    return (
      <Badge tone="gray">
        {value.reason === "never_reported" ? "未上报" : "有效性未知"}
      </Badge>
    );
  }
  const stale = value.kind === "stale";
  if (value.health === "healthy") {
    return (
      <Badge tone={stale ? "gray" : "green"}>
        {stale ? "上次健康" : "有效"}
      </Badge>
    );
  }
  if (value.health === "degraded") {
    return <Badge tone="amber">{stale ? "上次降级" : "降级"}</Badge>;
  }
  if (value.health === "unhealthy") {
    return <Badge tone="red">{stale ? "上次异常" : "异常"}</Badge>;
  }
  return <Badge tone="gray">{stale ? "上次健康未知" : "健康未知"}</Badge>;
}

/** 一项「标签 + 值」；`primary` 用于最该被一眼看到的两个指标（在线率、Agent 在线数）。 */
function Metric({
  label,
  primary = false,
  children,
}: {
  label: string;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.metric}>
      <div className={styles.metricLabel}>{label}</div>
      <div
        className={
          primary
            ? `${styles.metricValue} ${styles.metricValuePrimary}`
            : styles.metricValue
        }
      >
        {children}
      </div>
    </div>
  );
}
