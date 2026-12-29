import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import type { CustomerListItem } from "../api";
import {
  customerSectionPath,
  getActiveCustomer,
  parseCustomerRoute,
  setActiveCustomer,
} from "../customerScope";
import { useCustomers } from "../hooks";
import styles from "./ScopeSwitch.module.css";

function matchesCustomer(customer: CustomerListItem, keyword: string): boolean {
  if (customer.tenantId.toLowerCase().includes(keyword)) return true;
  if (
    customer.gatewayIds.some((gateway) =>
      gateway.toLowerCase().includes(keyword),
    )
  ) {
    return true;
  }
  return customer.externalAddresses.some((address) =>
    address.ip.toLowerCase().includes(keyword),
  );
}

interface CustomerPickerProps {
  currentTenantId: string | null;
  onPick: (tenantId: string) => void;
  onClose: () => void;
}

/**
 * 选客户弹层：点击顶栏「客户」后必须在这里显式选一个客户，才进入客户视图。
 *
 * 与 `wist-field-web` 的 TenantGate 同一取舍：**不给默认客户** —— 多客户场景下
 * 「默认第一个」就是看错客户 / 越权的来源。这里提供筛选框，按客户 / 网关 / 外部 IP 找。
 */
function CustomerPicker({
  currentTenantId,
  onPick,
  onClose,
}: CustomerPickerProps) {
  const [keyword, setKeyword] = useState("");
  const { data, isPending, isError, error } = useCustomers();
  const customers = data ?? [];
  const lastPicked = getActiveCustomer();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const filtered = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    if (!needle) return customers;
    return customers.filter((customer) => matchesCustomer(customer, needle));
  }, [customers, keyword]);

  return createPortal(
    <div
      className={styles.scrim}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-picker-title"
      >
        <header className={styles.dialogHeader}>
          <div>
            <h2 id="customer-picker-title" className={styles.dialogTitle}>
              选择客户
            </h2>
            <p className={styles.dialogHint}>
              客户视图的数据按客户隔离 ——
              先选一个客户，进入后左侧二级菜单展示该客户的节点、Agent 与外部
              IP。
            </p>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="关闭选择客户"
            title="关闭"
          >
            ✕
          </button>
        </header>

        <input
          className={styles.searchInput}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="筛选客户 / 网关 / 外部 IP"
          aria-label="筛选客户"
          autoFocus
        />

        {isError ? (
          <div className={styles.dialogError}>
            客户列表读取失败：{String(error)}（会自动重试）
          </div>
        ) : null}

        {isPending && customers.length === 0 ? (
          <div className={styles.dialogEmpty}>加载客户列表…</div>
        ) : filtered.length === 0 ? (
          <div className={styles.dialogEmpty}>
            {customers.length === 0
              ? "还没有客户：绑定网关到客户或推送 external-addresses 快照后会出现在这里。"
              : "没有匹配的客户。可换个关键词，或到平台「客户列表」查看全局。"}
          </div>
        ) : (
          <div className={styles.customerList}>
            {filtered.map((customer) => {
              const active =
                customer.tenantId === currentTenantId ||
                (currentTenantId === null && customer.tenantId === lastPicked);
              return (
                <button
                  key={customer.tenantId}
                  type="button"
                  className={
                    active
                      ? `${styles.customerOption} ${styles.customerOptionActive}`
                      : styles.customerOption
                  }
                  onClick={() => onPick(customer.tenantId)}
                >
                  <span className={styles.customerName}>
                    {customer.tenantId}
                  </span>
                  <span className={styles.customerMeta}>
                    {customer.gatewayIds.length} 个节点 ·{" "}
                    {customer.externalAddresses.length} 个外部 IP
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <footer className={styles.dialogFooter}>
          选择后进入该客户的二级菜单；可随时在顶栏切回「平台」或切换到其他客户。
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/**
 * 顶栏「平台 / 客户」切换。
 *
 * - 平台：沿用现有侧边栏导航（监控 / 运维 / 发布与升级）；
 * - 客户：点击后弹出选客户弹层，显式选择客户后才进入（`/customers/:tenantId/...`）；
 *   进入后侧边栏切换为该客户的二级菜单（节点 / Agent / 外部 IP）。
 */
export function ScopeSwitch() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const customerRoute = parseCustomerRoute(pathname);
  const scope = customerRoute ? "customer" : "platform";
  const [pickerOpen, setPickerOpen] = useState(false);

  function handlePlatform() {
    setPickerOpen(false);
    if (scope === "platform") {
      if (pathname !== "/") navigate("/");
      return;
    }
    navigate("/");
  }

  function handleCustomer() {
    setPickerOpen(true);
  }

  function handlePick(tenantId: string) {
    setActiveCustomer(tenantId);
    setPickerOpen(false);
    // 已在客户视图里切换客户时保留当前二级菜单，减少一次跳转。
    navigate(customerSectionPath(tenantId, customerRoute?.section ?? "nodes"));
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.scope} role="group" aria-label="视图切换">
        <button
          type="button"
          className={
            scope === "platform"
              ? `${styles.scopeButton} ${styles.scopeButtonActive}`
              : styles.scopeButton
          }
          aria-pressed={scope === "platform"}
          onClick={handlePlatform}
        >
          平台
        </button>
        <button
          type="button"
          className={
            scope === "customer"
              ? `${styles.scopeButton} ${styles.scopeButtonActive}`
              : styles.scopeButton
          }
          aria-pressed={scope === "customer"}
          onClick={handleCustomer}
          title={
            customerRoute
              ? `当前客户 ${customerRoute.tenantId}，点击切换客户`
              : "点击并选择客户后进入客户视图"
          }
        >
          客户
          {customerRoute ? (
            <span className={styles.scopeTenant} title={customerRoute.tenantId}>
              {customerRoute.tenantId}
            </span>
          ) : null}
        </button>
      </div>

      {pickerOpen ? (
        <CustomerPicker
          currentTenantId={customerRoute?.tenantId ?? null}
          onPick={handlePick}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
    </div>
  );
}
