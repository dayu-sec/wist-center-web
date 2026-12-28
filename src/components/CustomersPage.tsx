import { useMemo, useState } from "react";
import type { CustomerExternalAddress, CustomerListItem } from "../api";
import { useCustomers } from "../hooks";
import { Badge, ErrorBanner, PageShell, formatDateTime } from "./ui";
import type { BadgeTone } from "./ui";
import styles from "./CustomersPage.module.css";

function kindLabel(kind: string): string {
  switch (kind) {
    case "eip":
      return "EIP";
    case "wan_ip":
      return "公网 IP";
    case "eni_public_ip":
      return "ENI 公网 IP";
    case "nat_public_ip":
      return "NAT 公网 IP";
    case "load_balancer_vip":
      return "负载均衡 VIP";
    case "unknown":
      return "未知类型";
    default:
      return kind || "未知类型";
  }
}

function sharingLabel(sharing: string): string {
  switch (sharing) {
    case "dedicated":
      return "独占";
    case "shared":
      return "共享";
    case "unknown":
      return "共享未知";
    default:
      return sharing || "共享未知";
  }
}

function sharingTone(sharing: string): BadgeTone {
  switch (sharing) {
    case "dedicated":
      return "green";
    case "shared":
      return "amber";
    default:
      return "gray";
  }
}

function AddressRow({ address }: { address: CustomerExternalAddress }) {
  return (
    <div className={styles.addressRow}>
      <div className={styles.addressMain}>
        <span className={styles.ip}>{address.ip}</span>
        <span className={styles.kindTag}>{kindLabel(address.kind)}</span>
        <Badge tone={sharingTone(address.sharing)}>
          {sharingLabel(address.sharing)}
        </Badge>
      </div>
      <div className={styles.addressMeta}>
        {address.provider ? (
          <span>来源 {address.provider}</span>
        ) : null}
        {address.externalRef ? (
          <span>引用 {address.externalRef}</span>
        ) : null}
        {address.portHints.length > 0 ? (
          <span>端口提示 TCP {address.portHints.join(", ")}</span>
        ) : null}
        {!address.provider &&
        !address.externalRef &&
        address.portHints.length === 0 ? (
          <span>无额外元信息</span>
        ) : null}
      </div>
    </div>
  );
}

function CustomerCard({ customer }: { customer: CustomerListItem }) {
  const addresses = customer.externalAddresses;
  return (
    <div className={styles.customerCard}>
      <div className={styles.customerHeader}>
        <div className={styles.customerTitle}>
          <span className={styles.tenantId}>{customer.tenantId}</span>
          <Badge tone="blue">{addresses.length} 个外部 IP</Badge>
          {customer.gatewayIds.length > 0 ? (
            <span className={styles.gatewayMeta}>
              网关 {customer.gatewayIds.join(", ")}
            </span>
          ) : (
            <span className={styles.gatewayMeta}>暂无绑定网关</span>
          )}
        </div>
        <div className={styles.customerTimes}>
          <span>
            快照接收{" "}
            {customer.receivedAt ? formatDateTime(customer.receivedAt) : "—"}
          </span>
          <span>
            观测{" "}
            {customer.observedAt ? formatDateTime(customer.observedAt) : "—"}
          </span>
        </div>
      </div>

      {addresses.length > 0 ? (
        <div className={styles.addresses}>
          {addresses.map((address) => (
            <AddressRow key={address.ip} address={address} />
          ))}
        </div>
      ) : (
        <div className={styles.empty}>
          {customer.errors.length > 0
            ? "外部地址快照解析失败，暂无可用 IP"
            : "暂无外部 IP（客户尚未推送 external-addresses 快照）"}
        </div>
      )}

      {customer.errors.length > 0 ? (
        <div className={styles.errorList}>
          {customer.errors.map((error) => (
            <div key={error}>错误：{error}</div>
          ))}
        </div>
      ) : null}
      {customer.warnings.length > 0 ? (
        <div className={styles.warningList}>
          {customer.warnings.map((warning) => (
            <div key={warning}>提示：{warning}</div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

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
              <CustomerCard key={customer.tenantId} customer={customer} />
            ))}
          </div>
        )}
      </section>
    </PageShell>
  );
}
