import { useMemo, useState } from "react";
import type { LightAuthorization } from "../api";
import { useLightAuthorizations, useLightSettings, useUpdateLightSettings } from "../hooks";
import { Badge, ErrorBanner, PageShell, formatDateTime } from "./ui";
import type { BadgeTone } from "./ui";
import styles from "./LightAuthorizationsPage.module.css";

const STATUS_TABS = [
  { value: "", label: "全部状态" },
  { value: "pending", label: "待拉取" },
  { value: "pulled", label: "已拉取" },
  { value: "expired", label: "已过期" },
];

function statusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "待拉取";
    case "pulled":
      return "已拉取";
    case "expired":
      return "已过期";
    default:
      return status || "未知";
  }
}

function statusTone(status: string): BadgeTone {
  switch (status) {
    case "pending":
      return "amber";
    case "pulled":
      return "blue";
    case "expired":
      return "gray";
    default:
      return "gray";
  }
}

function kindLabel(kind: string): string {
  switch (kind) {
    case "internet":
      return "互联网灯塔";
    case "internal":
      return "办公灯塔";
    default:
      return kind || "未知灯塔";
  }
}

function modeLabel(mode: string): string {
  switch (mode) {
    case "existing_listener":
      return "已有监听";
    default:
      return mode || "—";
  }
}

function AuthorizationRow({ auth }: { auth: LightAuthorization }) {
  return (
    <div className={styles.row}>
      <div className={styles.rowMain}>
        <span className={styles.rowTitle}>
          <Badge tone={statusTone(auth.status)}>
            {statusLabel(auth.status)}
          </Badge>
          <span className={styles.probeId}>{auth.probeId}</span>
          <span className={styles.kindTag}>{kindLabel(auth.kind)}</span>
          <span className={styles.ports}>
            {auth.ports.length > 0
              ? `TCP ${auth.ports.join(", ")}`
              : "探测端口由调查发现"}
          </span>
        </span>
        <span className={styles.rowSub}>
          客户 <strong className={styles.strong}>{auth.tenantId}</strong>
          <span className={styles.dot}>·</span>
          灯塔 {auth.lighthouseId}
          {auth.lighthouseEndpoint ? (
            <span className={styles.endpoint}>（{auth.lighthouseEndpoint}）</span>
          ) : null}
          {auth.nodeGatewayId ? (
            <>
              <span className={styles.dot}>·</span>
              网关 {auth.nodeGatewayId}
            </>
          ) : null}
        </span>
        <span className={styles.rowSub}>
          Agent {auth.agentId}
          <span className={styles.dot}>·</span>
          环境 {auth.envId || "—"}
          <span className={styles.dot}>·</span>
          模式 {modeLabel(auth.mode)}
        </span>
      </div>

      <div className={styles.rowSide}>
        <span className={styles.time}>
          创建 {formatDateTime(auth.createdAt)}
        </span>
        <span className={styles.time}>
          过期 {formatDateTime(auth.expiresAt)}
        </span>
        {auth.pulledAt ? (
          <span className={styles.time}>
            拉取 {formatDateTime(auth.pulledAt)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** 灯塔实测开关（平台级）：客户视图不展示，避免从客户页面误改全局开关。 */
function LightSettingsSwitch() {
  const {
    data: lightSettings,
    error: lightSettingsError,
    isError: lightSettingsIsError,
  } = useLightSettings();
  const updateLightSettings = useUpdateLightSettings();
  const lightEnabled = lightSettings?.enabled ?? true;
  return (
    <>
      <div className={styles.lightSwitch}>
        <div className={styles.lightSwitchText}>
          <span className={styles.lightSwitchTitle}>灯塔实测</span>
          <span className={styles.lightSwitchDesc}>
            开启后，暴露面调查会向已注册的灯塔签发探测许可；关闭后不再入队，灯塔也拉不到新许可。切换运行态生效，不重启服务。
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={lightEnabled}
          aria-label="启用灯塔实测"
          disabled={updateLightSettings.isPending}
          className={
            lightEnabled
              ? `${styles.switchButton} ${styles.switchButtonOn}`
              : styles.switchButton
          }
          onClick={() => updateLightSettings.mutate(!lightEnabled)}
        >
          <span className={styles.switchKnob} />
          <span>{lightEnabled ? "已开启" : "已关闭"}</span>
        </button>
      </div>
      {lightSettingsIsError ? (
        <ErrorBanner>
          灯塔实测开关读取失败：{String(lightSettingsError)}（会自动重试）
        </ErrorBanner>
      ) : null}
      {updateLightSettings.isError ? (
        <ErrorBanner>
          灯塔实测开关保存失败：{String(updateLightSettings.error)}
        </ErrorBanner>
      ) : null}
    </>
  );
}

/**
 * 客户探测授权：中心签发给客户的灯塔探测许可（暴露面调查等下发时签发）。
 *
 * 数据源是中心的灯塔许可队列（file / PG 同一份语义）：每条记录对应一座灯塔的一次
 * 探测授权，按客户（tenant）、灯塔、Agent 可筛选；过期许可保留 7 天供回看。
 * 这里展示的是**中心侧的签发面**——授权发给哪个客户、灯塔拉没拉走，
 * 不展示取件号（probe_token 只给灯塔拉取用）。
 *
 * `lockedTenantId` 用于客户视图：锁住当前客户，隐藏全局开关与客户筛选，
 * 并再按 tenantId 做一道前端兜底过滤，确保不会看到其他客户的授权。
 */
export function LightAuthorizationsPage({
  lockedTenantId,
}: { lockedTenantId?: string } = {}) {
  const [status, setStatus] = useState("");
  const [tenantFilter, setTenantFilter] = useState("");
  const [lighthouseId, setLighthouseId] = useState("");
  const [agentId, setAgentId] = useState("");
  const tenantId = lockedTenantId ?? tenantFilter;
  const query = useMemo(
    () => ({
      tenantId: tenantId.trim() || undefined,
      lighthouseId: lighthouseId.trim() || undefined,
      agentId: agentId.trim() || undefined,
      limit: 200,
    }),
    [tenantId, lighthouseId, agentId],
  );
  const { data, error, isError } = useLightAuthorizations(query);
  const all = (data ?? []).filter(
    (auth) => !lockedTenantId || auth.tenantId === lockedTenantId,
  );
  const tasks = status
    ? all.filter((auth) => auth.status === status)
    : all;

  const pending = all.filter((auth) => auth.status === "pending").length;
  const pulled = all.filter((auth) => auth.status === "pulled").length;
  const expired = all.filter((auth) => auth.status === "expired").length;

  return (
    <PageShell
      title={lockedTenantId ? "客户探测授权" : "探测授权"}
      summary={
        lockedTenantId
          ? `当前客户 ${lockedTenantId} 的灯塔探测许可：每条记录对应一座灯塔的一次探测授权（暴露面调查下发时签发）。待拉取 = 灯塔尚未取件，已拉取 = 灯塔已取走并开始探测，过期后保留 7 天供回看。`
          : "中心签发给客户的灯塔探测许可：每条记录对应一座灯塔的一次探测授权（暴露面调查下发时签发）。探测端口由本次暴露面调查发现（不需要填写或选择），实测结果见灯塔探测记录。待拉取 = 灯塔尚未取件，已拉取 = 灯塔已取走并开始探测，过期后保留 7 天供回看。"
      }
    >
      <section className={styles.content}>
        {lockedTenantId ? null : <LightSettingsSwitch />}

        <div className={styles.toolbar}>
          <div
            className={styles.stateTabs}
            role="tablist"
            aria-label="授权状态"
          >
            {STATUS_TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={status === item.value}
                className={
                  status === item.value
                    ? `${styles.stateTab} ${styles.stateTabActive}`
                    : styles.stateTab
                }
                onClick={() => setStatus(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {lockedTenantId ? null : (
            <label className={styles.filter}>
              <span>客户</span>
              <input
                value={tenantFilter}
                onChange={(event) => setTenantFilter(event.target.value)}
                placeholder="全部（tenant_id）"
              />
            </label>
          )}
          <label className={styles.filter}>
            <span>灯塔</span>
            <input
              value={lighthouseId}
              onChange={(event) => setLighthouseId(event.target.value)}
              placeholder="全部（如 internal-X4）"
            />
          </label>
          <label className={styles.filter}>
            <span>Agent</span>
            <input
              value={agentId}
              onChange={(event) => setAgentId(event.target.value)}
              placeholder="全部（agent_id）"
            />
          </label>
          <span className={styles.summary}>
            共 {all.length} 条 · 待拉取 {pending} · 已拉取 {pulled} · 已过期{" "}
            {expired}
          </span>
        </div>

        {isError ? (
          <ErrorBanner>
            探测授权列表加载失败：{String(error)}（会自动重试）
          </ErrorBanner>
        ) : null}

        {tasks.length === 0 ? (
          <div className={styles.empty}>
            {isError
              ? "暂时取不到探测授权列表。"
              : "没有符合条件的探测授权。对 Agent 下发暴露面调查后，签发给各灯塔的许可会出现在这里。"}
          </div>
        ) : (
          <div className={styles.list}>
            {tasks.map((auth) => (
              <AuthorizationRow
                key={`${auth.probeId}-${auth.lighthouseId}`}
                auth={auth}
              />
            ))}
          </div>
        )}
      </section>
    </PageShell>
  );
}
