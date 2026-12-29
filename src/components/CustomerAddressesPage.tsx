import { Link, useParams } from "react-router-dom";
import { findCustomer } from "../customerScope";
import { useCustomers } from "../hooks";
import { CustomerCard } from "./CustomerCard";
import { ErrorBanner, LoadingDots, PageShell } from "./ui";
import styles from "./CustomerScopePages.module.css";

/** 客户外部 IP：当前客户收到的 external-addresses 快照明细（与平台客户列表同一份数据）。 */
export function CustomerAddressesPage() {
  const { tenantId = "" } = useParams();
  const { data: customers, isPending, isError, error } = useCustomers();
  const customer = findCustomer(customers, tenantId);

  return (
    <PageShell
      title="客户外部 IP"
      summary="当前客户的外部地址快照（来自 Atlas → Center 的 external-addresses 快照）；缺失或损坏的快照只提示，不影响客户下的节点视图。"
    >
      {isError ? (
        <ErrorBanner>
          客户列表读取失败：{String(error)}（会自动重试）
        </ErrorBanner>
      ) : null}

      {isPending && !customer ? (
        <div className={styles.state}>
          <LoadingDots />
        </div>
      ) : null}

      {!isPending && !isError && !customer ? (
        <section className={styles.content}>
          <div className={styles.empty}>
            未找到客户 <strong>{tenantId}</strong>
            ：该客户可能已解绑或不在客户目录中。请重新选择客户，或回到平台「客户列表」查看全局。
          </div>
          <div>
            <Link className={styles.link} to="/customers">
              返回平台客户列表 →
            </Link>
          </div>
        </section>
      ) : null}

      {customer ? (
        <section className={styles.content}>
          <CustomerCard customer={customer} />
        </section>
      ) : null}
    </PageShell>
  );
}
