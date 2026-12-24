import { useMemo, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isRateLimitedError } from "../api";
import { useAllAgents } from "../hooks";
import { agentDetailPath, agentListPath } from "./agentRoutes";
import { filterAgentFleet, summarizeAgentVersions } from "./agentFleet";
import { formatDisplayAddresses } from "./agentAddresses";
import { ExampleDataTag } from "./GatewayStatusOverviewMetrics";
import { GatewayHealthBadge } from "./GatewayHealthBadge";
import { GatewayOnlineStatusBadge } from "./GatewayOnlineStatusBadge";
import {
  Badge,
  ErrorBanner,
  LoadingDots,
  PageShell,
  formatRelativeTime,
} from "./ui";
import styles from "./AgentFleetPage.module.css";

interface AgentSelection {
  version: string;
  gatewayId: string;
}

function agentVersion(agent: { version: string }): string {
  return agent.version.trim() || "未知";
}

/**
 * 中心级 Agent 总览：
 * 1. 汇总各 agentd 版本及数量，并展开到「版本 → 网关 → 台数」；
 * 2. 点击网关后才展示该网关的 Agent 列表；也可直接按 agentd_id / IP / 主机名搜索定位。
 */
export function AgentFleetPage() {
  const { data, isLoading, isError, error } = useAllAgents();
  const agents = useMemo(() => data?.data ?? [], [data]);
  const versionSummary = useMemo(() => summarizeAgentVersions(agents), [agents]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AgentSelection | null>(null);
  const navigate = useNavigate();

  const searching = query.trim().length > 0;
  const selectedAgents = useMemo(() => {
    if (!selected) return [];
    return agents.filter(
      (agent) =>
        agentVersion(agent) === selected.version &&
        agent.gatewayId === selected.gatewayId,
    );
  }, [agents, selected]);
  const searchResults = useMemo(
    () => (searching ? filterAgentFleet(agents, query) : []),
    [agents, query, searching],
  );
  const tableAgents = searching ? searchResults : selectedAgents;
  const onlineCount = agents.filter((agent) => agent.status === "online").length;

  function selectGateway(version: string, gatewayId: string) {
    setQuery("");
    setSelected((current) =>
      current?.version === version && current.gatewayId === gatewayId
        ? null
        : { version, gatewayId },
    );
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 唯一命中时回车直接进详情页；多个命中仍需在列表里选一台。
    if (event.key === "Enter" && searching && tableAgents.length === 1) {
      const target = tableAgents[0];
      navigate(agentDetailPath(target.gatewayId, target.agentId));
    }
  }

  return (
    <PageShell
      title="Agent 总览"
      summary="按 agentd 版本查看各网关的 Agent 数量；点击网关展开该网关的 Agent 列表，也可按 agentd_id、IP 或主机名直接检索。"
    >
      <ExampleDataTag source={data?.source} />
      <section className={styles.content}>
        <section className={styles.section} aria-labelledby="agent-version-title">
          <div className={styles.sectionHeader}>
            <div>
              <h2 id="agent-version-title" className={styles.sectionTitle}>
                agentd 版本分布
              </h2>
              <div className={styles.sectionHint}>
                在线 {onlineCount} 台 · 离线 {agents.length - onlineCount} 台 ·
                点击版本下的网关查看 Agent 列表
              </div>
            </div>
            <span className={styles.count}>
              {agents.length} 台 Agent · {versionSummary.length} 个版本
            </span>
          </div>
          {versionSummary.length === 0 ? (
            <div className={styles.emptyInline}>尚未有网关上报 Agent 状态。</div>
          ) : (
            <div className={styles.versionGrid}>
              {versionSummary.map((item) => (
                <div key={item.version} className={styles.versionCard}>
                  <div className={styles.versionHeader}>
                    <span className={styles.versionName} title={item.version}>
                      {item.version}
                    </span>
                    <span className={styles.versionCount}>{item.count}</span>
                  </div>
                  <div className={styles.versionMeta}>
                    台 · 在线 {item.online} / 离线 {item.offline}
                  </div>
                  <div className={styles.gatewayList}>
                    {item.gateways.map((gateway) => {
                      const active =
                        selected?.version === item.version &&
                        selected.gatewayId === gateway.gatewayId;
                      return (
                        <button
                          key={gateway.gatewayId}
                          type="button"
                          className={
                            active
                              ? `${styles.gatewayButton} ${styles.gatewayButtonActive}`
                              : styles.gatewayButton
                          }
                          aria-pressed={active}
                          onClick={() =>
                            selectGateway(item.version, gateway.gatewayId)
                          }
                          title={`查看 ${gateway.gatewayId} 下 ${gateway.count} 台 Agent`}
                        >
                          <span className={styles.gatewayName}>
                            {gateway.gatewayId}
                          </span>
                          <span className={styles.gatewayCount}>
                            {gateway.count} 台
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          className={styles.section}
          aria-labelledby="agent-search-title"
        >
          <div className={styles.sectionHeader}>
            <div>
              <h2 id="agent-search-title" className={styles.sectionTitle}>
                {searching
                  ? "搜索结果"
                  : selected
                    ? `${selected.version} · ${selected.gatewayId}`
                    : "定位 Agent"}
              </h2>
              <div className={styles.sectionHint}>
                {searching
                  ? "直接按 agentd_id / IP / 主机名检索；唯一命中时回车直达详情。"
                  : selected
                    ? `当前展示版本 ${selected.version} 下网关 ${selected.gatewayId} 的 Agent 列表；可继续在列表内搜索。`
                    : "请先点击上方版本下的网关展开 Agent 列表，或直接在下方输入 agentd_id / IP / 主机名搜索。"}
              </div>
            </div>
            <span className={styles.count}>
              {searching
                ? `匹配 ${searchResults.length} / ${agents.length} 台`
                : selected
                  ? `${selectedAgents.length} 台`
                  : `${agents.length} 台`}
            </span>
          </div>

          <div className={styles.searchBar}>
            <input
              className={styles.searchInput}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="输入 agentd_id / IP / 主机名定位…"
              aria-label="按 agentd_id、IP 或主机名定位 Agent"
            />
            {query ? (
              <button
                type="button"
                className={styles.clearButton}
                onClick={() => setQuery("")}
              >
                清空
              </button>
            ) : selected ? (
              <button
                type="button"
                className={styles.clearButton}
                onClick={() => setSelected(null)}
              >
                收起列表
              </button>
            ) : null}
          </div>

          {isError ? (
            isRateLimitedError(error) ? (
              <ErrorBanner>访问过于频繁，请稍候重试。</ErrorBanner>
            ) : (
              <ErrorBanner>
                Agent 列表加载失败：{String(error)}（会自动重试）
              </ErrorBanner>
            )
          ) : null}

          {isLoading && agents.length === 0 ? (
            <LoadingDots />
          ) : !searching && !selected ? (
            <div className={styles.emptyInline}>
              点击上方版本下的网关查看 Agent 列表，或直接输入 agentd_id / IP /
              主机名搜索。
            </div>
          ) : tableAgents.length === 0 ? (
            <div className={styles.emptyInline}>
              {searching
                ? `没有匹配「${query.trim()}」的 Agent。`
                : "该版本下的这个网关没有 Agent 记录。"}
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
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
                  {tableAgents.map((agent) => {
                    const ips = formatDisplayAddresses(agent.ipAddresses);
                    return (
                      <tr key={`${agent.gatewayId}/${agent.agentId}`}>
                        <td>
                          <Link
                            className={styles.agentLink}
                            to={agentDetailPath(
                              agent.gatewayId,
                              agent.agentId,
                            )}
                            title={agent.agentId}
                          >
                            {agent.agentId}
                          </Link>
                        </td>
                        <td>
                          <Link
                            className={styles.gatewayLink}
                            to={agentListPath(agent.gatewayId)}
                          >
                            {agent.gatewayId}
                          </Link>
                        </td>
                        <td>{agent.hostname ?? "—"}</td>
                        <td className={styles.mono} title={ips.title}>
                          {ips.text}
                        </td>
                        <td>
                          <Badge tone="blue">{agent.version}</Badge>
                        </td>
                        <td>
                          <span className={styles.statusCell}>
                            <GatewayOnlineStatusBadge value={agent.status} />
                            <GatewayHealthBadge value={agent.health} />
                          </span>
                        </td>
                        <td>{formatRelativeTime(agent.lastSeenAt)}</td>
                        <td>
                          <Link
                            className={styles.detailLink}
                            to={agentDetailPath(agent.gatewayId, agent.agentId)}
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
    </PageShell>
  );
}
