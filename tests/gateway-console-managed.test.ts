import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  gatewayConsolePath,
  gatewayConsoleUnavailableReason,
} from "../src/components/gatewayConsole";

// 契约测试（源码守卫）：网关维护码由平台托管，前端不再在浏览器保存/输入。
//
// 钉死：
//   1. 浏览器侧维护码 localStorage 模块已移除，src 里不再有引用；
//   2. 网关运行时面板不再有维护码输入框，改为只读的「平台托管」说明；
//   3. 控制台入口提示维护码由平台托管；
//   4. 退出中心登录不再（也不需要）清理维护码记录。
//
// Usage: npm run test:gateway-console-managed

function check(ok: unknown, message: string): void {
  if (!ok) throw new Error(`FAIL: ${message}`);
}

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "..", "src");
const read = (relative: string) =>
  readFileSync(join(srcRoot, relative), "utf8");

check(
  !existsSync(join(srcRoot, "gatewayMaintenanceTokens.ts")),
  "浏览器侧维护码记录模块应已删除",
);
check(
  !existsSync(join(here, "gateway-maintenance-tokens.test.ts")),
  "旧的维护码 localStorage 契约测试应已删除",
);

const panel = read("components/GatewayOpsPanel.tsx");
check(
  !panel.includes("gatewayMaintenanceTokens") &&
    !panel.includes("setGatewayMaintenanceToken") &&
    !panel.includes("getGatewayMaintenanceToken") &&
    !panel.includes("clearGatewayMaintenanceToken"),
  "网关运行时面板不得再引用浏览器侧维护码存取",
);
check(
  !panel.includes("maintenanceDraft") &&
    !panel.includes("type=\"password\"") &&
    !panel.includes("粘贴维护授权码"),
  "网关运行时面板不得再提供维护码输入框",
);
check(
  panel.includes("平台统一托管") && panel.includes("无需在此填写"),
  "网关运行时面板必须给出只读的「平台托管」说明",
);
check(
  panel.includes("资源管理") && panel.includes("联系管理员"),
  "网关运行时面板必须说明维护码失效时联系管理员在资源管理更新",
);

const detail = read("components/GatewayDetailPage.tsx");
check(
  detail.includes("维护码由平台托管"),
  "网关详情页的控制台入口提示应说明维护码由平台托管",
);
check(
  panel.includes("gatewayConsolePath") && detail.includes("gatewayConsolePath"),
  "详情页与运行时面板必须共用 gatewayConsolePath 拼控制台入口",
);

// 5) 控制台入口路径：网关 id 逐段编码，避免空格 / 斜杠 / 中文破坏路由。
check(
  gatewayConsolePath("gw-001") === "/gateways/gw-001/console/",
  "普通网关 id 应直达 /gateways/<id>/console/",
);
check(
  gatewayConsolePath("gw 1/2") === "/gateways/gw%201%2F2/console/",
  "含空格 / 斜杠的网关 id 必须逐段编码",
);
check(
  gatewayConsolePath("网关") === `/gateways/${encodeURIComponent("网关")}/console/`,
  "含中文的网关 id 必须做 percent 编码",
);

// 6) 不可用原因：隔离优先于归档；两者都否 -> 可打开。
check(
  gatewayConsoleUnavailableReason({ quarantined: true, archived: true }) ===
    "网关已隔离，解除隔离后才能打开控制台",
  "同时隔离与归档时应优先提示隔离",
);
check(
  gatewayConsoleUnavailableReason({ archived: true }) ===
    "网关已归档，取消归档后才能打开控制台",
  "归档网关应提示先取消归档",
);
check(
  gatewayConsoleUnavailableReason({}) === null &&
    gatewayConsoleUnavailableReason({ quarantined: false, archived: false }) === null,
  "未隔离未归档的网关不应禁用控制台入口",
);

const statusBar = read("components/AppStatusBar.tsx");
check(
  !statusBar.includes("clearAllGatewayMaintenanceTokens"),
  "退出中心登录不再清理浏览器侧维护码记录",
);

// 扫整个 src：不再出现旧的 localStorage 键或模块引用。
const offenders: string[] = [];
function walk(dir: string): void {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry)) continue;
    const text = readFileSync(full, "utf8");
    if (
      text.includes("warpInsightGatewayMaintenanceTokens") ||
      text.includes("gatewayMaintenanceTokens")
    ) {
      offenders.push(full.slice(srcRoot.length + 1));
    }
  }
}
walk(srcRoot);
check(
  offenders.length === 0,
  `src 里不得再出现浏览器侧维护码存储引用：${offenders.join(", ")}`,
);

console.log("gateway console managed contract test passed");
