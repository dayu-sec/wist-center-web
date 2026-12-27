import { useMemo } from "react";
import {
  useGatewayHistories,
  useGatewayInstances,
  useGatewayList,
  useGatewayStatusView,
  useGatewayUptimes,
  useLighthouseNodes,
} from "../hooks";
import { isRateLimitedError } from "../api";
import { ErrorBanner, PageShell } from "./ui";
import { GatewayStatusList } from "./GatewayStatusList";
import {
  ExampleDataTag,
  GatewayStatusOverviewMetrics,
} from "./GatewayStatusOverviewMetrics";
import { lighthouseMapByGateway } from "./nodeRole";

export function GatewayListPage() {
  const {
    data: statusData,
    isLoading,
    isError,
    error,
  } = useGatewayStatusView();
  const { data: listData } = useGatewayList();
  // 隔离在实例视图里（状态视图是外部 crate 类型，不带这个字段）——这里 join 一份，
  // 让态势页能直接标出「这台现在不会被下发」。includeArchived=true：隔离与归档正交。
  const { data: instancesData } = useGatewayInstances(true);
  // 灯塔节点记录（按 gateway_id 关联）：区分「网关」与「探灯」（kind=internet）。
  const { data: lighthouseNodes } = useLighthouseNodes();
  const lighthouses = useMemo(
    () => lighthouseMapByGateway(lighthouseNodes),
    [lighthouseNodes],
  );
  const quarantinedIds = useMemo(
    () =>
      new Set(
        (instancesData?.data ?? [])
          .filter((instance) => instance.quarantinedAt)
          .map((instance) => instance.gatewayId),
      ),
    [instancesData],
  );

  const gatewayIds = useMemo(
    () => (statusData?.data ?? []).map((gateway) => gateway.gatewayId),
    [statusData],
  );
  const { data: uptimesData } = useGatewayUptimes(gatewayIds);
  const { data: historiesData, isLoading: isHistoriesLoading } =
    useGatewayHistories(gatewayIds);
  const uptimes = uptimesData ?? {};

  const averageUptime = useMemo(() => {
    const values = Object.values(uptimes).filter(
      (value): value is number => typeof value === "number",
    );
    if (values.length === 0) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }, [uptimes]);

  return (
    <PageShell title="节点态势">
      {isError ? (
        isRateLimitedError(error) ? (
          <ErrorBanner>访问过于频繁，请稍候重试。</ErrorBanner>
        ) : (
          <ErrorBanner>
            无法连接 WistCenter 管理服务，请确认后端已启动。
          </ErrorBanner>
        )
      ) : null}
      <GatewayStatusOverviewMetrics
        list={listData?.data}
        averageUptime={averageUptime}
      />
      <ExampleDataTag source={statusData?.source} />
      <GatewayStatusList
        items={statusData?.data}
        uptimes={uptimes}
        histories={historiesData}
        historyLoading={isHistoriesLoading}
        loading={isLoading}
        quarantinedIds={quarantinedIds}
        lighthouses={lighthouses}
      />
    </PageShell>
  );
}
