import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { isRateLimitedError } from "../api";
import {
  customerGatewayPath,
  findCustomer,
  filterByCustomer,
} from "../customerScope";
import {
  useCustomers,
  useGatewayHistories,
  useGatewayInstances,
  useGatewayStatusView,
  useGatewayUptimes,
  useLighthouseNodes,
} from "../hooks";
import { ErrorBanner, LoadingDots, MetricCard, PageShell } from "./ui";
import { ExampleDataTag } from "./GatewayStatusOverviewMetrics";
import { GatewayStatusList } from "./GatewayStatusList";
import { lighthouseMapByGateway } from "./nodeRole";
import styles from "./CustomerScopePages.module.css";

const EMPTY_IDS: string[] = [];

/** 客户节点：当前客户绑定的网关节点（由客户-网关绑定确定），复用中心节点态势卡片。 */
export function CustomerNodesPage() {
  const { tenantId = "" } = useParams();
  const {
    data: customers,
    isPending: customersPending,
    isError: customersIsError,
    error: customersError,
  } = useCustomers();
  const customer = findCustomer(customers, tenantId);
  // 客户轮询每 30s 会返回新对象；按绑定列表内容稳定数组引用，避免下游按网关列表轮询的
  // 查询（在线率 / 历史）因数组换引用而重复发请求。
  const gatewayIdsKey = customer?.gatewayIds.join("\u0000") ?? "";
  const gatewayIds = useMemo(
    () => (gatewayIdsKey ? gatewayIdsKey.split("\u0000") : EMPTY_IDS),
    [gatewayIdsKey],
  );

  const {
    data: statusData,
    isLoading: statusLoading,
    isError: statusIsError,
    error: statusError,
  } = useGatewayStatusView();
  const statusItems = useMemo(
    () => filterByCustomer(statusData?.data, gatewayIds),
    [statusData, gatewayIds],
  );
  const nodeIds = useMemo(
    () => statusItems.map((gateway) => gateway.gatewayId),
    [statusItems],
  );

  const { data: uptimesData } = useGatewayUptimes(nodeIds);
  const { data: historiesData, isLoading: isHistoriesLoading } =
    useGatewayHistories(nodeIds);
  const { data: instancesData } = useGatewayInstances(true);
  const { data: lighthouseNodes } = useLighthouseNodes();

  const lighthouses = useMemo(
    () => lighthouseMapByGateway(lighthouseNodes),
    [lighthouseNodes],
  );
  const quarantinedIds = useMemo(
    () =>
      new Set(
        filterByCustomer(instancesData?.data, gatewayIds)
          .filter((instance) => instance.quarantinedAt)
          .map((instance) => instance.gatewayId),
      ),
    [instancesData, gatewayIds],
  );

  const uptimes = uptimesData ?? {};
  const averageUptime = useMemo(() => {
    const values = Object.values(uptimes).filter(
      (value): value is number => typeof value === "number",
    );
    if (values.length === 0) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }, [uptimes]);

  const onlineCount = statusItems.filter(
    (gateway) => gateway.status === "online",
  ).length;
  const offlineCount = statusItems.length - onlineCount;
  const abnormalCount = statusItems.filter(
    (gateway) =>
      gateway.health === "degraded" || gateway.health === "unhealthy",
  ).length;
  const externalCount = customer?.externalAddresses.length ?? 0;
  const averageUptimeText =
    averageUptime === null ? "—" : `${(averageUptime * 100).toFixed(1)}%`;

  return (
    <PageShell
      title="客户节点"
      summary="当前客户绑定的网关节点及其运行状态；状态、在线率与趋势与平台节点态势同源，点击卡片可进入节点详情。"
    >
      {customersIsError ? (
        <ErrorBanner>
          客户列表读取失败：{String(customersError)}（会自动重试）
        </ErrorBanner>
      ) : null}
      {statusIsError ? (
        isRateLimitedError(statusError) ? (
          <ErrorBanner>访问过于频繁，请稍候重试。</ErrorBanner>
        ) : (
          <ErrorBanner>
            无法连接 WistCenter 管理服务，请确认后端已启动。
          </ErrorBanner>
        )
      ) : null}

      {customersPending && !customer ? (
        <div className={styles.state}>
          <LoadingDots />
        </div>
      ) : null}

      {!customersPending && !customersIsError && !customer ? (
        <section className={styles.content}>
          <div className={styles.empty}>
            未找到客户 <strong>{tenantId}</strong>
            ：该客户可能已解绑或不在客户目录中。请重新选择客户，或回到平台「客户列表」查看全局。
          </div>
          <div>
            <Link className={styles.link} to="/customers">
              返回平台客户列表 →
            </Link>
          </div>
        </section>
      ) : null}

      {customer ? (
        <>
          <section className={styles.summarySection}>
            <div className={styles.summaryGrid}>
              <MetricCard
                label="绑定节点"
                value={customer.gatewayIds.length}
                tone="accent"
              />
              <MetricCard
                label="状态上报"
                value={statusItems.length}
                tone="accent"
              />
              <MetricCard label="在线" value={onlineCount} tone="green" />
              <MetricCard label="离线" value={offlineCount} tone="red" />
              <MetricCard
                label="降级 / 异常"
                value={abnormalCount}
                tone="amber"
              />
              <MetricCard
                label="平均在线率（1h）"
                value={averageUptimeText}
                tone="green"
              />
              <MetricCard label="外部 IP" value={externalCount} tone="green" />
            </div>
          </section>

          <ExampleDataTag source={statusData?.source} />

          {statusItems.length > 0 ? (
            <GatewayStatusList
              items={statusItems}
              uptimes={uptimes}
              histories={historiesData}
              historyLoading={isHistoriesLoading}
              loading={statusLoading}
              quarantinedIds={quarantinedIds}
              lighthouses={lighthouses}
              gatewayHref={(gatewayId) =>
                customerGatewayPath(tenantId, gatewayId)
              }
            />
          ) : (
            <section className={styles.content}>
              <div className={styles.empty}>
                {statusLoading
                  ? "节点状态加载中…"
                  : customer.gatewayIds.length === 0
                    ? "该客户暂无绑定节点。可在平台「节点管理」中把网关绑定到这个客户。"
                    : "该客户的绑定节点暂无状态上报（可能已归档或尚未接入）。"}
              </div>
            </section>
          )}
        </>
      ) : null}
    </PageShell>
  );
}
