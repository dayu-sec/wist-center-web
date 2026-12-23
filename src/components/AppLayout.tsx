import { Outlet } from "react-router-dom";
import { useAdminToken, useAuthErrorSignal } from "../hooks";
import { AppStatusBar } from "./AppStatusBar";
import { GlobalTopNavigation } from "./GlobalTopNavigation";
import { LoginPage } from "./LoginPage";
import styles from "./AppLayout.module.css";

/**
 * 应用级外壳：左侧侧边栏（品牌 + 导航 + 版本）+ 右侧内容区（顶部常驻状态条上带主题开关与退出）。
 * 内容区顶部常驻全局状态条（面包屑 / 轮询状态 / 手动刷新），
 * 各页面通过子路由渲染进 <Outlet />。
 *
 * 未登录（无 token）或 token 被中心拒绝（401）时不渲染首页壳，只显示独立登录页。
 */
export function AppLayout() {
  const token = useAdminToken();
  const authError = useAuthErrorSignal();
  if (!token || authError) return <LoginPage invalid={authError} />;
  return (
    <div className={styles.shell}>
      <GlobalTopNavigation />
      <div className={styles.body}>
        <AppStatusBar />
        <main className={styles.main}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
