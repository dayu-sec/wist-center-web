import { Link, useParams } from "react-router-dom";
import { findCustomer } from "../customerScope";
import { useCustomers } from "../hooks";
import { ErrorBanner, LoadingDots, PageShell } from "./ui";
import { LightAuthorizationsPage } from "./LightAuthorizationsPage";
import styles from "./CustomerScopePages.module.css";

/** 客户视图 · 探测授权：锁定当前客户，只展示该客户的灯塔探测许可。 */
export function CustomerLightAuthorizationsPage() {
  const { tenantId = "" } = useParams();
  const { data: customers, isPending, isError, error } = useCustomers();
  const customer = findCustomer(customers, tenantId);

  if (!customer) {
    return (
      <PageShell title="客户探测授权">
        {isError ? (
          <ErrorBanner>
            客户列表读取失败：{String(error)}（会自动重试）
          </ErrorBanner>
        ) : null}
        {isPending ? (
          <div className={styles.state}>
            <LoadingDots />
          </div>
        ) : null}
        {!isPending && !isError ? (
          <section className={styles.content}>
            <div className={styles.empty}>
              未找到客户 <strong>{tenantId}</strong>
              ：该客户可能已解绑或不在客户目录中。请重新选择客户，或返回平台首页。
            </div>
            <div>
              <Link className={styles.link} to="/">
                返回平台首页 →
              </Link>
            </div>
          </section>
        ) : null}
      </PageShell>
    );
  }

  return <LightAuthorizationsPage lockedTenantId={tenantId} />;
}
