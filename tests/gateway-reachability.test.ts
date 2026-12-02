// 契约测试：网关可达性三值（`gatewayReachability.ts`）。
//
// 锁住的核心口径：**「从未上报」不能塌缩成「离线」**。
//   · 状态接口只有 online/offline，且只含上报过的网关 ——「缺席」还可能来自归档过滤；
//   · 所以中心在实例视图里派生 `reachability`（看 `last_seen_at`）给三值；
//   · 老中心没有这个字段时才退回状态视图推断，且那条路径必须明确标成 `unknown` 的能力边界。
//
// Usage: npm run test:gateway-reachability

import type { GatewayStatusView } from "../src/api";
import { reachabilityOf } from "../src/components/gatewayReachability";

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function runtime(status: string): GatewayStatusView {
  return {
    gatewayId: "gw-1",
    instanceId: "inst-1",
    status: status as GatewayStatusView["status"],
    health: "healthy" as GatewayStatusView["health"],
    version: "0.6.0",
    lastSeenAt: new Date().toISOString(),
  } as GatewayStatusView;
}

// --- 1. 服务端三值优先：契约就是它 -----------------------------------------
assert(
  reachabilityOf({ reachability: "never_reported" }, runtime("offline")) ===
    "never_reported",
  "服务端说「从未上报」，带一份状态视图也不能被改写成离线",
);
assert(
  reachabilityOf({ reachability: "offline" }, null) === "offline",
  "服务端说离线就是离线（哪怕它不在状态列表里）",
);
assert(
  reachabilityOf({ reachability: "online" }, null) === "online",
  "服务端说在线就信它，不依赖状态列表的成员关系",
);

// --- 2. 老中心兼容路径：缺席只能推断 ---------------------------------------
assert(
  reachabilityOf({}, undefined) === "unknown",
  "状态视图不可信（示例数据 / 未鉴权）时不能冒充离线",
);
assert(
  reachabilityOf({}, null) === "never_reported",
  "老中心 + 不在状态列表里 → 只能推成「从未上报」",
);
assert(
  reachabilityOf({}, runtime("online")) === "online",
  "老中心 + 状态在线 → 在线",
);
assert(
  reachabilityOf({}, runtime("offline")) === "offline",
  "老中心 + 状态离线 → 离线",
);

// --- 3. 三值必须互不相等（防止有人把 never_reported 映射回 offline） --------
const never = reachabilityOf({ reachability: "never_reported" }, null);
const off = reachabilityOf({ reachability: "offline" }, null);
assert(never !== off, "「从未上报」与「离线」必须是两个值");

console.log("gateway reachability: OK");
