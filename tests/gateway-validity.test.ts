// 契约测试：「有效」= 可达 × 健康（`gatewayValidity.ts`）。
//
// 锁住的核心口径：
//   1. 从不拿离线的残留健康值冒充"当前有效"；
//   2. `unknown` 不等于"异常"——它是"还没数据"，处置方向不同；
//   3. 没见过的健康字符串一律归一到 `unknown`，不原样透传（否则会漏出未映射的徽标）。
//
// Usage: npm run test:gateway-validity

import {
  effectivenessOf,
  normalizeHealth,
  type Effectiveness,
} from "../src/components/gatewayValidity";

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function shape(value: Effectiveness): string {
  return value.kind === "unknown"
    ? `unknown:${value.reason}`
    : `${value.kind}:${value.health}`;
}

// --- 1. 从未上报 / 无数据 → 未知，不猜健康 ---------------------------------
assert(
  shape(effectivenessOf("never_reported", "healthy")) ===
    "unknown:never_reported",
  "从未上报时，哪怕带着历史 healthy 也只能是未知",
);
assert(
  shape(effectivenessOf("unknown", "healthy")) === "unknown:no_data",
  "可达性判不了时不能给出有效结论",
);

// --- 2. 离线 → 上次值，且必须标成 stale ------------------------------------
assert(
  shape(effectivenessOf("offline", "healthy")) === "stale:healthy",
  "离线的 healthy 只能是「上次」",
);
assert(
  shape(effectivenessOf("offline", "degraded")) === "stale:degraded",
  "离线的降级同样标成「上次」",
);

// --- 3. 在线 → 当前值 ------------------------------------------------------
assert(
  shape(effectivenessOf("online", "healthy")) === "current:healthy",
  "在线 + 健康 = 当前有效",
);
assert(
  shape(effectivenessOf("online", "unhealthy")) === "current:unhealthy",
  "在线 + 不健康 = 当前异常",
);

// --- 4. 健康值归一 ---------------------------------------------------------
assert(normalizeHealth(undefined) === "unknown", "缺字段 → unknown");
assert(normalizeHealth(null) === "unknown", "null → unknown");
assert(normalizeHealth("") === "unknown", "空串 → unknown");
assert(normalizeHealth("OK") === "unknown", "未映射的取值不能原样透传");
assert(normalizeHealth("degraded") === "degraded", "规范值原样保留");

// --- 5. stale 不等于 current（防止有人把二者合并） --------------------------
assert(
  effectivenessOf("offline", "healthy").kind !==
    effectivenessOf("online", "healthy").kind,
  "「上次健康」与「当前健康」必须是两种判定",
);

console.log("gateway validity: OK");
