import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// 契约测试（源码守卫）：登录页与首页分离、退出登录、网关详情页的客户/控制台入口。
//
// 本仓没有组件渲染测试环境（无 jsdom），所以用读源码的方式钉住几条容易回退的约束：
//   1. 无 token / token 被中心拒绝（authError）时 AppLayout 只渲染独立 LoginPage，不渲染首页壳；
//   2. 登录页错误提示态会清掉旧令牌并提示重新输入；
//   3. 顶栏一级「退出」清令牌 + 丢弃查询缓存；
//   4. 网关详情页头部直接展示客户 ID 与绑定状态（未绑定有提示）；
//   5. 隔离 / 归档网关禁用控制台入口，说明原因。
//
// Usage: npm run test:login-separation

function check(ok: unknown, message: string): void {
  if (!ok) throw new Error(`FAIL: ${message}`);
}

const here = dirname(fileURLToPath(import.meta.url));
const read = (relative: string) =>
  readFileSync(join(here, "..", "src", relative), "utf8");

const layout = read("components/AppLayout.tsx");
const login = read("components/LoginPage.tsx");
const statusBar = read("components/AppStatusBar.tsx");
const detail = read("components/GatewayDetailPage.tsx");
const consoleHelper = read("components/gatewayConsole.ts");

// ① 未登录 / 401 时不渲染壳
check(
  /if\s*\(!token\s*\|\|\s*authError\)\s*return\s*<LoginPage\s+invalid=\{authError\}\s*\/>/.test(
    layout,
  ),
  "AppLayout 在无 token 或中心拒绝令牌时必须只渲染 LoginPage（带上 invalid 标记）",
);
check(
  layout.indexOf("<LoginPage") !== -1 &&
    layout.indexOf("<Outlet />", layout.indexOf("<LoginPage")) !== -1,
  "AppLayout 的壳与 Outlet 必须位于登录检查之后",
);

// ② 登录页：被拒时清理旧令牌并提示重新输入
check(
  login.includes("useEffect") &&
    login.includes("clearAdminApiToken") &&
    login.includes("管理令牌无效或已过期"),
  "LoginPage 在 invalid 时必须清掉旧令牌并提示重新输入",
);
check(
  login.includes("setAdminApiToken"),
  "LoginPage 提交时必须写入令牌",
);

// ③ 退出登录：清令牌 + 丢弃查询缓存；令牌面板已移除
check(
  /function handleLogout\(\)\s*\{[\s\S]{0,160}?clearAdminApiToken\(\);[\s\S]{0,100}?queryClient\.removeQueries\(\);/.test(
    statusBar,
  ),
  "退出登录必须先清令牌再丢弃查询缓存",
);
check(
  statusBar.includes("退出登录") || statusBar.includes("退出"),
  "顶栏缺少一级退出按钮",
);
check(
  !statusBar.includes("AdminTokenControl") &&
    !layout.includes("AdminTokenControl") &&
    !statusBar.includes("AdminTokenRequired"),
  "令牌面板已移除（未登录应走独立登录页，不再在顶栏内联输入）",
);

// ④ 网关详情页：头部展示客户 ID + 绑定状态（未绑定也有提示）
check(
  detail.includes("instance.customerId") &&
    detail.includes("bindingStatusLabel(") &&
    detail.includes("未绑定客户"),
  "网关详情页头部必须展示客户 ID 与绑定状态（未绑定也要提示）",
);

// ⑤ 隔离 / 归档网关禁用控制台入口（原因由 gatewayConsole 统一提供）
check(
  consoleHelper.includes("网关已隔离，解除隔离后才能打开控制台") &&
    consoleHelper.includes("网关已归档，取消归档后才能打开控制台") &&
    detail.includes("gatewayConsoleUnavailableReason") &&
    detail.includes("consoleLinkDisabled") &&
    detail.includes("aria-disabled=\"true\""),
  "隔离 / 归档网关必须禁用控制台入口并说明原因",
);
check(
  detail.includes("gatewayConsolePath(gatewayId)"),
  "正常网关的控制台入口必须同标签页打开 /gateways/<id>/console/（经 gatewayConsolePath）",
);

console.log("center login separation contract test passed");
