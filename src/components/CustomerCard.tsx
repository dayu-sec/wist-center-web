import { Link } from "react-router-dom";
import type { CustomerExternalAddress, CustomerListItem } from "../api";
import { customerSectionPath } from "../customerScope";
import { Badge, formatDateTime } from "./ui";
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
        {address.provider ? <span>来源 {address.provider}</span> : null}
        {address.externalRef ? <span>引用 {address.externalRef}</span> : null}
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

/** 单个客户的卡片：客户 ID + 绑定网关 + 外部 IP 快照（列表页与客户视图共用）。 */
export function CustomerCard({
  customer,
  showEnterLink = false,
}: {
  customer: CustomerListItem;
  /** 平台客户列表里显示「进入客户视图」入口；客户视图自身不再重复。 */
  showEnterLink?: boolean;
}) {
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
          {showEnterLink ? (
            <Link
              className={styles.enterLink}
              to={customerSectionPath(customer.tenantId, "nodes")}
              title={`进入客户 ${customer.tenantId} 的客户视图`}
            >
              进入客户视图 →
            </Link>
          ) : null}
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
