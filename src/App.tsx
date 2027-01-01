import { Routes, Route, Navigate, useParams } from "react-router-dom";

import { AppLayout } from "./components/AppLayout";
import { AgentFleetPage } from "./components/AgentFleetPage";
import { LightAuthorizationsPage } from "./components/LightAuthorizationsPage";
import { CustomerLightAuthorizationsPage } from "./components/CustomerLightAuthorizationsPage";
import { CustomersPage } from "./components/CustomersPage";
import { CustomerNodesPage } from "./components/CustomerNodesPage";
import { CustomerAgentsPage } from "./components/CustomerAgentsPage";
import { CustomerAddressesPage } from "./components/CustomerAddressesPage";
import { customerSectionPath } from "./customerScope";
import { GatewayListPage } from "./components/GatewayListPage";
import { GatewayDetailPage } from "./components/GatewayDetailPage";
import { AgentDetailPage } from "./components/AgentDetailPage";
import { GatewayInstancePage } from "./components/GatewayInstancePage";
import { GatewayInstanceDetailPage } from "./components/GatewayInstanceDetailPage";
import { JobsPage } from "./components/JobsPage";
import { CommandsPage } from "./components/CommandsPage";
import { OpenApiAvailabilityPage } from "./components/OpenApiAvailabilityPage";
import { PackageListPage } from "./components/PackageListPage";
import { PackageAddPage } from "./components/PackageAddPage";
import { ReleasePage } from "./components/ReleasePage";
import { UpgradePlanApprovePage } from "./components/UpgradePlanApprovePage";

/** `/customers/:tenantId` 及其未知子路径统一进入该客户的「节点」二级菜单。 */
function CustomerEntryRedirect() {
  const { tenantId = "" } = useParams();
  return <Navigate to={customerSectionPath(tenantId, "nodes")} replace />;
}

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<GatewayListPage />} />
        {/* 中心级 Agent 总览：版本分布 + 按 agentd_id / IP / 主机名定位详情页。 */}
        <Route path="/agents" element={<AgentFleetPage />} />
        {/* 客户探测授权：中心签发给客户的灯塔探测许可（只读，含过期历史 7 天）。 */}
        <Route path="/light-authorizations" element={<LightAuthorizationsPage />} />
        {/* 客户列表：中心已知客户及其外部 IP（来自 Atlas → Center 外部地址快照）。 */}
        <Route path="/customers" element={<CustomersPage />} />
        {/* 客户视图（顶栏「客户」选中客户后进入）：路径带租户，刷新 / 分享可还原。
            二级菜单：节点 / Agent / 外部 IP，全部只展示当前客户的数据。 */}
        <Route
          path="/customers/:tenantId"
          element={<CustomerEntryRedirect />}
        />
        <Route
          path="/customers/:tenantId/nodes"
          element={<CustomerNodesPage />}
        />
        <Route
          path="/customers/:tenantId/agents"
          element={<CustomerAgentsPage />}
        />
        <Route
          path="/customers/:tenantId/light-authorizations"
          element={<CustomerLightAuthorizationsPage />}
        />
        <Route
          path="/customers/:tenantId/addresses"
          element={<CustomerAddressesPage />}
        />
        {/* 客户视图内的节点 / Agent 详情：复用平台详情页，但保留客户路由与二级菜单。 */}
        <Route
          path="/customers/:tenantId/gateways/:gatewayId"
          element={<GatewayDetailPage />}
        />
        <Route
          path="/customers/:tenantId/gateways/:gatewayId/agents/:agentId"
          element={<AgentDetailPage />}
        />
        <Route
          path="/customers/:tenantId/gateways/:gatewayId/:tab"
          element={<GatewayDetailPage />}
        />
        <Route
          path="/customers/:tenantId/*"
          element={<CustomerEntryRedirect />}
        />
        {/* 网关详情分四个 tab（状态 / 绑定客户 / 运行时控制 / 升级）：
            每个分区都是独立路由，刷新、分享链接、浏览器后退都能回到同一张页。 */}
        <Route path="/gateways/:gatewayId" element={<GatewayDetailPage />} />
        <Route
          path="/gateways/:gatewayId/:tab"
          element={<GatewayDetailPage />}
        />
        {/* 单台 Agent 的详情（采集授权 / 调查数据）：比上面多一段，不会与 `:tab` 冲突。 */}
        <Route
          path="/gateways/:gatewayId/agents/:agentId"
          element={<AgentDetailPage />}
        />
        <Route path="/instance" element={<GatewayInstancePage />} />
        {/* 任务队列：中心执行的异步后台任务（远程包下载等），排队中可取消。 */}
        <Route path="/jobs" element={<JobsPage />} />
        {/* 指令：中心统一下发给网关 / Agent 的指令（体检 / 重启 / 调查 / 自检 / 观测 / 事实抽取）。 */}
        <Route path="/commands" element={<CommandsPage />} />
        {/* 开放面（第三方调查 API）的自查：探活 + OpenAPI 清单 + curl 示例。
            路径**不能**以 `/api` 开头：dev / 生产都把 `/api` 前缀反代给中心。 */}
        <Route path="/interfaces" element={<OpenApiAvailabilityPage />} />
        <Route
          path="/instance/:gatewayId"
          element={<GatewayInstanceDetailPage />}
        />
        {/* 安装包管理（已托管包列表 / 状态）与安装包录入分开：
            /packages 看已托管包，/packages/add 录入来源（镜像制品）。
            发布另见 /release（把包装出去）。 */}
        <Route path="/packages" element={<PackageListPage />} />
        <Route path="/packages/add" element={<PackageAddPage />} />
        <Route path="/release" element={<ReleasePage />} />
        <Route path="/release/execute" element={<UpgradePlanApprovePage />} />
        {/* 旧地址兼容：`/upgrade-plan` 系列统一重定向到新的发布路由。 */}
        <Route
          path="/upgrade-plan"
          element={<Navigate to="/release" replace />}
        />
        <Route
          path="/upgrade-plan/approve"
          element={<Navigate to="/release/execute" replace />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
