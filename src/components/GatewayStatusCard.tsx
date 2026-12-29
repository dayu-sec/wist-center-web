import { Link } from "react-router-dom";
import type {
  GatewayHistory,
  GatewayStatusView,
  LighthouseNodeView,
} from "../api";
import { formatBytes, formatPercent, Badge } from "./ui";
import { GatewayHealthBadge } from "./GatewayHealthBadge";
import { GatewayHistoryChart } from "./GatewayHistoryChart";
import { GatewayInstanceText } from "./GatewayInstanceText";
import { GatewayLastSeenAtText } from "./GatewayLastSeenAtText";
import { GatewayOnlineStatusBadge } from "./GatewayOnlineStatusBadge";
import { GatewayVersionText } from "./GatewayVersionText";
import { isLighthouseNode, nodeTypeLabel } from "./nodeRole";
import styles from "./GatewayStatusCard.module.css";

/** 展示单个网关的关键状态，并提供进入网关详情页的完整点击区域。 */
export function GatewayStatusCard({
  gateway,
  uptime,
  history,
  historySource,
  historyLoading,
  quarantined = false,
  lighthouse,
  href,
  wide = false,
}: {
  gateway: GatewayStatusView;
  /** 卡片点击目标（缺省为平台 `/gateways/:id`；客户视图传入带租户的详情路径）。 */
  href?: string;
  /** 宽卡片布局：指标条与趋势横向并排，适合客户视图这类节点数不多的单列列表。 */
  wide?: boolean;
  uptime?: number | null;
  history?: GatewayHistory | null;
  historySource?: "real" | "example";
  historyLoading?: boolean;
  /** 已隔离（实例视图 join 而来）：仍在视野里，但中心不会向它下发。 */
  quarantined?: boolean;
  /**
   * 已注册灯塔节点记录（按 gateway_id 关联）。
   * `undefined` = 灯塔列表未取到 / 加载中 → 保留旧的产品类型标签。
   */
  lighthouse?: LighthouseNodeView | null;
}) {
  const isOffline = gateway.status === "offline";
  const stale =
    Date.now() - new Date(gateway.lastSeenAt).getTime() > 5 * 60_000;
  const uptimeText =
    uptime === null || uptime === undefined
      ? "—"
      : `${(uptime * 100).toFixed(1)}%`;
  const uptimeLow = uptime !== null && uptime !== undefined && uptime < 0.9;
  const typeLabel =
    lighthouse === undefined ? "WarpGateWay" : nodeTypeLabel(lighthouse);

  return (
    <article
      className={`${styles.card} ${wide ? styles.cardWide : ""} ${
        isOffline ? styles.offlineCard : ""
      } ${quarantined ? styles.quarantineCard : ""}`}
    >
      <Link
        to={href ?? `/gateways/${encodeURIComponent(gateway.gatewayId)}`}
        className={styles.cardLink}
        aria-label={`查看节点 ${gateway.gatewayId} 详情`}
      >
        <div className={styles.top}>
          <div className={styles.heading}>
            <div
              className={`${styles.gatewayType} ${
                isLighthouseNode(lighthouse)
                  ? styles.gatewayTypeLighthouse
                  : ""
              }`}
            >
              {typeLabel}
            </div>
            <div className={styles.gatewayId}>
              {gateway.gatewayId}
              <span className={styles.openHint} aria-hidden="true">
                ↗
              </span>
            </div>
            <GatewayInstanceText value={gateway.instanceId} />
          </div>
          <div className={styles.statusGroup}>
            {quarantined ? (
              <span title="中心不会向它下发发布计划 / 命令">
                <Badge tone="amber">已隔离</Badge>
              </span>
            ) : null}
            {gateway.health === "unknown" ? null : (
              <GatewayHealthBadge value={gateway.health} />
            )}
            <GatewayOnlineStatusBadge value={gateway.status} />
          </div>
        </div>
        <div className={styles.details}>
          <div className={styles.item}>
            <div className={styles.label}>在线率（1h）</div>
            <div
              className={`${styles.uptimeValue} ${uptimeLow ? styles.uptimeLow : ""}`}
            >
              {uptimeText}
            </div>
          </div>
          <div className={styles.item}>
            <div className={styles.label}>内存</div>
            <div>{formatBytes(gateway.memoryBytes)}</div>
          </div>
          <div className={styles.item}>
            <div className={styles.label}>CPU</div>
            <div>{formatPercent(gateway.cpuPercent)}</div>
          </div>
          <div className={styles.item}>
            <div className={styles.label}>版本</div>
            <GatewayVersionText value={gateway.version} />
          </div>
          <div className={styles.item}>
            <div className={styles.label}>最后上报</div>
            <div className={stale ? styles.staleValue : undefined}>
              <GatewayLastSeenAtText value={gateway.lastSeenAt} />
            </div>
            {stale ? (
              <div className={styles.staleHint}>长时间未上报</div>
            ) : null}
          </div>
          {/* 域名放最后：它要占一整行，放中间会把后面的「最后上报」挤到新一行，网格里出两个空洞。 */}
          <div className={`${styles.item} ${styles.itemUrl}`}>
            <div className={styles.label}>域名</div>
            <div title={gateway.publicBaseUrl ?? undefined}>
              {gateway.publicBaseUrl ?? "—"}
            </div>
          </div>
        </div>
        <div className={styles.chartSlot}>
          <GatewayHistoryChart
            history={history}
            source={historySource}
            loading={historyLoading}
            compact
            title="最近 1 小时趋势"
          />
        </div>
      </Link>
    </article>
  );
}
