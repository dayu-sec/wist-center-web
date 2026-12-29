import { useMemo, useState } from "react";
import { useCustomers } from "../hooks";
import { CustomerCard } from "./CustomerCard";
import { ErrorBanner, PageShell } from "./ui";
import styles from "./CustomersPage.module.css";

/**
 * 客户列表：中心已知客户（网关绑定 + 收到 Atlas 快照的客户目录）及其外部 IP。
 *
 * 外部 IP 来自 Atlas → Center 的 `external-addresses` 快照；只读展示，缺失 / 损坏时
 * 保留客户行并显示提示（源自服务端的 warnings / errors）。
 */
export function CustomersPage() {
  const [keyword, setKeyword] = useState("");
  const { data, error, isError, isPending } = useCustomers();
  const customers = data ?? [];
  const filtered = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    if (!needle) return customers;
    return customers.filter((customer) => {
      if (customer.tenantId.toLowerCase().includes(needle)) return true;
      if (
        customer.gatewayIds.some((gateway) =>
          gateway.toLowerCase().includes(needle),
        )
      ) {
        return true;
      }
      return customer.externalAddresses.some((address) =>
        address.ip.toLowerCase().includes(needle),
      );
    });
  }, [customers, keyword]);

  const totalAddresses = customers.reduce(
    (total, customer) => total + customer.externalAddresses.length,
    0,
  );

  return (
    <PageShell
      title="客户列表"
      summary="中心已知客户及其外部 IP（来自 Atlas → Center 的 external-addresses 快照）。客户来源合并了网关-客户绑定与已收到快照的租户目录；缺失或损坏的快照只提示，不影响其他客户。"
    >
      <section className={styles.content}>
        {isError ? (
          <ErrorBanner>
            客户列表读取失败：{String(error)}（会自动重试）
          </ErrorBanner>
        ) : null}
        <div className={styles.toolbar}>
          <label className={styles.filter}>
            <span>筛选</span>
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="客户 / 网关 / 外部 IP"
            />
          </label>
          <span className={styles.summary}>
            共 {customers.length} 个客户 · {totalAddresses} 个外部 IP
          </span>
        </div>

        {isPending && customers.length === 0 ? (
          <div className={styles.empty}>加载中…</div>
        ) : filtered.length === 0 ? (
          <div className={styles.empty}>
            {customers.length === 0
              ? "还没有客户：绑定网关到客户或推送 external-addresses 快照后会出现在这里。"
              : "没有匹配的客户或外部 IP。"}
          </div>
        ) : (
          <div className={styles.list}>
            {filtered.map((customer) => (
              <CustomerCard
                key={customer.tenantId}
                customer={customer}
                showEnterLink
              />
            ))}
          </div>
        )}
      </section>
    </PageShell>
  );
}
