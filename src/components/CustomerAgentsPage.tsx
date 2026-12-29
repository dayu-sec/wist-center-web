import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { isRateLimitedError } from "../api";
import { findCustomer, filterByCustomer } from "../customerScope";
import { useAllAgents, useCustomers } from "../hooks";
import { agentDetailPath, agentListPath } from "./agentRoutes";
import { formatDisplayAddresses } from "./agentAddresses";
import { filterAgentFleet, summarizeAgentVersions } from "./agentFleet";
import { ExampleDataTag } from "./GatewayStatusOverviewMetrics";
import { GatewayHealthBadge } from "./GatewayHealthBadge";
import { GatewayOnlineStatusBadge } from "./GatewayOnlineStatusBadge";
import {
  Badge,
  ErrorBanner,
  LoadingDots,
  MetricCard,
  PageShell,
  formatRelativeTime,
} from "./ui";
import scopeStyles from "./CustomerScopePages.module.css";
import fleetStyles from "./AgentFleetPage.module.css";

const EMPTY_IDS: string[] = [];

/** 客户 Agent：当前客户绑定网关下的 Agent 列表（版本分布 + 检索）。 */
export function CustomerAgentsPage() {
  const { tenantId = "" } = useParams();
  const {
    data: customers,
    isPending: customersPending,
    isError: customersIsError,
    error: customersError,
  } = useCustomers();
  const customer = findCustomer(customers, tenantId);
  const gatewayIdsKey = customer?.gatewayIds.join("\u0000") ?? "";
  const gatewayIds = useMemo(
    () => (gatewayIdsKey ? gatewayIdsKey.split("\u0000") : EMPTY_IDS),
    [gatewayIdsKey],
  );

  const { data: agentsData, isLoading, isError, error } = useAllAgents();
  const agents = useMemo(
    () => filterByCustomer(agentsData?.data, gatewayIds),
    [agentsData, gatewayIds],
  );
  const versionSummary = useMemo(
    () => summarizeAgentVersions(agents),
    [agents],
  );
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const visibleAgents = searching ? filterAgentFleet(agents, query) : agents;
  const onlineCount = agents.filter(
    (agent) => agent.status === "online",
  ).length;

  return (
    <PageShell
      title="客户 Agent"
      summary="当前客户绑定网关下的 Agent：按 agentd 版本汇总台数，可按 agentd_id / IP / 主机名检索定位。"
    >
      {customersIsError ? (
        <ErrorBanner>
          客户列表读取失败：{String(customersError)}（会自动重试）
        </ErrorBanner>
      ) : null}
      {isError ? (
        isRateLimitedError(error) ? (
          <ErrorBanner>访问过于频繁，请稍候重试。</ErrorBanner>
        ) : (
          <ErrorBanner>
            Agent 列表加载失败：{String(error)}（会自动重试）
          </ErrorBanner>
        )
      ) : null}

      {customersPending && !customer ? (
        <div className={scopeStyles.state}>
          <LoadingDots />
        </div>
      ) : null}

      {!customersPending && !customersIsError && !customer ? (
        <section className={scopeStyles.content}>
          <div className={scopeStyles.empty}>
            未找到客户 <strong>{tenantId}</strong>
            ：该客户可能已解绑或不在客户目录中。请重新选择客户，或回到平台「客户列表」查看全局。
          </div>
          <div>
            <Link className={scopeStyles.link} to="/customers">
              返回平台客户列表 →
            </Link>
          </div>
        </section>
      ) : null}

      {customer ? (
        <>
          <section className={scopeStyles.summarySection}>
            <div className={scopeStyles.summaryGrid}>
              <MetricCard
                label="绑定节点"
                value={customer.gatewayIds.length}
                tone="accent"
              />
              <MetricCard
                label="Agent 总数"
                value={agents.length}
                tone="accent"
              />
              <MetricCard label="在线" value={onlineCount} tone="green" />
              <MetricCard
                label="离线"
                value={agents.length - onlineCount}
                tone="red"
              />
              <MetricCard
                label="agentd 版本"
                value={versionSummary.length}
                tone="accent"
              />
            </div>
          </section>

          <ExampleDataTag source={agentsData?.source} />

          <section className={scopeStyles.content}>
            <section
              className={fleetStyles.section}
              aria-labelledby="customer-agent-version-title"
            >
              <div className={fleetStyles.sectionHeader}>
                <div>
                  <h2
                    id="customer-agent-version-title"
                    className={fleetStyles.sectionTitle}
                  >
                    agentd 版本分布
                  </h2>
                  <div className={fleetStyles.sectionHint}>
                    在线 {onlineCount} 台 · 离线 {agents.length - onlineCount}{" "}
                    台
                  </div>
                </div>
                <span className={fleetStyles.count}>
                  {agents.length} 台 Agent · {versionSummary.length} 个版本
                </span>
              </div>
              {versionSummary.length === 0 ? (
                <div className={fleetStyles.emptyInline}>
                  {isLoading
                    ? "加载中…"
                    : customer.gatewayIds.length === 0
                      ? "该客户暂无绑定节点，因此没有 Agent。"
                      : "该客户的绑定网关尚未上报 Agent 状态。"}
                </div>
              ) : (
                <div className={fleetStyles.versionGrid}>
                  {versionSummary.map((item) => (
                    <div key={item.version} className={fleetStyles.versionCard}>
                      <div className={fleetStyles.versionHeader}>
                        <span
                          className={fleetStyles.versionName}
                          title={item.version}
                        >
                          {item.version}
                        </span>
                        <span className={fleetStyles.versionCount}>
                          {item.count}
                        </span>
                      </div>
                      <div className={fleetStyles.versionMeta}>
                        台 · 在线 {item.online} / 离线 {item.offline}
                      </div>
                      <div className={fleetStyles.gatewayList}>
                        {item.gateways.map((gateway) => (
                          <div
                            key={gateway.gatewayId}
                            className={scopeStyles.gatewayChip}
                          >
                            <span className={fleetStyles.gatewayName}>
                              {gateway.gatewayId}
                            </span>
                            <span className={fleetStyles.gatewayCount}>
                              {gateway.count} 台
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section
              className={fleetStyles.section}
              aria-labelledby="customer-agent-list-title"
            >
              <div className={fleetStyles.sectionHeader}>
                <div>
                  <h2
                    id="customer-agent-list-title"
                    className={fleetStyles.sectionTitle}
                  >
                    Agent 列表
                  </h2>
                  <div className={fleetStyles.sectionHint}>
                    直接按 agentd_id / IP / 主机名检索当前客户的 Agent。
                  </div>
                </div>
                <span className={fleetStyles.count}>
                  {searching
                    ? `匹配 ${visibleAgents.length} / ${agents.length} 台`
                    : `${agents.length} 台`}
                </span>
              </div>

              <div className={fleetStyles.searchBar}>
                <input
                  className={fleetStyles.searchInput}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="输入 agentd_id / IP / 主机名定位…"
                  aria-label="按 agentd_id、IP 或主机名定位 Agent"
                />
                {query ? (
                  <button
                    type="button"
                    className={fleetStyles.clearButton}
                    onClick={() => setQuery("")}
                  >
                    清空
                  </button>
                ) : null}
              </div>

              {isLoading && agents.length === 0 ? (
                <LoadingDots />
              ) : visibleAgents.length === 0 ? (
                <div className={fleetStyles.emptyInline}>
                  {searching
                    ? `没有匹配「${query.trim()}」的 Agent。`
                    : "该客户下没有 Agent 记录。"}
                </div>
              ) : (
                <div className={fleetStyles.tableWrap}>
                  <table className={fleetStyles.table}>
                    <thead>
                      <tr>
                        <th>agentd_id</th>
                        <th>网关</th>
                        <th>主机名</th>
                        <th>IP</th>
                        <th>版本</th>
                        <th>状态</th>
                        <th>最后上报</th>
                        <th aria-label="操作" />
                      </tr>
                    </thead>
                    <tbody>
                      {visibleAgents.map((agent) => {
                        const ips = formatDisplayAddresses(agent.ipAddresses);
                        return (
                          <tr key={`${agent.gatewayId}/${agent.agentId}`}>
                            <td>
                              <Link
                                className={fleetStyles.agentLink}
                                to={agentDetailPath(
                                  agent.gatewayId,
                                  agent.agentId,
                                  tenantId,
                                )}
                                title={agent.agentId}
                              >
                                {agent.agentId}
                              </Link>
                            </td>
                            <td>
                              <Link
                                className={fleetStyles.gatewayLink}
                                to={agentListPath(
                                  agent.gatewayId,
                                  tenantId,
                                )}
                              >
                                {agent.gatewayId}
                              </Link>
                            </td>
                            <td>{agent.hostname ?? "—"}</td>
                            <td className={fleetStyles.mono} title={ips.title}>
                              {ips.text}
                            </td>
                            <td>
                              <Badge tone="blue">{agent.version}</Badge>
                            </td>
                            <td>
                              <span className={fleetStyles.statusCell}>
                                <GatewayOnlineStatusBadge
                                  value={agent.status}
                                />
                                <GatewayHealthBadge value={agent.health} />
                              </span>
                            </td>
                            <td>{formatRelativeTime(agent.lastSeenAt)}</td>
                            <td>
                              <Link
                                className={fleetStyles.detailLink}
                                to={agentDetailPath(
                                  agent.gatewayId,
                                  agent.agentId,
                                  tenantId,
                                )}
                              >
                                详情 →
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>
        </>
      ) : null}
    </PageShell>
  );
}
