import type { ExampleResult, GatewayHistory, GatewayStatusView } from "../api";
import { GatewayStatusCard } from "./GatewayStatusCard";
import { LoadingDots } from "./ui";
import styles from "./GatewayStatusList.module.css";

/** 根据查询状态渲染网关卡片集合及对应的加载、空数据状态。 */
export function GatewayStatusList({
  items,
  uptimes,
  histories,
  historyLoading,
  loading,
  quarantinedIds,
}: {
  items?: GatewayStatusView[];
  uptimes?: Record<string, number | null>;
  histories?: Record<string, ExampleResult<GatewayHistory>>;
  historyLoading?: boolean;
  loading?: boolean;
  /**
   * 已隔离的网关（由实例视图 join 而来）。
   *
   * 状态视图用的是外部 crate 的 `GatewayRuntimeStatus`，不带隔离字段；但态势页需要让人
   * 一眼看出「这台现在不会被下发」，所以在页面层多拉一份实例列表做交集。
   */
  quarantinedIds?: ReadonlySet<string>;
}) {
  if (loading && (!items || items.length === 0)) {
    return (
      <div className={styles.wrapper}>
        <LoadingDots />
      </div>
    );
  }

  if (!items || items.length === 0) {
    return (
      <div className={styles.empty}>
        <div className={styles.emptyTitle}>暂无网关</div>
        <div className={styles.emptyHint}>
          尚未有任何 WarpGateWay 实例上报状态。
        </div>
      </div>
    );
  }

  const quarantinedCount = items.filter((gateway) =>
    quarantinedIds?.has(gateway.gatewayId),
  ).length;

  return (
    <section
      className={styles.section}
      aria-labelledby="gateway-status-list-title"
    >
      <div className={styles.header}>
        <div>
          <h2 id="gateway-status-list-title" className={styles.title}>
            网关运行状态
          </h2>
          <p className={styles.subtitle}>
            选择网关查看实例与 Agent 的详细运行信息
          </p>
        </div>
        <div className={styles.headerMeta}>
          {quarantinedCount > 0 ? (
            <span className={styles.quarantineCount}>
              {quarantinedCount} 台已隔离
            </span>
          ) : null}
          <span className={styles.count}>{items.length} 个网关</span>
        </div>
      </div>
      <div className={styles.grid}>
        {items.map((gateway) => (
          <GatewayStatusCard
            key={gateway.gatewayId}
            gateway={gateway}
            uptime={uptimes?.[gateway.gatewayId]}
            history={histories?.[gateway.gatewayId]?.data}
            historySource={histories?.[gateway.gatewayId]?.source}
            historyLoading={historyLoading}
            quarantined={quarantinedIds?.has(gateway.gatewayId) ?? false}
          />
        ))}
      </div>
    </section>
  );
}
