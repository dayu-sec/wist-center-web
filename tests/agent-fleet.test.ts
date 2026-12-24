// 契约测试：Agent 总览的版本统计与 agentd_id / IP / 主机名检索口径。
// Usage: npm run test:agent-fleet

import type { AgentFleetView } from "../src/api";
import { filterAgentFleet, summarizeAgentVersions } from "../src/components/agentFleet";
import { filterDisplayAddresses } from "../src/components/agentAddresses";

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function agent(patch: Partial<AgentFleetView> & { agentId: string }): AgentFleetView {
  return {
    gatewayId: "gw-001",
    instanceId: "inst-1",
    version: "v0.4.0",
    status: "online",
    health: "healthy",
    memoryBytes: null,
    cpuPercent: null,
    adminLatencyMs: null,
    lastSeenAt: "2026-12-23T00:00:00Z",
    nodeId: null,
    hostname: null,
    ipAddresses: [],
    dataManifest: null,
    ...patch,
  };
}

const agents = [
  agent({
    agentId: "agent-a55a338d7723",
    hostname: "host-1",
    ipAddresses: ["en0 192.168.1.5/24"],
  }),
  agent({
    agentId: "agent-b1",
    version: "v0.3.2",
    status: "offline",
    hostname: "host-2",
    ipAddresses: ["eth0 10.0.0.8/24"],
  }),
  agent({
    agentId: "agent-c2",
    gatewayId: "gw-002",
    version: "v0.4.0",
    status: "offline",
    hostname: "edge-gw",
    ipAddresses: [],
  }),
];

const versions = summarizeAgentVersions(agents);
assert(versions.length === 2, `应有两个版本，实际 ${versions.length}`);
assert(
  versions[0].version === "v0.4.0" &&
    versions[0].count === 2 &&
    versions[0].online === 1 &&
    versions[0].offline === 1,
  `版本统计口径不对：${JSON.stringify(versions[0])}`,
);
assert(
  versions[1].version === "v0.3.2" && versions[1].count === 1,
  `版本统计口径不对：${JSON.stringify(versions[1])}`,
);
assert(
  versions[0].gateways.length === 2 &&
    versions[0].gateways.some(
      (gateway) => gateway.gatewayId === "gw-001" && gateway.count === 1,
    ) &&
    versions[0].gateways.some(
      (gateway) => gateway.gatewayId === "gw-002" && gateway.count === 1,
    ),
  `版本 → 网关 → 台数统计不对：${JSON.stringify(versions[0].gateways)}`,
);

assert(
  filterAgentFleet(agents, "agent-a55a")[0]?.agentId === "agent-a55a338d7723",
  "应按 agentd_id 子串命中",
);
assert(
  filterAgentFleet(agents, "192.168.1.5")[0]?.agentId === "agent-a55a338d7723",
  "应按 IP 命中（地址串里带网卡名）",
);
assert(
  filterAgentFleet(agents, "edge-gw")[0]?.agentId === "agent-c2",
  "应按主机名命中",
);
assert(filterAgentFleet(agents, "不存在").length === 0, "不匹配的查询应为空");
assert(filterAgentFleet(agents, "  ").length === 3, "空查询应原样返回");
assert(
  filterAgentFleet(agents, "agent-c2")[0]?.agentId === "agent-c2",
  "精确 agentd_id 应排在最前",
);

const noisy = [
  "bridge100 192.168.139.3/23",
  "bridge100 fd07:b51a:cc66:0:a617:db5e:ab7:e9f1/64",
  "utun100 100.74.83.189/8",
  "en0 192.168.1.128/24",
  "bridge101 192.168.155.0/24",
];
const filtered = filterDisplayAddresses(noisy);
assert(
  filtered.visible.length === 1 && filtered.visible[0] === "en0 192.168.1.128/24",
  `应只保留物理网卡 IPv4：${JSON.stringify(filtered)}`,
);
assert(filtered.hidden === 4, `应过滤 4 个虚拟/本地地址：${filtered.hidden}`);

const onlyNoise = filterDisplayAddresses([
  "en0 fe80::1/64",
  "utun4 10.20.200.10/32",
  "lo0 127.0.0.1/8",
]);
assert(
  onlyNoise.visible.length === 0 && onlyNoise.hidden === 3,
  `全部被过滤时应返回空可见集：${JSON.stringify(onlyNoise)}`,
);
assert(
  filterDisplayAddresses(["en1 192.168.3.147/24", "en0 192.168.1.128/24"])
    .visible.join(",") === "en0 192.168.1.128/24,en1 192.168.3.147/24",
  "物理网卡应优先展示 en0",
);

console.log("agent fleet: OK");
