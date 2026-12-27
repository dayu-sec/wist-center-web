import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ApiError,
  type GatewayInstance,
  type GatewayStatusView,
  type LighthouseNodeView,
} from "../api";
import {
  useGatewayInstances,
  useGatewayStatusView,
  useLighthouseNodes,
  useSetGatewayArchived,
  useSetGatewayQuarantined,
} from "../hooks";
import {
  Badge,
  ErrorBanner,
  bindingStatusLabel,
  formatRelativeTime,
  lifecycleLabel,
  lifecycleTone,
  LoadingDots,
} from "./ui";
import { ExampleDataTag } from "./GatewayStatusOverviewMetrics";
import { GatewayReachabilityBadge } from "./GatewayReachabilityBadge";
import { reachabilityOf } from "./gatewayReachability";
import { NodeRoleTabs, type NodeRoleFilter } from "./NodeRoleTabs";
import { isLighthouseNode, lighthouseMapByGateway, nodeTypeLabel } from "./nodeRole";
import styles from "./GatewayInstanceList.module.css";

/**
 * 一行实例 + 它的**实时**网关状态。`runtime` 是三态：
 *
 * - `undefined`：拿不到可信的实时状态（status 视图本身是示例数据）—— 退回只展示生命周期；
 * - `null`：status 视图里没有这台网关（从未上报过）；
 * - 有值：以网关上报的 `status`（online / offline）为准。
 *
 * 生命周期（`lifecycle_state`）说明「接入流程走到哪一步」，是**历史事实**；
 * 网关是否在线要看上报，两者会不一致 —— 已接入的网关同样可能掉线。
 */
interface InstanceRow {
  instance: GatewayInstance;
  runtime: GatewayStatusView | null | undefined;
  /** 灯塔节点记录（按 gateway_id 关联）；`undefined` = 灯塔列表未取到。 */
  lighthouse?: LighthouseNodeView | null;
}

/** 实时状态徽标：在线 / 离线 / 无上报。 */
/** 归档失败的一句话原因（在线网关中心会拒，说清「怎么办」比说「失败了」有用）。 */
function archiveErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409)
      return "这台节点还在线（HTTP 409）：要把它收起来，先在节点上停掉（停掉后上报会转为离线），再归档。";
    if (error.status === 404)
      return "这台节点已不在中心（HTTP 404）：刷新页面看看。";
    return `归档失败（HTTP ${error.status}），请检查中心日志。`;
  }
  return "归档失败：响应不符合当前契约，请检查中心与前端版本。";
}

/** 按接入阶段展示实例，避免 Center 接入材料与运行监控入口混在同一序列中。 */
function InstanceGroup({
  id,
  title,
  rows,
  emptyText,
  archivePending,
  quarantinePending,
  archivable = false,
  onArchive,
  onQuarantine,
}: {
  id: string;
  title: string;
  rows: InstanceRow[];
  emptyText: string;
  archivePending: boolean;
  quarantinePending: boolean;
  /** 这一组是否给「归档」入口（只有「已接入实例」给：待接入还没跑起来，先别收）。 */
  archivable?: boolean;
  /** 归档 / 取消归档（方向由该行是否已归档决定）。 */
  onArchive?: (row: InstanceRow) => void;
  /** 隔离 / 解除隔离（任何状态的网关都能被隔离：闸门与接入进度正交）。 */
  onQuarantine?: (row: InstanceRow) => void;
}) {
  /**
   * 隔离只是「别再下发」，但误点的代价不小（之后所有计划 / 命令都会被拒）。
   * 所以初始态是一次性按钮，隔离走两步：先点「隔离」→ 再点「确认隔离」。
   * 解除隔离是恢复正常，不需要复核，直接生效。
   */
  const [confirmingQuarantine, setConfirmingQuarantine] = useState<
    string | null
  >(null);
  return (
    <section className={styles.group} aria-labelledby={id}>
      <header className={styles.groupHeader}>
        <div>
          <h3 id={id} className={styles.groupTitle}>
            {title}
          </h3>
        </div>
        <span className={styles.groupCount}>{rows.length}</span>
      </header>
      {rows.length === 0 ? (
        <div className={styles.empty}>{emptyText}</div>
      ) : (
        <div className={styles.list}>
          {rows.map((row) => {
            const { instance, runtime, lighthouse } = row;
            const typeLabel =
              lighthouse === undefined ? "WarpGateWay" : nodeTypeLabel(lighthouse);
            const running = instance.lifecycleState === "Linked";
            const archived = Boolean(instance.archivedAt);
            // 可达性三值：优先服务端 `reachability`（能区分「从未上报」与「掉线」）。
            const reachability = reachabilityOf(instance, runtime);
            // 最后上报时刻：原始证据优先，老中心退回状态视图。
            const lastSeenAt =
              instance.lastSeenAt ?? runtime?.lastSeenAt ?? null;
            // 已接入但没在上报（离线 / 从未上报）时，把最后上报时间摆出来便于定位。
            const lostContact =
              running &&
              !archived &&
              (reachability === "offline" || reachability === "never_reported");
            // 归档只对**离线**的已接入实例开放：在线的不该被藏起来（中心同样会拒）。
            // 可达性判不了（示例数据）时不给这个入口 —— 宁可少一个按钮，也不给一个必然 409 的。
            const offline = reachability === "offline";
            const canArchive = archivable && running && offline && !archived;
            const quarantined = Boolean(instance.quarantinedAt);
            return (
              <article
                key={instance.gatewayId}
                className={styles.item}
                data-state={instance.lifecycleState}
                data-archived={archived ? "true" : undefined}
                data-quarantined={quarantined ? "true" : undefined}
                data-runtime={running ? reachability : "n/a"}
              >
                <Link
                  to={
                    running
                      ? `/gateways/${encodeURIComponent(instance.gatewayId)}`
                      : `/instance/${encodeURIComponent(instance.gatewayId)}`
                  }
                  className={styles.itemLink}
                >
                  <div className={styles.itemMain}>
                    <div
                      className={`${styles.gatewayType} ${
                        isLighthouseNode(lighthouse)
                          ? styles.gatewayTypeLighthouse
                          : ""
                      }`}
                    >
                      {typeLabel}
                    </div>
                    <div className={styles.gatewayId}>{instance.gatewayId}</div>
                    <div className={styles.instanceId}>
                      {instance.instanceId || "未上报实例"}
                    </div>
                    {instance.customerId ? (
                      <div
                        className={
                          instance.bindingStatus === "drift" && !archived
                            ? styles.bindingAlert
                            : styles.binding
                        }
                      >
                        客户 {instance.customerId} ·{" "}
                        {bindingStatusLabel(instance.bindingStatus)}
                      </div>
                    ) : null}
                    {lostContact ? (
                      <div className={styles.lastSeen}>
                        {reachability === "never_reported" || !lastSeenAt
                          ? "节点尚未上报过状态"
                          : `最后上报 ${formatRelativeTime(lastSeenAt)}`}
                      </div>
                    ) : null}
                    {/* 隔离/归档的「已…」交给徽标；这里只放徽标装不下的信息（原因 / 时间）。 */}
                    {quarantined && instance.quarantineReason ? (
                      <div className={styles.quarantineHint}>
                        隔离原因：{instance.quarantineReason}
                      </div>
                    ) : null}
                    {archived ? (
                      <div className={styles.archivedHint}>
                        {instance.archivedAt
                          ? `归档于 ${formatRelativeTime(instance.archivedAt)}`
                          : "已归档"}
                      </div>
                    ) : null}
                  </div>
                  <div className={styles.itemAside}>
                    {/* 可达性是主状态，永远占第一行；隔离/归档是叠加标记，排在后面。 */}
                    {archived ? (
                      <Badge tone="gray">已归档</Badge>
                    ) : running && reachability !== "unknown" ? (
                      <GatewayReachabilityBadge value={reachability} />
                    ) : (
                      <Badge tone={lifecycleTone(instance.lifecycleState)}>
                        {lifecycleLabel(instance.lifecycleState)}
                      </Badge>
                    )}
                    {quarantined ? <Badge tone="amber">已隔离</Badge> : null}
                    {instance.bindingStatus === "drift" && !archived ? (
                      <Badge tone="red">身份漂移</Badge>
                    ) : null}
                    <span className={styles.actionLabel}>
                      {running ? "运行详情 →" : "接入材料 →"}
                    </span>
                  </div>
                </Link>
                {/* 动作必须在 `<a>` 外面（按钮嵌在链接里是非法结构，会顺手导航）；
                    放进卡片底栏而不是卡片右侧：否则按钮宽度会把每张卡片挤成不等宽。 */}
                <div className={styles.itemActions}>
                  {archivable && (canArchive || archived) ? (
                    <button
                      type="button"
                      className={styles.actionButton}
                      disabled={archivePending}
                      onClick={() => onArchive?.(row)}
                      title={
                        archived
                          ? "取消归档：让它回到默认视图"
                          : "归档这台离线的节点：默认视图不再显示它（状态与历史保留，可随时恢复）"
                      }
                    >
                      {archived ? "取消归档" : "归档"}
                    </button>
                  ) : null}
                  {quarantined ? (
                    <button
                      type="button"
                      className={styles.actionButton}
                      disabled={quarantinePending}
                      onClick={() => onQuarantine?.(row)}
                      title="解除隔离：之后它又能被选成下发目标"
                    >
                      解除隔离
                    </button>
                  ) : confirmingQuarantine === instance.gatewayId ? (
                    <>
                      <button
                        type="button"
                        className={`${styles.actionButton} ${styles.actionWarn}`}
                        disabled={quarantinePending}
                        onClick={() => {
                          onQuarantine?.(row);
                          setConfirmingQuarantine(null);
                        }}
                        title="确认后中心立即不再向它下发发布计划 / 命令"
                      >
                        确认隔离
                      </button>
                      <button
                        type="button"
                        className={styles.actionButton}
                        onClick={() => setConfirmingQuarantine(null)}
                      >
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={styles.actionButton}
                      disabled={quarantinePending}
                      onClick={() =>
                        setConfirmingQuarantine(instance.gatewayId)
                      }
                      title="隔离这台节点：中心不再向它下发发布计划 / 命令（状态上报与页面查看照常）"
                    >
                      隔离
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** 网关实例总览：加载一次实例数据，并将接入中与运行中实例分区呈现。 */
export function GatewayInstanceList() {
  // 归档默认隐藏（中心侧过滤）；勾上这个开关才把它们取回来 —— 要恢复时从这里进去。
  const [showArchived, setShowArchived] = useState(false);
  const [roleFilter, setRoleFilter] = useState<NodeRoleFilter>("all");
  const { data, error, isLoading } = useGatewayInstances(showArchived);
  const { data: statusView } = useGatewayStatusView(showArchived);
  const { data: lighthouseNodes } = useLighthouseNodes();
  const lighthouses = useMemo(
    () => lighthouseMapByGateway(lighthouseNodes),
    [lighthouseNodes],
  );
  const archive = useSetGatewayArchived();
  const quarantine = useSetGatewayQuarantined();
  const instances = data?.data ?? [];

  // 只有 real 的 status 视图才可信：示例状态一律不当作在线/离线，否则又会显示假状态。
  const runtimeByGateway =
    statusView?.source === "real"
      ? new Map(statusView.data.map((status) => [status.gatewayId, status]))
      : null;
  const runtimeOf = (
    instance: GatewayInstance,
  ): GatewayStatusView | null | undefined =>
    runtimeByGateway === null
      ? undefined
      : (runtimeByGateway.get(instance.gatewayId) ?? null);

  const toRow = (instance: GatewayInstance): InstanceRow => ({
    instance,
    runtime: runtimeOf(instance),
    lighthouse: lighthouses
      ? (lighthouses.get(instance.gatewayId) ?? null)
      : undefined,
  });
  const isLighthouseInstance = (instance: GatewayInstance) =>
    isLighthouseNode(
      lighthouses ? (lighthouses.get(instance.gatewayId) ?? null) : undefined,
    );
  const lighthouseCount = instances.filter(isLighthouseInstance).length;
  const roleCounts = {
    all: instances.length,
    gateway: instances.length - lighthouseCount,
    lighthouse: lighthouseCount,
  };
  const matchesRole = (instance: GatewayInstance) =>
    roleFilter === "all" ||
    (roleFilter === "lighthouse") === isLighthouseInstance(instance);
  const onboardingRows = instances
    .filter(
      (instance) =>
        instance.lifecycleState !== "Linked" && matchesRole(instance),
    )
    .map(toRow);
  const runningRows = instances
    .filter(
      (instance) =>
        instance.lifecycleState === "Linked" && matchesRole(instance),
    )
    .map(toRow);
  const archivedCount = instances.filter((instance) =>
    Boolean(instance.archivedAt),
  ).length;
  // 隔离的不隐藏（它与归档正交）：单独给一个计数，不埋进卡片里。
  const quarantinedCount = instances.filter((instance) =>
    Boolean(instance.quarantinedAt),
  ).length;
  // 已接入却在掉线（或从未上报）的数量：实时状态不可信时不统计，避免误导；**已归档的不算** ——
  // 那些是被有意收起来的，另有「已归档」计数。
  const offlineCount =
    runtimeByGateway === null
      ? 0
      : runningRows.filter(
          ({ instance, runtime }) =>
            !instance.archivedAt && (!runtime || runtime.status !== "online"),
        ).length;

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <div className={styles.headerLead}>
          <h2 className={styles.title}>实例总览</h2>
          <NodeRoleTabs
            value={roleFilter}
            onChange={setRoleFilter}
            counts={roleCounts}
          />
        </div>
        <div className={styles.summary} role="group" aria-label="实例数量统计">
          <span className={styles.summaryItem}>
            <strong>{onboardingRows.length}</strong> 待接入
          </span>
          <span className={styles.summaryItem}>
            <strong>{runningRows.length}</strong> 已接入
          </span>
          {offlineCount > 0 ? (
            <span
              className={`${styles.summaryItem} ${styles.summaryItemAlert}`}
            >
              <strong>{offlineCount}</strong> 离线
            </span>
          ) : null}
          {archivedCount > 0 ? (
            <span className={styles.summaryItem}>
              <strong>{archivedCount}</strong> 已归档
            </span>
          ) : null}
          {quarantinedCount > 0 ? (
            <span className={`${styles.summaryItem} ${styles.summaryItemWarn}`}>
              <strong>{quarantinedCount}</strong> 已隔离
            </span>
          ) : null}
          <label className={styles.archivedToggle}>
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
            />
            显示已归档
          </label>
        </div>
      </div>

      <ExampleDataTag source={data?.source} />

      {archive.error ? (
        <div className={styles.feedback}>
          <ErrorBanner>{archiveErrorMessage(archive.error)}</ErrorBanner>
        </div>
      ) : null}

      {quarantine.error ? (
        <div className={styles.feedback}>
          <ErrorBanner>隔离变更失败：{String(quarantine.error)}</ErrorBanner>
        </div>
      ) : null}

      {isLoading && instances.length === 0 ? (
        <div className={styles.feedback}>
          <LoadingDots />
        </div>
      ) : null}
      {error ? (
        <div className={styles.feedback}>
          <ErrorBanner>实例列表加载失败：{String(error)}</ErrorBanner>
        </div>
      ) : null}

      {!isLoading && !error ? (
        <div className={styles.groups}>
          <InstanceGroup
            id="gateway-onboarding-title"
            title="待接入实例"
            rows={onboardingRows}
            emptyText={
              roleFilter === "all"
                ? "当前没有待接入实例。"
                : "当前没有符合条件的待接入实例。"
            }
            archivePending={archive.isPending}
            quarantinePending={quarantine.isPending}
            onQuarantine={({ instance }) =>
              quarantine.mutate({
                gatewayId: instance.gatewayId,
                quarantined: !instance.quarantinedAt,
              })
            }
          />
          <InstanceGroup
            id="gateway-running-title"
            title="已接入实例"
            rows={runningRows}
            emptyText={
              roleFilter === "all"
                ? "当前没有已接入实例。"
                : "当前没有符合条件的已接入实例。"
            }
            archivePending={archive.isPending}
            quarantinePending={quarantine.isPending}
            onQuarantine={({ instance }) =>
              quarantine.mutate({
                gatewayId: instance.gatewayId,
                quarantined: !instance.quarantinedAt,
              })
            }
            onArchive={({ instance }) =>
              archive.mutate({
                gatewayId: instance.gatewayId,
                archived: !instance.archivedAt,
              })
            }
            archivable
          />
        </div>
      ) : null}
    </section>
  );
}
