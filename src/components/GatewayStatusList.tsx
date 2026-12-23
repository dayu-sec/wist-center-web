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

  const isQuarantined = (gateway: GatewayStatusView) =>
    quarantinedIds?.has(gateway.gatewayId) ?? false;
  // 隔离的网关先分出去：它们仍可见（不隐藏），但不能被下发，混在正常机队里
  // 会把需要盯的网关淹没。正常列表保持原顺序，隔离区单独成块。
  const activeItems = items.filter((gateway) => !isQuarantined(gateway));
  const quarantinedItems = items.filter(isQuarantined);

  const renderCard = (gateway: GatewayStatusView) => (
    <GatewayStatusCard
      key={gateway.gatewayId}
      gateway={gateway}
      uptime={uptimes?.[gateway.gatewayId]}
      history={histories?.[gateway.gatewayId]?.data}
      historySource={histories?.[gateway.gatewayId]?.source}
      historyLoading={historyLoading}
      quarantined={isQuarantined(gateway)}
    />
  );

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
        </div>
        <div className={styles.headerMeta}>
          {quarantinedItems.length > 0 ? (
            <a
              className={styles.quarantineCount}
              href="#gateway-quarantined-list"
              title="跳到已隔离网关"
            >
              {quarantinedItems.length} 台已隔离
            </a>
          ) : null}
          <span className={styles.count}>{activeItems.length} 个网关</span>
        </div>
      </div>
      {activeItems.length > 0 ? (
        <div className={styles.grid}>{activeItems.map(renderCard)}</div>
      ) : (
        <div className={styles.emptyInline}>
          当前没有未隔离的网关。
        </div>
      )}
      {quarantinedItems.length > 0 ? (
        <section
          id="gateway-quarantined-list"
          className={styles.quarantinedSection}
          aria-labelledby="gateway-quarantined-list-title"
        >
          <div className={styles.header}>
            <div>
              <h2
                id="gateway-quarantined-list-title"
                className={`${styles.title} ${styles.quarantineTitle}`}
              >
                已隔离网关
              </h2>
              <p className={styles.subtitle}>
                中心不再向这些网关下发发布计划 / 命令；只保留状态观测，解除隔离后回到上方列表。
              </p>
            </div>
            <div className={styles.headerMeta}>
              <span className={styles.quarantineCount}>
                {quarantinedItems.length} 台
              </span>
            </div>
          </div>
          <div className={styles.grid}>
            {quarantinedItems.map(renderCard)}
          </div>
        </section>
      ) : null}
    </section>
  );
}
