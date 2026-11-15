import { useEffect, useState, type FormEvent } from "react";
import {
  useBindGatewayCustomer,
  useGatewayBindCommand,
  useGatewayBindingHistory,
  useReleaseGatewayWpInsId,
} from "../hooks";
import {
  Badge,
  ErrorBanner,
  FormField,
  FormStack,
  LoadingDots,
  PrimaryButton,
  ReceiptCard,
  SectionCard,
  TextInput,
  bindingStatusLabel,
  formatDateTime,
} from "./ui";
import { commandStateLabel, commandStateTone } from "./gatewayOps";
import {
  WP_INS_ID_MAX,
  WP_INS_ID_MIN,
  parseWpInsId,
  wpInsIdLabel,
} from "./wpInsId";
import styles from "./GatewayCustomerBindPanel.module.css";

/** 详情页已有的**当前**绑定事实（来自实例列表视图，10s 轮询）。 */
export interface CurrentBinding {
  customerId?: string | null;
  status?: string | null;
  revision?: number | null;
  /** wparse 事件号的实例段（`WP_INS_ID`）；旧后端不返回。 */
  wpInsId?: number | null;
  /** 实例号显式释放的时刻 / 操作者；非空 = 已释放。 */
  wpInsIdReleasedAt?: string | null;
  wpInsIdReleasedBy?: string | null;
  /** 网关归档时刻；非空 = 已归档（只有已归档网关可释放实例号）。 */
  archivedAt?: string | null;
  appliedRevision?: number | null;
  appliedAt?: string | null;
  lastError?: string | null;
  reportedTenantId?: string | null;
}

/** 绑定客户到网关实例；详情页传入 gatewayId 时只允许编辑客户信息。 */
export function GatewayCustomerBindPanel({
  gatewayId,
  current,
}: {
  gatewayId?: string;
  /** 当前绑定（详情页从实例视图带给；不传就只显示表单与回执）。 */
  current?: CurrentBinding;
}) {
  const mutation = useBindGatewayCustomer();
  const release = useReleaseGatewayWpInsId();
  // 表单级错误（原生 min/max 已拦一层；这里兜底“浏览器没拦住的非法值”）。
  const [formError, setFormError] = useState<string | null>(null);
  const currentGatewayId = gatewayId?.trim() ?? "";
  // 切换网关时清掉上一台的释放回执 / 表单错误，避免串台。
  const resetRelease = release.reset;
  useEffect(() => {
    resetRelease();
    setFormError(null);
  }, [currentGatewayId, resetRelease]);
  // 换绑审计：只有详情页（已知 gatewayId）能查；10s 轮询随实例列表一起刷新。
  const history = useGatewayBindingHistory(currentGatewayId);
  const events = [...(history.data?.data ?? [])].reverse();
  // 旧中心没有这个路由：`fetchOrFallback` 回落成示例数据（空数组）—— 要说清是「不支持」，
  // 不能让人以为「从来没绑过」。
  const historyUnsupported = history.data?.source === "example";
  // 下发记录：绑定是**远程命令**，POST 只回绑定事实；命令有没有被取走、回执是什么、
  // 数据面真的生效没，只在这里能看（在飞时 1.5s 追一次，到终态停）。
  const bindCommand = useGatewayBindCommand(currentGatewayId);
  const lastCommand = bindCommand.data?.data ?? null;
  // 旧中心没有这个路由：`fetchOrFallback` 回落成“没有记录”—— 要和“从未下发”分开说。
  const commandUnsupported = bindCommand.data?.source === "example";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const wpInsId = parseWpInsId(String(data.get("wpInsId") ?? ""));
    if (wpInsId === null) {
      setFormError(
        `实例号必须是 ${WP_INS_ID_MIN}..=${WP_INS_ID_MAX} 之间的整数（wparse 事件号实例段）`,
      );
      return;
    }
    setFormError(null);
    mutation.mutate({
      gatewayId: currentGatewayId || String(data.get("gatewayId") ?? ""),
      customerId: String(data.get("customerId") ?? ""),
      wpInsId,
      // 绑定接口仍要求 requested_by；当前管理端没有独立用户字段，沿用默认管理身份。
      requestedBy: "admin",
    });
  }

  const binding = mutation.data;

  /** 车道展示：已释放时把时刻 / 操作者一并带上（避免把“已释放”误读成“仍占用”）。 */
  function laneLabel(
    lane: number | null | undefined,
    releasedAt: string | null | undefined,
    releasedBy: string | null | undefined,
  ): string {
    const base = wpInsIdLabel(lane);
    if (!releasedAt) return base;
    const by = releasedBy ? ` · ${releasedBy}` : "";
    return `${base}（已释放${by} · ${formatDateTime(releasedAt)}）`;
  }

  function handleRelease() {
    if (!currentGatewayId) return;
    const confirmed = window.confirm(
      `确认释放网关 ${currentGatewayId} 的实例号 ${wpInsIdLabel(current?.wpInsId)}？\n` +
        "释放后其他网关可以使用该实例号；该网关若重新上线，中心会自动分配一个空闲实例号。",
    );
    if (!confirmed) return;
    release.mutate({ gatewayId: currentGatewayId, requestedBy: "admin" });
  }
  // 「当前绑定」只读卡片：版本 / 生效时间 / 失败原因（设计 §7.6 要求看得见）。
  const currentFields: [string, string][] = [];
  if (current?.customerId) {
    currentFields.push(
      ["客户 ID", current.customerId],
      ["状态", bindingStatusLabel(current.status)],
      ["绑定版本", current.revision ? String(current.revision) : "—"],
      [
        "实例号（wp_ins_id）",
        laneLabel(current.wpInsId, current.wpInsIdReleasedAt, current.wpInsIdReleasedBy),
      ],
      [
        "生效版本",
        current.appliedRevision === null ||
        current.appliedRevision === undefined
          ? "未生效"
          : String(current.appliedRevision),
      ],
      [
        "最近生效时间",
        current.appliedAt ? formatDateTime(current.appliedAt) : "—",
      ],
      ["最近错误", current.lastError ?? "—"],
    );
    if (current.reportedTenantId) {
      currentFields.push(["网关自报 tenant_id", current.reportedTenantId]);
    }
  }

  return (
    <SectionCard
      title="绑定客户"
      subtitle="为 GateWay 管理实例绑定客户 ID，建立实例与客户的归属关系；绑定后由中心下发到网关数据面（tenant_id）。不支持解绑，换绑会递增绑定版本并触发数据面重新加载。实例号（wp_ins_id）决定 wparse 事件号的实例段：多站点汇到同一中心时必须互不相同。"
    >
      {currentFields.length > 0 ? (
        <ReceiptCard title="当前绑定" fields={currentFields} />
      ) : null}
      <form onSubmit={handleSubmit}>
        <FormStack
          actions={
            <PrimaryButton type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "绑定中…" : "绑定客户"}
            </PrimaryButton>
          }
        >
          {!currentGatewayId ? (
            <FormField label="网关 ID" hint="例如：gw-001">
              <TextInput
                name="gatewayId"
                required
                placeholder="请输入网关 ID"
              />
            </FormField>
          ) : null}
          <FormField label="客户 ID" hint="例如：cust-acme">
            <TextInput name="customerId" required placeholder="请输入客户 ID" />
          </FormField>
          <FormField
            label="实例号（wp_ins_id）"
            hint={`wparse 事件号的实例段，${WP_INS_ID_MIN}..=${WP_INS_ID_MAX}；全中心唯一，冲突会被中心拒绝（409）`}
          >
            <TextInput
              name="wpInsId"
              type="number"
              inputMode="numeric"
              required
              min={WP_INS_ID_MIN}
              max={WP_INS_ID_MAX}
              step={1}
              defaultValue={current?.wpInsId ?? ""}
              placeholder={`${WP_INS_ID_MIN}..=${WP_INS_ID_MAX}`}
            />
          </FormField>
        </FormStack>
      </form>
      {formError ? <ErrorBanner>{formError}</ErrorBanner> : null}
      {mutation.error ? (
        <ErrorBanner>绑定失败：{String(mutation.error)}</ErrorBanner>
      ) : null}
      {currentGatewayId && current?.customerId && current.archivedAt ? (
        current.wpInsIdReleasedAt ? (
          <p className={styles.historyEmpty}>
            实例号已释放，可被其他网关重新绑定；这台网关若重新上线，中心会自动分配一个空闲实例号。
          </p>
        ) : (
          <div className={styles.history}>
            <div className={styles.historyTitle}>释放实例号</div>
            <div className={styles.historyHint}>
              仅已归档（离线）网关可释放。释放后该实例号不再参与全中心唯一性校验，
              可以被其他网关绑定。
            </div>
            <PrimaryButton
              type="button"
              onClick={handleRelease}
              disabled={release.isPending}
            >
              {release.isPending ? "释放中…" : "释放实例号"}
            </PrimaryButton>
            {release.error ? (
              <ErrorBanner>释放失败：{String(release.error)}</ErrorBanner>
            ) : null}
          </div>
        )
      ) : null}
      {binding ? (
        <ReceiptCard
          title="绑定回执"
          fields={[
            ["网关 ID", binding.gatewayId],
            ["客户 ID", binding.customerId],
            [
              "实例号（wp_ins_id）",
              laneLabel(
                binding.wpInsId,
                binding.wpInsIdReleasedAt,
                binding.wpInsIdReleasedBy,
              ),
            ],
            ["状态", bindingStatusLabel(binding.status)],
            ["绑定版本", String(binding.revision)],
            [
              "生效版本",
              binding.appliedRevision === null
                ? "未生效"
                : String(binding.appliedRevision),
            ],
            [
              "生效时间",
              binding.appliedAt ? formatDateTime(binding.appliedAt) : "—",
            ],
            ["最近错误", binding.lastError ?? "—"],
            ["绑定时间", formatDateTime(binding.boundAt)],
          ]}
        />
      ) : null}
      {binding && binding.wpInsId === null ? (
        <p className={styles.historyEmpty}>
          中心未回执实例号（<code>wp_ins_id</code>）：当前中心版本还不会保存 / 下发该参数，这次绑定只生效了客户身份。
        </p>
      ) : null}
      {currentGatewayId ? (
        <div className={styles.history}>
          <div className={styles.historyTitle}>下发记录</div>
          <div className={styles.historyHint}>
            绑定是异步远程命令：中心入队 → 网关轮询取走 → 落地 <code>.env</code>{" "}
            并重启 wparse → 回执。 下面是最新一条 <code>bind-tenant</code>{" "}
            命令的真实状态（在飞时自动刷新）。
          </div>
          {bindCommand.isLoading ? <LoadingDots /> : null}
          {bindCommand.error ? (
            <ErrorBanner>
              下发记录加载失败：{String(bindCommand.error)}
            </ErrorBanner>
          ) : null}
          {commandUnsupported ? (
            <p className={styles.historyEmpty}>
              中心版本较旧，不提供下发记录（只有绑定状态）。
            </p>
          ) : null}
          {!bindCommand.isLoading && !commandUnsupported && !lastCommand ? (
            <p className={styles.historyEmpty}>
              还没有下发记录（绑定后自动入队一条 `bind-tenant`）。
            </p>
          ) : null}
          {lastCommand ? (
            <ReceiptCard
              title="最近一次下发"
              fields={[
                ["命令", <code key="id">{lastCommand.commandId}</code>],
                [
                  "队列状态",
                  <Badge key="state" tone={commandStateTone(lastCommand.state)}>
                    {commandStateLabel(lastCommand.state)}
                  </Badge>,
                ],
                [
                  "回执状态",
                  lastCommand.responseStatus === null
                    ? "—"
                    : String(lastCommand.responseStatus),
                ],
                [
                  // 队列 done 不等于数据面生效：`.env` 写了但没有生效命令时也会 done。
                  "数据面",
                  lastCommand.wparseApplied === true
                    ? "已生效（wparse 已重启）"
                    : lastCommand.wparseApplied === false
                      ? "未生效"
                      : "—",
                ],
                ...(lastCommand.reason
                  ? [["未生效原因", lastCommand.reason] as [string, string]]
                  : []),
                ...(lastCommand.error
                  ? [["网关错误", lastCommand.error] as [string, string]]
                  : []),
                ["下发时间", formatDateTime(lastCommand.requestedAt)],
                ["最近更新", formatDateTime(lastCommand.updatedAt)],
              ]}
            />
          ) : null}
        </div>
      ) : null}

      {currentGatewayId ? (
        <div className={styles.history}>
          <div className={styles.historyTitle}>换绑审计</div>
          <div className={styles.historyHint}>
            绑定表只保留最新值；这里按时间倒序展示“谁在什么时候把该网关绑到哪个客户”。
            同一客户的重复绑定不改变归属，不单独记录。
          </div>
          {history.isLoading ? <LoadingDots /> : null}
          {history.error ? (
            <ErrorBanner>换绑审计加载失败：{String(history.error)}</ErrorBanner>
          ) : null}
          {historyUnsupported ? (
            <p className={styles.historyEmpty}>
              中心版本较旧，暂不支持换绑审计（接口未提供）。
            </p>
          ) : null}
          {!history.isLoading &&
          !history.error &&
          !historyUnsupported &&
          events.length === 0 ? (
            <p className={styles.historyEmpty}>暂无绑定记录。</p>
          ) : null}
          {events.length > 0 ? (
            <ul className={styles.eventList}>
              {events.map((event) => (
                <li
                  key={`${event.at}-${event.revision}-${event.customerId}`}
                  className={styles.event}
                >
                  <span className={styles.customer}>{event.customerId}</span>
                  {event.previousCustomerId ? (
                    event.previousCustomerId === event.customerId ? (
                      <span className={styles.previous}>← 同客户换车道</span>
                    ) : (
                      <span className={styles.previous}>
                        ← 换绑自 {event.previousCustomerId}
                      </span>
                    )
                  ) : (
                    <span className={styles.previous}>首次绑定</span>
                  )}
                  <span className={styles.previous}>
                    v{event.revision} · {event.requestedBy || "未知操作者"}
                  </span>
                  <span className={styles.meta}>
                    {formatDateTime(event.at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </SectionCard>
  );
}
