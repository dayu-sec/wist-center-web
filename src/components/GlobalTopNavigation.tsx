import { NavLink, useLocation } from "react-router-dom";
import { customerSectionPath, parseCustomerRoute } from "../customerScope";
import styles from "./GlobalTopNavigation.module.css";
import { VersionFooter } from "./VersionFooter";

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
}

function IconOverview() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <rect x="1.6" y="1.6" width="5.2" height="5.2" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9.2" y="1.6" width="5.2" height="5.2" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="1.6" y="9.2" width="5.2" height="5.2" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9.2" y="9.2" width="5.2" height="5.2" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconAgents() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <circle cx="8" cy="4.2" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3.4 13.2c0-2.2 2-3.6 4.6-3.6s4.6 1.4 4.6 3.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="2.2" cy="6.4" r="1.3" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="13.8" cy="6.4" r="1.3" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function IconInstance() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <rect x="1.8" y="2.4" width="12.4" height="4.6" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="1.8" y="9" width="12.4" height="4.6" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="4.6" cy="4.7" r="0.9" fill="currentColor" />
      <circle cx="4.6" cy="11.3" r="0.9" fill="currentColor" />
    </svg>
  );
}

function IconRelease() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path d="M8 1.8 14 5v6L8 14.2 2 11V5Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M2 5l6 3.2L14 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M8 8.2v6" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconPackage() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <rect x="2" y="7.4" width="12" height="6.4" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4.2 7.4V5.2h7.6v2.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M6.2 5.2V3.4h3.6v1.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function IconPackageAdd() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <rect x="1.6" y="7.4" width="9.8" height="6.4" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3.8 7.4V5.2h5.4v2.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M12.4 2.4v6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M9.4 5.4h6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconApprove() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.4 8.2 7.2 10l3.4-3.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconJobs() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path d="M2.4 4.2h11.2M2.4 8h11.2M2.4 11.8h7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconCommand() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path d="M3 3.4 7.4 8 3 12.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.6 12.2h4.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconProbe() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <circle cx="7" cy="7" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="7" cy="7" r="1.4" fill="currentColor" />
      <path d="M10.4 10.4 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconHealth() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path
        d="M1.8 8h3l1.6-3.2L9 11.2 10.6 8h3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
    </svg>
  );
}

function IconCustomers() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <rect x="2.2" y="2.4" width="11.6" height="3.6" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2.2" y="7.4" width="11.6" height="2.4" rx="1" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <rect x="2.2" y="11.2" width="11.6" height="2.4" rx="1" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="4.6" cy="4.2" r="0.8" fill="currentColor" />
      <circle cx="4.6" cy="8.6" r="0.8" fill="currentColor" />
      <circle cx="4.6" cy="12.4" r="0.8" fill="currentColor" />
    </svg>
  );
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "监控",
    items: [
      { to: "/", label: "节点态势", icon: <IconOverview />, end: true },
      { to: "/agents", label: "Agent 总览", icon: <IconAgents />, end: true },
      // 客户列表不再放平台侧边栏：客户相关视图统一从顶栏「客户」选择客户后进入。
      // 中心签发给客户的探测授权（暴露面调查的灯塔许可）——监控组里只读回看。
      {
        to: "/light-authorizations",
        label: "探测授权",
        icon: <IconProbe />,
        end: true,
      },
      { to: "/interfaces", label: "接口说明", icon: <IconHealth />, end: true },
    ],
  },
  {
    label: "运维",
    items: [
      { to: "/instance", label: "节点管理", icon: <IconInstance />, end: true },
      // 任务队列放在运维组：它回答的是「中心现在在忙什么 / 刚才为什么失败」，
      // 与「发什么版本」是两件事。
      { to: "/jobs", label: "任务队列", icon: <IconJobs />, end: true },
      // 指令：中心统一下发给网关 / Agent 的指令（体检 / 重启 / 调查 / 自检 / 观测 / 事实抽取）。
      { to: "/commands", label: "指令", icon: <IconCommand />, end: true },
    ],
  },
  {
    label: "发布与升级",
    items: [
      { to: "/packages", label: "制品管理", icon: <IconPackage />, end: true },
      {
        to: "/packages/add",
        label: "制品录入",
        icon: <IconPackageAdd />,
        end: true,
      },
      { to: "/release", label: "发布计划", icon: <IconRelease />, end: true },
      {
        to: "/release/execute",
        label: "发布执行",
        icon: <IconApprove />,
      },
    ],
  },
];

// 客户视图的二级菜单：只展示当前客户自己的节点 / Agent / 外部 IP。
function customerNavGroups(
  tenantId: string,
): { label: string; items: NavItem[] }[] {
  return [
    {
      label: "客户",
      items: [
        {
          to: customerSectionPath(tenantId, "nodes"),
          label: "节点",
          icon: <IconOverview />,
          end: true,
        },
        {
          to: customerSectionPath(tenantId, "agents"),
          label: "Agent",
          icon: <IconAgents />,
          end: true,
        },
        {
          to: customerSectionPath(tenantId, "light-authorizations"),
          label: "探测授权",
          icon: <IconProbe />,
          end: true,
        },
        {
          to: customerSectionPath(tenantId, "addresses"),
          label: "外部 IP",
          icon: <IconCustomers />,
          end: true,
        },
      ],
    },
  ];
}

interface GlobalTopNavigationProps {
  children?: React.ReactNode;
}

/**
 * 左侧全局导航：品牌 + 业务导航分组 + 贴底的版本块。
 *
 * Admin Token 不在这里 —— 它是**会话语境**的凭证：未登录只显示独立登录页，登录后退出按钮在
 * 右上角状态条，与本项目的 `wist-gateway-web` 保持一致。
 */
export function GlobalTopNavigation({
  children,
}: GlobalTopNavigationProps) {
  const { pathname } = useLocation();
  const customerRoute = parseCustomerRoute(pathname);
  const navGroups = customerRoute
    ? customerNavGroups(customerRoute.tenantId)
    : NAV_GROUPS;

  return (
    <aside className={styles.container}>
      {children ?? (
        <>
          <div className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              {/* 三格蜂巢（与 /favicon.svg 同一套几何）—— 一眼区别于网关的单格立方体。 */}
              <svg viewBox="0 0 20 20" width="17" height="17">
                <g
                  fill="none"
                  stroke="#fff"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                >
                  <path d="M10 2.39 13.77 4.565v4.35L10 11.09 6.23 8.915v-4.35Z" />
                  <path d="M6.23 8.915 10 11.09v4.35L6.23 17.615 2.46 15.44v-4.35Z" />
                  <path d="M13.77 8.915 17.54 11.09v4.35L13.77 17.615 10 15.44v-4.35Z" />
                </g>
              </svg>
            </span>
            <span className={styles.brandCopy}>
              <span className={styles.brandText}>WistCenter</span>
              <span className={styles.brandSub}>全局控制中心</span>
            </span>
          </div>

          {customerRoute ? (
            <div className={styles.customerContext}>
              <span className={styles.customerContextLabel}>当前客户</span>
              <span
                className={styles.customerContextId}
                title={customerRoute.tenantId}
              >
                {customerRoute.tenantId}
              </span>
            </div>
          ) : null}

          <nav className={styles.links} aria-label="主导航">
            {navGroups.map((group) => (
              <div className={styles.navGroup} key={group.label}>
                <span className={styles.navLabel}>{group.label}</span>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => {
                      // 客户节点详情（/customers/:t/gateways/:id...）仍归属「节点」二级菜单。
                      const active = customerRoute
                        ? item.to.endsWith(`/${customerRoute.section}`)
                        : isActive;
                      return active
                        ? `${styles.link} ${styles.active}`
                        : styles.link;
                    }}
                  >
                    <span className={styles.linkIcon}>{item.icon}</span>
                    {item.label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          {/* 左下角常驻版本块：前端 + 后端版本（吸底，见 VersionFooter.module.css）。 */}
          <VersionFooter />
        </>
      )}
    </aside>
  );
}
