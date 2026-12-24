// Agent 总览的纯逻辑：版本分布统计 + 按 agentd_id / IP / 主机名检索。
// 抽出来给页面与契约测试共用，避免搜索口径散落在 JSX 里。

import type { AgentFleetView } from "../api";

export interface AgentGatewaySummary {
  gatewayId: string;
  count: number;
  online: number;
  offline: number;
}

export interface AgentVersionSummary {
  version: string;
  count: number;
  online: number;
  offline: number;
  /** 该版本下按网关汇总的台数（数量优先，再按网关 ID）。 */
  gateways: AgentGatewaySummary[];
}

function compareVersions(left: string, right: string): number {
  return right.localeCompare(left, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

/** 按 agentd 版本汇总数量（含该版本下的网关分布）；先按数量降序，再按版本降序。 */
export function summarizeAgentVersions(
  agents: AgentFleetView[],
): AgentVersionSummary[] {
  const map = new Map<
    string,
    Omit<AgentVersionSummary, "gateways"> & {
      gateways: Map<string, AgentGatewaySummary>;
    }
  >();
  for (const agent of agents) {
    const version = agent.version.trim() || "未知";
    let item = map.get(version);
    if (!item) {
      item = {
        version,
        count: 0,
        online: 0,
        offline: 0,
        gateways: new Map(),
      };
      map.set(version, item);
    }
    item.count += 1;
    if (agent.status === "online") item.online += 1;
    else item.offline += 1;
    let gateway = item.gateways.get(agent.gatewayId);
    if (!gateway) {
      gateway = {
        gatewayId: agent.gatewayId,
        count: 0,
        online: 0,
        offline: 0,
      };
      item.gateways.set(agent.gatewayId, gateway);
    }
    gateway.count += 1;
    if (agent.status === "online") gateway.online += 1;
    else gateway.offline += 1;
  }
  return [...map.values()]
    .map((item) => ({
      ...item,
      gateways: [...item.gateways.values()].sort(
        (left, right) =>
          right.count - left.count || left.gatewayId.localeCompare(right.gatewayId),
      ),
    }))
    .sort(
      (left, right) =>
        right.count - left.count || compareVersions(left.version, right.version),
    );
}

/** 把 `en0 192.168.1.5/24` 拆成整串与单独 IP，保证搜 IP 和搜网卡名都能命中。 */
function ipSearchValues(addresses: string[]): string[] {
  const out: string[] = [];
  for (const address of addresses) {
    const text = address.trim();
    if (!text) continue;
    out.push(text);
    for (const token of text.split(/\s+/)) {
      if (!token) continue;
      out.push(token);
      const bare = token.includes("/") ? token.slice(0, token.indexOf("/")) : token;
      if (bare && bare !== token) out.push(bare);
    }
  }
  return out;
}

function hitRank(agent: AgentFleetView, query: string): number | null {
  const agentId = agent.agentId.toLowerCase();
  const hostnames = [agent.hostname, agent.nodeId]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());
  const ips = ipSearchValues(agent.ipAddresses).map((value) =>
    value.toLowerCase(),
  );
  // 精确命中 agentd_id / 主机名 / IP 排最前（快速定位主场景）。
  if (agentId === query) return 0;
  if (hostnames.some((value) => value === query)) return 1;
  if (ips.some((value) => value === query)) return 2;
  if (
    agent.hostname?.toLowerCase().includes(query) ||
    agent.nodeId?.toLowerCase().includes(query)
  ) {
    return 3;
  }
  if (ips.some((value) => value.includes(query))) return 4;
  if (agentId.includes(query)) return 5;
  if (agent.gatewayId.toLowerCase().includes(query)) return 6;
  return null;
}

/** 检索并排序：agentd_id / 主机名 / IP（精确优先），空查询原样返回。 */
export function filterAgentFleet(
  agents: AgentFleetView[],
  query: string,
): AgentFleetView[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return agents;
  const ranked: { agent: AgentFleetView; rank: number }[] = [];
  for (const agent of agents) {
    const rank = hitRank(agent, normalized);
    if (rank !== null) ranked.push({ agent, rank });
  }
  ranked.sort(
    (left, right) =>
      left.rank - right.rank ||
      left.agent.agentId.localeCompare(right.agent.agentId),
  );
  return ranked.map((item) => item.agent);
}
