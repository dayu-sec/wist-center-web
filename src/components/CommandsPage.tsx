import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  fetchAdminCommandTarget,
  fetchGatewayAgents,
  INVESTIGATION_TOPICS,
  type AdminCommandTargetView,
  type AdminCommandView,
  type AgentLightProbeOutcome,
} from "../api";
import {
  useAdminCommands,
  useCancelAdminCommand,
  useCreateAdminCommand,
  useDispatchAdminCommand,
  useDispatchAdminCommandsBatch,
  useGatewayAgentsDetailed,
  useGatewayStatusView,
  useLaunchAgentBatchCommands,
  useLaunchFactRefreshForAgents,
} from "../hooks";
import {
  ADMIN_COMMAND_KINDS,
  EMPTY_COMMAND_FORM,
  RESTART_PROCESSES,
  FACT_KINDS,
  adminCommandKindLabel,
  adminCommandStateLabel,
  adminCommandStateTone,
  adminCommandTargetStateLabel,
  adminCommandTargetStateTone,
  buildAdminCommandPayload,
  buildCreateCommandRequest,
  findAdminCommandKind,
  parseTargetIds,
  validateAllAgentsTarget,
  type CommandFormFields,
} from "./commandsForm";
import {
  Badge,
  ErrorBanner,
  PageShell,
  formatDateTime,
  LoadingDots,
} from "./ui";
import {
  investigationParamFields,
  lightProbeSummary,
  topicAvailability,
  topicLabel,
} from "./agentInvestigationPresentation";
import styles from "./CommandsPage.module.css";

// 后端只有一个 `state` 字段，但它在页面上是**两组不同的事**：
//   · 状态（相位）：指令还没结束 —— 待下发 / 排队中 / 执行中；
//   · 结果（终态）：指令已经有结论 —— 成功 / 部分成功 / 失败 / 被拒绝 / 已取消 / 已过期。
// 两组互斥（不可能又「排队中」又「成功」）：选一边会清掉另一边；两边各自有「全部」。
const PHASE_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "全部" },
  { value: "validated", label: "待下发" },
  { value: "queued", label: "排队中" },
  { value: "leased", label: "执行中" },
];

const RESULT_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "全部" },
  { value: "succeeded", label: "成功" },
  { value: "partial", label: "部分成功" },
  { value: "failed", label: "失败" },
  { value: "rejected", label: "被拒绝" },
  { value: "cancelled", label: "已取消" },
  { value: "expired", label: "已过期" },
];

/** 全体 Agent 批量：单网关（发现快照）/ 跨所选多个网关（调查 / 自检）。 */
const SINGLE_GATEWAY_SCOPE_OPTIONS = [
  { value: "one", label: "单台 Agent" },
  { value: "all", label: "该网关全体 Agent" },
];
const MULTI_GATEWAY_SCOPE_OPTIONS = [
  { value: "one", label: "单台 Agent" },
  { value: "all", label: "所选网关全体 Agent（批量）" },
];

/** 批量待下发确认条存在 sessionStorage：刷新页面也不丢「确认下发」按钮。 */
const PENDING_BATCH_STORAGE_KEY = "wist-center-web.commands.pendingBatch";

type PendingBatch = { kindLabel: string; commandIds: string[] };

function loadPendingBatch(): PendingBatch | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_BATCH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      kindLabel?: unknown;
      commandIds?: unknown;
    };
    if (typeof parsed.kindLabel !== "string") return null;
    if (!Array.isArray(parsed.commandIds)) return null;
    const commandIds = parsed.commandIds.filter(
      (item): item is string => typeof item === "string",
    );
    if (commandIds.length === 0) return null;
    return { kindLabel: parsed.kindLabel, commandIds };
  } catch {
    return null;
  }
}

function savePendingBatch(value: PendingBatch | null) {
  try {
    if (value) {
      window.sessionStorage.setItem(
        PENDING_BATCH_STORAGE_KEY,
        JSON.stringify(value),
      );
    } else {
      window.sessionStorage.removeItem(PENDING_BATCH_STORAGE_KEY);
    }
  } catch {
    // 存储不可用不影响页面（只是刷新后要重新勾）。
  }
}

/** 批量预览里最多列多少项（其余用「等」）。 */
const BATCH_PREVIEW_LIMIT = 8;

/** 预览清单的摘要（过长只列前 N 项）。 */
function previewList(items: readonly string[], limit = BATCH_PREVIEW_LIMIT): string {
  const shown = items.slice(0, limit).join("、");
  return items.length > limit ? `${shown} 等` : shown;
}

/** 批量预览的“网关/Agent”清单摘要（过长只列前 N 个）。 */
function batchPreview(
  targets: readonly { gatewayId: string; agentId: string }[],
): string {
  return previewList(targets.map((item) => `${item.gatewayId}/${item.agentId}`));
}

/** 只跟页面表单有关的字段（其余字段由 `buildAdminCommandPayload` 按 kind 取用）。 */
interface CommandCreateForm {
  kind: string;
  targetText: string;
  fields: CommandFormFields;
  reason: string;
  dispatchNow: boolean;
  /** 全体 Agent 批量：true = 按网关的 Agent 清单逐台展开成多条指令。 */
  allAgents: boolean;
}

const INITIAL_CREATE_FORM: CommandCreateForm = {
  kind: ADMIN_COMMAND_KINDS[0].kind,
  targetText: "",
  fields: { ...EMPTY_COMMAND_FORM },
  reason: "",
  dispatchNow: true,
  allAgents: false,
};

/**
 * 「指令」页：中心统一下发指令（体检 / 重启 / 立即上报 / 调查 / 自检 / 限时观测 / 事实抽取）。
 *
 * 为什么要有这一页：`/api/v1/admin/commands` 是一套完整资源（create / dispatch / cancel /
 * 逐目标回执），此前只有 API；体检和重启在节点详情页、调查在 Agent 详情页，其它指令**根本没有
 * 页面入口**。运维要回答「我刚才那条指令到底发到哪台机器、成了没有」，只能拼三张表。
 *
 * 两个关键约定（与后端同口径）：
 *   · 高危 kind（重启 / 调查 / 三条迁出通道）必须 `dispatch_now=false` 创建、再显式下发 ——
 *     页面把这步做成两步，不会一步点错；
 *   · 取消只对 `validated`（未投递）有效：已入队的行在网关队列里，没有撤回 API。
 */
export function CommandsPage() {
  const [kindFilter, setKindFilter] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("");
  const [resultFilter, setResultFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<CommandCreateForm>({
    ...INITIAL_CREATE_FORM,
    fields: { ...INITIAL_CREATE_FORM.fields },
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // 暴露面调查派发时自动签发的灯塔探测授权摘要（与 Agent 详情「调查」回执同口径）。
  const [probeViews, setProbeViews] = useState<
    { commandId: string; lightProbe: AgentLightProbeOutcome }[]
  >([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  // 批量提交前的准备阶段（读各网关 Agent 清单）： mutation 的 isPending 还没置位，
  // 不盖住的话用户双击会重复下发一整批。
  const [preparing, setPreparing] = useState(false);
  // 批量创建完的待下发指令：用户在页面上二次确认后才逐条下发。
  const [pendingBatch, setPendingBatch] = useState<PendingBatch | null>(() =>
    loadPendingBatch(),
  );
  useEffect(() => {
    savePendingBatch(pendingBatch);
  }, [pendingBatch]);

  // 状态与结果互斥，后端只接一个 `state`：选了一边就把另一边清掉。
  const stateFilter = phaseFilter || resultFilter;
  const query = useMemo(
    () => ({
      kind: kindFilter || undefined,
      state: stateFilter || undefined,
    }),
    [kindFilter, stateFilter],
  );
  const { data, error, isError, isLoading } = useAdminCommands(query);
  const commands = data ?? [];

  const statusView = useGatewayStatusView();
  const { create, dispatch, cancel } = useCommandsActions();
  const factRefreshAll = useLaunchFactRefreshForAgents();
  const agentBatch = useLaunchAgentBatchCommands();
  const dispatchBatch = useDispatchAdminCommandsBatch();

  const spec = findAdminCommandKind(createForm.kind);
  const setFormField = (key: keyof CommandFormFields, value: string) => {
    setCreateForm((current) => ({
      ...current,
      fields: { ...current.fields, [key]: value },
    }));
    setCreateError(null);
  };

  const gatewayChoices = useMemo(
    () =>
      statusView.data?.source === "real"
        ? statusView.data.data.map((gateway) => gateway.gatewayId)
        : [],
    [statusView.data],
  );
  const selectedTargets = parseTargetIds(createForm.targetText);
  // 「全体 Agent」只对声明了 supportsAllAgents 的 kind 生效；
  // 调查 / 自检 / 限时观测 / 事实抽取可跨所选多个网关，发现快照只允许单个网关。
  const allAgentsMode =
    createForm.allAgents && spec?.supportsAllAgents === true;
  const multiGatewayBatch = spec?.multiGatewayBatch === true;
  const batchGatewayIds: string[] = !allAgentsMode
    ? []
    : multiGatewayBatch
      ? selectedTargets
      : selectedTargets.length === 1
        ? [selectedTargets[0]]
        : [];
  const batchAgentsQueries = useGatewayAgentsDetailed(batchGatewayIds);
  const batchAgentsLoading =
    batchGatewayIds.length > 0 &&
    batchAgentsQueries.some((query) => query.isLoading);
  // 示例数据不能当真实 Agent 清单用（会把假 agent_id 当真去下发）。
  const batchAgentsError =
    batchAgentsQueries.find((query) => query.isError)?.error ??
    (batchAgentsQueries.some(
      (query) => query.data !== undefined && query.data.source !== "real",
    )
      ? new Error("网关 Agent 清单读取失败（当前只有示例数据）")
      : null);
  const batchTargets = batchAgentsQueries.flatMap((query, index) =>
    query.data?.source === "real"
      ? (query.data.data ?? []).map((agent) => ({
          gatewayId: batchGatewayIds[index],
          agentId: agent.agentId,
          dataManifest: agent.dataManifest ?? null,
        }))
      : [],
  );
  // 调查：按 Agent 自报的能力面 ∩ 授权先筛一道，不把注定 409 investigation_unsupported 的
  // 指令发下去（旧 agentd / 非 Linux / 未授权）。
  const investigateTopic =
    spec?.form === "investigate" ? createForm.fields.topic.trim() : "";
  const batchEligible = investigateTopic
    ? batchTargets.filter(
        (target) =>
          topicAvailability(investigateTopic, target.dataManifest).selectable,
      )
    : batchTargets;
  const batchSkipped = investigateTopic
    ? batchTargets.filter(
        (target) =>
          !topicAvailability(investigateTopic, target.dataManifest).selectable,
      )
    : [];
  const submitting =
    preparing ||
    create.isPending ||
    factRefreshAll.isPending ||
    agentBatch.isPending ||
    dispatchBatch.isPending;
  const setTargets = (ids: string[]) => {
    setCreateForm((current) => ({
      ...current,
      targetText: ids.join(", "),
    }));
    setCreateError(null);
  };
  const toggleTarget = (gatewayId: string) => {
    const selected = new Set(selectedTargets);
    if (selected.has(gatewayId)) selected.delete(gatewayId);
    else selected.add(gatewayId);
    setTargets([...selected]);
  };

  const submitCreate = async () => {
    if (submitting) return;
    const targetIds = parseTargetIds(createForm.targetText);
    if (targetIds.length === 0) {
      setCreateError("至少选择一个目标网关 id");
      return;
    }
    if (allAgentsMode) {
      setCreateError(null);
      setNotice(null);
      setProbeViews([]);
      if (!multiGatewayBatch) {
        const targetError = validateAllAgentsTarget(targetIds);
        if (targetError) {
          setCreateError(targetError);
          return;
        }
        const gatewayId = targetIds[0];
        setPreparing(true);
        let agentIds: string[] = [];
        try {
          const result = await fetchGatewayAgents(gatewayId);
          if (result.source !== "real") {
            throw new Error("网关 Agent 清单读取失败（当前只有示例数据）");
          }
          agentIds = (result.data ?? []).map((agent) => agent.agentId);
        } catch (error) {
          setPreparing(false);
          setCreateError(
            `读取网关 Agent 清单失败：${describeAdminCommandError(error)}`,
          );
          return;
        }
        if (agentIds.length === 0) {
          setPreparing(false);
          setCreateError(`网关 ${gatewayId} 下没有 Agent，无法下发全体重采`);
          return;
        }
        const dispatchNow = createForm.dispatchNow;
        try {
          const result = await factRefreshAll.mutateAsync({
            gatewayId,
            agentIds,
            reason: createForm.reason,
            dispatchNow,
          });
          if (result.created.length > 0) {
            setNotice(
              dispatchNow
                ? `已向 ${result.created.length} 台 Agent 下发「发现快照（立即重采）」（每台一条指令），状态会随网关回执更新。`
                : `已创建 ${result.created.length} 条「发现快照（立即重采）」指令（未下发），在下面列表里逐条点「立即下发」。`,
            );
          }
          if (result.failed.length > 0) {
            setCreateError(
              `以下 Agent 创建失败：${result.failed
                .map(
                  (item) =>
                    `${item.agentId}（${describeAdminCommandError(item.error)}）`,
                )
                .join("；")}`,
            );
          }
          setCreateForm((current) => ({ ...current, reason: "" }));
        } catch (error) {
          setCreateError(
            `批量下发失败：${describeAdminCommandError(error)}`,
          );
        } finally {
          setPreparing(false);
        }
        return;
      }
      // 调查 / 自检 / 限时观测 / 事实抽取：
      // 所选网关（可多个）× 各网关的全体 Agent，每个 (网关, Agent) 一条。
      const probe = buildAdminCommandPayload(createForm.kind, {
        ...createForm.fields,
        agentId: "probe",
      });
      if (probe.error || !probe.payload) {
        setCreateError(probe.error ?? "指令参数不合法");
        return;
      }
      setPreparing(true);
      const targets: { gatewayId: string; agentId: string }[] = [];
      const skipped: { gatewayId: string; agentId: string; reason: string }[] = [];
      try {
        for (const gatewayId of targetIds) {
          const result = await fetchGatewayAgents(gatewayId);
          if (result.source !== "real") {
            throw new Error(
              `网关 ${gatewayId} 的 Agent 清单读取失败（当前只有示例数据）`,
            );
          }
          for (const agent of result.data ?? []) {
            if (investigateTopic) {
              const availability = topicAvailability(
                investigateTopic,
                agent.dataManifest ?? null,
              );
              if (!availability.selectable) {
                skipped.push({
                  gatewayId,
                  agentId: agent.agentId,
                  reason: availability.reason,
                });
                continue;
              }
            }
            targets.push({ gatewayId, agentId: agent.agentId });
          }
        }
      } catch (error) {
        setPreparing(false);
        setCreateError(
          `读取 Agent 清单失败：${describeAdminCommandError(error)}`,
        );
        return;
      }
      if (targets.length === 0) {
        setPreparing(false);
        setCreateError(
          investigateTopic
            ? `所选 Agent 均无法下发题面「${topicLabel(investigateTopic)}」${
                skipped.length > 0
                  ? `：${previewList(
                      skipped.map(
                        (item) =>
                          `${item.gatewayId}/${item.agentId}（${item.reason}）`,
                      ),
                      6,
                    )}`
                  : ""
              }`
            : "所选网关下没有 Agent，无法批量下发",
        );
        return;
      }
      const kindLabel = adminCommandKindLabel(createForm.kind);
      setPendingBatch(null);
      try {
        const result = await agentBatch.mutateAsync({
          kind: createForm.kind,
          targets,
          fields: createForm.fields,
          reason: createForm.reason,
          dispatchNow: createForm.dispatchNow,
        });
        if (result.created.length > 0) {
          setPendingBatch({
            kindLabel,
            commandIds: result.created.map((item) => item.commandId),
          });
        }
        if (result.failed.length > 0) {
          setCreateError(
            `以下 Agent 创建失败：${result.failed
              .map(
                (item) =>
                  `${item.gatewayId}/${item.agentId}（${describeAdminCommandError(item.error)}）`,
              )
              .join("；")}`,
          );
        }
        if (skipped.length > 0 && result.created.length > 0) {
          setCreateError(
            `以下 Agent 被跳过（不支持 / 未授权题面「${topicLabel(investigateTopic)}」）：${previewList(
              skipped.map(
                (item) => `${item.gatewayId}/${item.agentId}（${item.reason}）`,
              ),
              6,
            )}`,
          );
        }
        setCreateForm((current) => ({ ...current, reason: "" }));
      } catch (error) {
        setCreateError(`批量创建失败：${describeAdminCommandError(error)}`);
      } finally {
        setPreparing(false);
      }
      return;
    }
    const built = buildAdminCommandPayload(createForm.kind, createForm.fields);
    if (built.error || !built.payload) {
      setCreateError(built.error ?? "指令参数不合法");
      return;
    }
    const body = buildCreateCommandRequest(
      createForm.kind,
      targetIds,
      built.payload,
      { reason: createForm.reason, dispatchNow: createForm.dispatchNow },
    );
    setCreateError(null);
    setNotice(null);
    setProbeViews([]);
    if (investigateTopic) {
      if (investigateTopic === "exposure" && targetIds.length !== 1) {
        setCreateError(
          "暴露面调查会自动签发灯塔探测授权，只支持单个目标网关：请只选择一个网关",
        );
        return;
      }
      // 单台调查也先用 Agent 自报的能力面（∩ 授权）校验，并把不在清单里的 agent_id 拦下。
      const agentId = createForm.fields.agentId.trim();
      setPreparing(true);
      try {
        for (const gatewayId of targetIds) {
          const result = await fetchGatewayAgents(gatewayId);
          if (result.source !== "real") {
            throw new Error(
              `网关 ${gatewayId} 的 Agent 清单读取失败（当前只有示例数据）`,
            );
          }
          const agent = (result.data ?? []).find(
            (item) => item.agentId === agentId,
          );
          if (!agent) {
            throw new Error(`网关 ${gatewayId} 下没有 Agent ${agentId}`);
          }
          const availability = topicAvailability(
            investigateTopic,
            agent.dataManifest ?? null,
          );
          if (!availability.selectable) {
            throw new Error(
              `Agent ${agentId}（${gatewayId}）：${availability.reason}`,
            );
          }
        }
      } catch (error) {
        setPreparing(false);
        setCreateError(describeAdminCommandError(error));
        return;
      }
      setPreparing(false);
    }
    create.mutate(
      {
        kind: body.kind,
        targetType: body.target.type,
        targetIds: body.target.ids,
        payload: body.payload,
        reason: body.reason,
        dispatchNow: body.dispatch_now,
      },
      {
        onSuccess: (command) => {
          setNotice(
            body.dispatch_now
              ? `已创建并下发（${command.commandId}），状态会随网关回执更新。`
              : `已创建（${command.commandId}），待显式下发 —— 在下面列表里点「立即下发」。`,
          );
          setProbeViews(
            command.lightProbe
              ? [{ commandId: command.commandId, lightProbe: command.lightProbe }]
              : [],
          );
          setCreateForm((current) => ({
            ...current,
            reason: "",
            fields: { ...EMPTY_COMMAND_FORM, topic: current.fields.topic },
          }));
        },
      },
    );
  };

  const confirmBatchDispatch = async () => {
    if (!pendingBatch || dispatchBatch.isPending) return;
    const { commandIds, kindLabel } = pendingBatch;
    setCreateError(null);
    setNotice(null);
    setProbeViews([]);
    try {
      const result = await dispatchBatch.mutateAsync(commandIds);
      if (result.dispatched.length > 0) {
        setNotice(
          `已下发 ${result.dispatched.length} 条「${kindLabel}」指令，状态会随网关回执更新。`,
        );
      }
      setProbeViews(result.probes);
      if (result.failed.length > 0) {
        setCreateError(
          `以下指令下发失败（仍为待下发，可在下方列表里逐条点「立即下发」）：${result.failed
            .map(
              (item) =>
                `${item.commandId}（${describeAdminCommandError(item.error)}）`,
            )
            .join("；")}`,
        );
      }
      setPendingBatch(null);
    } catch (error) {
      setCreateError(`批量下发失败：${describeAdminCommandError(error)}`);
    }
  };

  return (
    <PageShell
      title="指令"
      summary="中心统一下发给网关 / Agent 的指令：体检、重启、立即上报、调查、自检、限时观测、事实抽取。高危指令先创建、再显式下发；取消只对未下发的指令有效。"
    >
      <section className={styles.content}>
        <div className={styles.toolbar}>
          <div className={styles.filters}>
            <div className={styles.filterGroup}>
              <span className={styles.filterLabel}>种类</span>
              <div className={styles.tabs} role="tablist" aria-label="指令种类">
                <button
                  type="button"
                  role="tab"
                  aria-selected={kindFilter === ""}
                  className={kindFilter === "" ? styles.tabActive : styles.tab}
                  onClick={() => setKindFilter("")}
                >
                  全部
                </button>
                {ADMIN_COMMAND_KINDS.map((item) => {
                  const active = kindFilter === item.kind;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      title={item.hint}
                      className={active ? styles.tabActive : styles.tab}
                      onClick={() => setKindFilter(item.kind)}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className={styles.filterGroup}>
              <span className={styles.filterLabel}>状态</span>
              <div className={styles.tabs} role="tablist" aria-label="指令状态">
                {PHASE_FILTERS.map((item) => {
                  const active = phaseFilter === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={active ? styles.tabActive : styles.tab}
                      onClick={() => {
                        setPhaseFilter(item.value);
                        if (item.value) setResultFilter("");
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className={styles.filterGroup}>
              <span className={styles.filterLabel}>结果</span>
              <div className={styles.tabs} role="tablist" aria-label="指令结果">
                {RESULT_FILTERS.map((item) => {
                  const active = resultFilter === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={active ? styles.tabActive : styles.tab}
                      onClick={() => {
                        setResultFilter(item.value);
                        if (item.value) setPhaseFilter("");
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              setShowCreate((current) => !current);
              setCreateError(null);
            }}
          >
            {showCreate ? "收起新建面板" : "新建指令"}
          </button>
        </div>

        {showCreate ? (
          <div className={styles.createPanel}>
            <div className={styles.createHead}>
              <span className={styles.createTitle}>新建指令</span>
              {spec ? (
                <span className={styles.createHint}>{spec.hint}</span>
              ) : null}
            </div>

            <div className={styles.createGrid}>
              <div className={`${styles.field} ${styles.spanAll}`}>
                <span>指令种类</span>
                <ChoiceChips
                  ariaLabel="指令种类"
                  value={createForm.kind}
                  disabled={submitting}
                  options={ADMIN_COMMAND_KINDS.map((item) => ({
                    value: item.kind,
                    label: item.label,
                  }))}
                  onChange={(kind) => {
                    setCreateForm((current) => ({
                      ...current,
                      kind,
                      // 高危 kind 强制两步（创建 → 显式下发），切 kind 时复位勾选。
                      dispatchNow: findAdminCommandKind(kind)
                        ?.requiresExplicitDispatch
                        ? false
                        : true,
                      // 「全体 Agent」只属于声明了 supportsAllAgents 的 kind。
                      allAgents: false,
                    }));
                    setCreateError(null);
                  }}
                />
              </div>

              <label className={styles.field}>
                <span>目标网关（逗号分隔）</span>
                <input
                  type="text"
                  placeholder="如 gw-001, gw-002"
                  value={createForm.targetText}
                  disabled={submitting}
                  onChange={(event) => {
                    setCreateForm((current) => ({
                      ...current,
                      targetText: event.target.value,
                    }));
                    setCreateError(null);
                  }}
                />
              </label>

              {gatewayChoices.length > 0 ? (
                <div className={styles.field}>
                  <span>可用网关（点击选择）</span>
                  <div
                    className={styles.targets}
                    role="group"
                    aria-label="选择目标网关"
                  >
                    <button
                      type="button"
                      className={styles.targetChip}
                      disabled={submitting}
                      onClick={() => setTargets([...gatewayChoices])}
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      className={styles.targetChip}
                      disabled={submitting || selectedTargets.length === 0}
                      onClick={() => setTargets([])}
                    >
                      清空
                    </button>
                    {gatewayChoices.map((gatewayId) => {
                      const selected = selectedTargets.includes(gatewayId);
                      return (
                        <button
                          key={gatewayId}
                          type="button"
                          aria-pressed={selected}
                          disabled={submitting}
                          className={
                            selected
                              ? styles.targetChipActive
                              : styles.targetChip
                          }
                          onClick={() => toggleTarget(gatewayId)}
                        >
                          {selected ? "✓ " : ""}
                          {gatewayId}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            {spec?.needsAgent ? (
              <div className={styles.createGrid}>
                {spec.supportsAllAgents ? (
                  <div className={styles.field}>
                    <span>下发范围</span>
                    <ChoiceChips
                      ariaLabel="下发范围"
                      value={createForm.allAgents ? "all" : "one"}
                      disabled={submitting}
                      options={
                        multiGatewayBatch
                          ? MULTI_GATEWAY_SCOPE_OPTIONS
                          : SINGLE_GATEWAY_SCOPE_OPTIONS
                      }
                      onChange={(value) => {
                        setCreateForm((current) => ({
                          ...current,
                          allAgents: value === "all",
                        }));
                        setCreateError(null);
                      }}
                    />
                  </div>
                ) : null}
                {allAgentsMode ? (
                  <div className={styles.field}>
                    <span>全体 Agent（批量）</span>
                    <span className={styles.fieldNote}>
                      {multiGatewayBatch
                        ? selectedTargets.length === 0
                          ? "先选择至少一个目标网关（可点上方「全选」）。"
                          : batchAgentsLoading
                            ? `正在读取所选 ${selectedTargets.length} 个网关的 Agent 清单…`
                            : batchAgentsError
                              ? `读取 Agent 清单失败：${describeAdminCommandError(batchAgentsError)}`
                              : batchTargets.length === 0
                                ? "所选网关下没有 Agent。"
                                : batchEligible.length === 0
                                  ? `已选 ${selectedTargets.length} 个网关，共 ${batchTargets.length} 台 Agent，均不支持 / 未授权题面「${topicLabel(investigateTopic)}」，无法批量下发。`
                                  : `已选 ${selectedTargets.length} 个网关，共 ${batchTargets.length} 台 Agent：${batchPreview(batchEligible)}（每台一条指令）${
                                      batchSkipped.length > 0
                                        ? `；跳过 ${batchSkipped.length} 台（不支持 / 未授权题面「${topicLabel(investigateTopic)}」）`
                                        : ""
                                    }`
                        : selectedTargets.length === 0
                          ? "先选择一个目标网关。"
                          : selectedTargets.length > 1
                            ? "「该网关全体 Agent」只支持单个目标网关：请只选一个网关。"
                            : batchAgentsLoading
                              ? `正在读取网关 ${selectedTargets[0]} 的 Agent 清单…`
                              : batchAgentsError
                                ? `读取网关 ${selectedTargets[0]} 的 Agent 清单失败：${describeAdminCommandError(batchAgentsError)}`
                                : batchTargets.length === 0
                                  ? `网关 ${selectedTargets[0]} 下没有 Agent。`
                                  : `网关 ${selectedTargets[0]} 下共 ${batchTargets.length} 台：${previewList(batchTargets.map((item) => item.agentId))}（每台一条指令）`}
                    </span>
                  </div>
                ) : (
                  <label className={styles.field}>
                    <span>Agent id（网关下的一台）</span>
                    <input
                      type="text"
                      placeholder="如 agent-host-xxxx"
                      value={createForm.fields.agentId}
                      disabled={submitting}
                      onChange={(event) =>
                        setFormField("agentId", event.target.value)
                      }
                    />
                  </label>
                )}
              </div>
            ) : null}

            {spec?.form === "restart" ? (
              <div className={styles.createGrid}>
                <div className={`${styles.field} ${styles.spanAll}`}>
                  <span>重启目标</span>
                  <ChoiceChips
                    ariaLabel="重启目标"
                    value={createForm.fields.process}
                    disabled={submitting}
                    options={RESTART_PROCESSES}
                    onChange={(value) => setFormField("process", value)}
                  />
                </div>
              </div>
            ) : null}

            {spec?.form === "investigate" ? (
              <InvestigationFields
                fields={createForm.fields}
                disabled={submitting}
                onChange={setFormField}
              />
            ) : null}

            {spec?.form === "watch-flow" ? (
              <div className={styles.createGrid}>
                <label className={styles.field}>
                  <span>观测时长（秒）</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="默认 600（最大 1800）"
                    value={createForm.fields.durationSeconds}
                    disabled={submitting}
                    onChange={(event) =>
                      setFormField("durationSeconds", event.target.value)
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>目标网段（CIDR，逗号分隔）</span>
                  <input
                    type="text"
                    placeholder="可空：默认内网几段"
                    value={createForm.fields.cidrs}
                    disabled={submitting}
                    onChange={(event) =>
                      setFormField("cidrs", event.target.value)
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>目标端口（逗号分隔）</span>
                  <input
                    type="text"
                    placeholder="可空：默认常见端口"
                    value={createForm.fields.ports}
                    disabled={submitting}
                    onChange={(event) =>
                      setFormField("ports", event.target.value)
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>网卡（可选）</span>
                  <input
                    type="text"
                    placeholder="如 eth0"
                    value={createForm.fields.ifname}
                    disabled={submitting}
                    onChange={(event) =>
                      setFormField("ifname", event.target.value)
                    }
                  />
                </label>
              </div>
            ) : null}

            {spec?.form === "fact-extract" ? (
              <div className={styles.createGrid}>
                <div className={styles.field}>
                  <span>事实类型</span>
                  <ChoiceChips
                    ariaLabel="事实类型"
                    value={createForm.fields.factKind}
                    disabled={submitting}
                    options={FACT_KINDS}
                    onChange={(value) => setFormField("factKind", value)}
                  />
                </div>
                <label className={styles.field}>
                  <span>最多条目数</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="可空（agentd 默认）"
                    value={createForm.fields.maxEntries}
                    disabled={submitting}
                    onChange={(event) =>
                      setFormField("maxEntries", event.target.value)
                    }
                  />
                </label>
              </div>
            ) : null}

            <div className={styles.createGrid}>
              <label className={`${styles.field} ${styles.spanAll}`}>
                <span>原因（可选，留痕）</span>
                <input
                  type="text"
                  placeholder="为什么发这条指令"
                  value={createForm.reason}
                  maxLength={200}
                  disabled={submitting}
                  onChange={(event) =>
                    setCreateForm((current) => ({
                      ...current,
                      reason: event.target.value,
                    }))
                  }
                />
              </label>
            </div>

            <div className={styles.createFoot}>
              {spec?.requiresExplicitDispatch ? (
                <span className={styles.twoStepHint}>
                  {allAgentsMode && multiGatewayBatch
                    ? "批量模式：先为每台 Agent 各建一条（待下发），确认无误后点「确认下发」逐条下发。"
                    : "这类指令是两步：先创建（待下发），确认无误后在列表里点「立即下发」。"}
                </span>
              ) : (
                <label className={styles.checkbox}>
                  <input
                    type="checkbox"
                    checked={createForm.dispatchNow}
                    disabled={submitting}
                    onChange={(event) =>
                      setCreateForm((current) => ({
                        ...current,
                        dispatchNow: event.target.checked,
                      }))
                    }
                  />
                  创建后立即下发
                </label>
              )}
              <button
                type="button"
                className={styles.primaryButton}
                disabled={submitting}
                onClick={() => {
                  void submitCreate();
                }}
              >
                {submitting
                  ? "提交中…"
                  : allAgentsMode && multiGatewayBatch
                    ? "批量创建指令"
                    : "创建指令"}
              </button>
            </div>

            {createError ? (
              <div className={styles.error}>{createError}</div>
            ) : null}
            {create.isError ? (
              <ErrorBanner>
                创建失败：{describeAdminCommandError(create.error)}
              </ErrorBanner>
            ) : null}
          </div>
        ) : null}

        {notice ? <div className={styles.notice}>{notice}</div> : null}
        {probeViews.length > 0 ? (
          <div className={styles.probeList}>
            {probeViews.map(({ commandId, lightProbe }) => (
              <div
                key={commandId}
                className={
                  lightProbe.queued ? styles.probeNotice : styles.probeMuted
                }
              >
                <code>{commandId}</code>：{lightProbeSummary(lightProbe)}
                {lightProbe.queued ? (
                  <Link
                    className={styles.probeLink}
                    to="/light-authorizations"
                  >
                    查看探测授权 →
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
        {pendingBatch ? (
          <div className={`${styles.notice} ${styles.batchConfirm}`}>
            <span>
              已为 {pendingBatch.commandIds.length} 台 Agent 创建「{pendingBatch.kindLabel}」指令（待下发）；确认无误后点右侧「确认下发」逐条下发。
            </span>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={dispatchBatch.isPending}
              onClick={() => {
                void confirmBatchDispatch();
              }}
            >
              {dispatchBatch.isPending
                ? "下发中…"
                : `确认下发（${pendingBatch.commandIds.length} 条）`}
            </button>
            <button
              type="button"
              className={styles.targetChip}
              disabled={dispatchBatch.isPending}
              onClick={() => setPendingBatch(null)}
            >
              暂不下发
            </button>
          </div>
        ) : null}

        {isLoading && commands.length === 0 ? <LoadingDots /> : null}
        {isError && commands.length === 0 ? (
          <ErrorBanner>
            读取指令失败：{describeAdminCommandError(error)}
          </ErrorBanner>
        ) : null}
        {commands.length === 0 && !isLoading && !isError ? (
          <div className={styles.empty}>
            {showCreate
              ? "还没有匹配的指令：填写上面的表单创建第一条。"
              : "还没有匹配的指令。点右上角「新建指令」下发第一条。"}
          </div>
        ) : null}

        <ul className={styles.list}>
          {commands.map((command) => (
            <CommandRow
              key={command.commandId}
              command={command}
              expanded={expanded === command.commandId}
              onToggle={() =>
                setExpanded((current) =>
                  current === command.commandId ? null : command.commandId,
                )
              }
              onDispatch={() => {
                setNotice(null);
                setProbeViews([]);
                dispatch.mutate(
                  { commandId: command.commandId },
                  {
                    onSuccess: (updated) => {
                      setNotice(`已下发（${command.commandId}）。`);
                      setProbeViews(
                        updated.lightProbe
                          ? [
                              {
                                commandId: command.commandId,
                                lightProbe: updated.lightProbe,
                              },
                            ]
                          : [],
                      );
                    },
                  },
                );
              }}
              onCancel={() => {
                setNotice(null);
                cancel.mutate(command.commandId, {
                  onSuccess: () =>
                    setNotice(`已取消（${command.commandId}）。`),
                });
              }}
              dispatchPending={
                dispatch.isPending &&
                dispatch.variables?.commandId === command.commandId
              }
              cancelPending={
                cancel.isPending && cancel.variables === command.commandId
              }
              actionError={
                (dispatch.isError &&
                  dispatch.variables?.commandId === command.commandId) ||
                (cancel.isError && cancel.variables === command.commandId)
                  ? describeAdminCommandError(
                      dispatch.isError &&
                        dispatch.variables?.commandId === command.commandId
                        ? dispatch.error
                        : cancel.error,
                    )
                  : null
              }
            />
          ))}
        </ul>
      </section>
    </PageShell>
  );
}

/** 把三个 mutation 打包：页面里只用一个 hook，避免一堆重复样板。 */
function useCommandsActions() {
  const create = useCreateAdminCommand();
  const dispatch = useDispatchAdminCommand();
  const cancel = useCancelAdminCommand();
  return { create, dispatch, cancel };
}

function InvestigationFields({
  fields,
  disabled,
  onChange,
}: {
  fields: CommandFormFields;
  disabled: boolean;
  onChange: (key: keyof CommandFormFields, value: string) => void;
}) {
  const topicSpec = INVESTIGATION_TOPICS.find(
    (item) => item.id === fields.topic,
  );
  // 与 Agent 详情「调查」面板同一份字段定义（标签 / placeholder / 上下限一致）。
  const paramFields = investigationParamFields(fields.topic);
  return (
    <>
      <div className={styles.createGrid}>
        <div className={`${styles.field} ${styles.spanAll}`}>
          <span>调查题面</span>
          <ChoiceChips
            ariaLabel="调查题面"
            value={fields.topic}
            disabled={disabled}
            options={INVESTIGATION_TOPICS.map((item) => ({
              value: item.id,
              label: item.label,
            }))}
            onChange={(value) => onChange("topic", value)}
          />
          {topicSpec ? (
            <span className={styles.fieldNote}>{topicSpec.hint}</span>
          ) : null}
        </div>
      </div>
      {paramFields.length > 0 ? (
        <div className={styles.createGrid}>
          {paramFields.map((field) => (
            <FieldInput
              key={field.key}
              label={field.label}
              placeholder={field.placeholder}
              value={fields[field.key]}
              disabled={disabled}
              numeric={field.kind === "integer"}
              min={field.min}
              max={field.max}
              onChange={(value) => onChange(field.key, value)}
            />
          ))}
        </div>
      ) : null}
      {fields.topic === "exposure" ? (
        <div className={styles.topicHint}>
          暴露面调查会自动向灯塔签发探测授权（与 Agent 详情「调查」同口径），灯塔只实测本次调查发现的监听端口；可在「探测授权」页查看。
        </div>
      ) : null}
    </>
  );
}

function ChoiceChips({
  value,
  options,
  disabled = false,
  ariaLabel,
  onChange,
}: {
  value: string;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
  ariaLabel: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className={styles.choiceChips} role="group" aria-label={ariaLabel}>
      {options.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            className={active ? styles.choiceChipActive : styles.choiceChip}
            onClick={() => onChange(item.value)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

function FieldInput({
  label,
  placeholder,
  value,
  disabled,
  numeric = false,
  min,
  max,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  disabled: boolean;
  numeric?: boolean;
  min?: number;
  max?: number;
  onChange: (value: string) => void;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type={numeric ? "number" : "text"}
        placeholder={placeholder}
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function CommandRow({
  command,
  expanded,
  onToggle,
  onDispatch,
  onCancel,
  dispatchPending,
  cancelPending,
  actionError,
}: {
  command: AdminCommandView;
  expanded: boolean;
  onToggle: () => void;
  onDispatch: () => void;
  onCancel: () => void;
  dispatchPending: boolean;
  cancelPending: boolean;
  actionError: string | null;
}) {
  const canAct = command.state === "validated";
  return (
    <li className={styles.item}>
      <div className={styles.itemMain}>
        <div className={styles.itemTitle}>
          <Badge tone={adminCommandStateTone(command.state)}>
            {adminCommandStateLabel(command.state)}
          </Badge>
          <span className={styles.kindLabel}>
            {adminCommandKindLabel(command.kind)}
          </span>
          <code className={styles.kindRaw}>{command.kind}</code>
        </div>

        <code className={styles.commandId} title={command.commandId}>
          {command.commandId}
        </code>

        <div className={styles.meta}>
          {command.reason ? (
            <span>原因：{command.reason}</span>
          ) : null}
          {command.requestedBy ? (
            <span>发起人：{command.requestedBy}</span>
          ) : null}
          {command.target.ids.length > 0 ? (
            <span>
              目标：
              {command.target.ids.map((id, index) => (
                <span key={id}>
                  {index > 0 ? "、" : ""}
                  <Link
                    className={styles.link}
                    to={`/gateways/${encodeURIComponent(id)}`}
                  >
                    {id}
                  </Link>
                </span>
              ))}
            </span>
          ) : null}
        </div>

        {command.lastError ? (
          <div className={styles.itemError}>{command.lastError}</div>
        ) : null}

        {command.targets.length > 0 ? (
          <div className={styles.targetsBlock}>
            <div className={styles.targetsHead}>
              <span>目标回执（{command.targets.length}）</span>
              <button
                type="button"
                className={styles.detailToggle}
                onClick={onToggle}
              >
                {expanded ? "收起原始回执" : "查看原始回执"}
              </button>
            </div>
            <div className={styles.targetsList}>
              {command.targets.map((target) => (
                <TargetLine key={target.targetCommandId} target={target} />
              ))}
            </div>
          </div>
        ) : null}

        {expanded
          ? command.targets.map((target) => (
              <TargetDetail
                key={target.targetCommandId}
                commandId={command.commandId}
                targetCommandId={target.targetCommandId}
                targetId={target.targetId}
              />
            ))
          : null}

        {actionError ? (
          <div className={styles.itemError}>操作失败：{actionError}</div>
        ) : null}
      </div>

      <div className={styles.itemSide}>
        <span className={styles.time}>
          创建 {formatDateTime(command.createdAt)}
        </span>
        {command.expiresAt ? (
          <span className={styles.time}>
            到期 {formatDateTime(command.expiresAt)}
          </span>
        ) : null}
        {canAct ? (
          <div className={styles.itemActions}>
            <button
              type="button"
              className={styles.dispatchButton}
              disabled={dispatchPending || cancelPending}
              onClick={onDispatch}
            >
              {dispatchPending ? "下发中…" : "立即下发"}
            </button>
            <button
              type="button"
              className={styles.cancelButton}
              disabled={dispatchPending || cancelPending}
              onClick={onCancel}
            >
              {cancelPending ? "取消中…" : "取消"}
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function TargetLine({ target }: { target: AdminCommandTargetView }) {
  return (
    <div className={styles.targetLine}>
      <Badge tone={adminCommandTargetStateTone(target.state)}>
        {adminCommandTargetStateLabel(target.state)}
      </Badge>
      <Link
        className={styles.link}
        to={`/gateways/${encodeURIComponent(target.targetId)}`}
      >
        {target.targetId}
      </Link>
      <span className={styles.targetMeta}>
        投递 {target.attempts} 次
        {target.resultStatus !== null ? ` · HTTP ${target.resultStatus}` : ""}
      </span>
      {target.resultError ? (
        <span className={styles.targetError}>{target.resultError}</span>
      ) : null}
    </div>
  );
}

/** 展开时按需读单目标的原始回执体（诊断用）。 */
function TargetDetail({
  commandId,
  targetCommandId,
  targetId,
}: {
  commandId: string;
  targetCommandId: string;
  targetId: string;
}) {
  const detail = useQuery({
    queryKey: ["admin-command-target", commandId, targetCommandId],
    queryFn: () => fetchAdminCommandTarget(commandId, targetCommandId),
    retry: false,
  });
  return (
    <div className={styles.targetDetail}>
      <div className={styles.targetDetailHead}>
        目标 <code>{targetId}</code> 的原始回执
      </div>
      {detail.isLoading ? (
        <div className={styles.targetMeta}>读取中…</div>
      ) : detail.isError ? (
        <div className={styles.itemError}>
          读取回执失败：{describeAdminCommandError(detail.error)}
        </div>
      ) : detail.data?.resultBody ? (
        <pre className={styles.resultBody}>
          {prettyBody(detail.data.resultBody)}
        </pre>
      ) : (
        <div className={styles.targetMeta}>这条投递还没有回执体。</div>
      )}
    </div>
  );
}

function prettyBody(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const COMMAND_ERROR_LABELS: Record<string, string> = {
  command_kind_not_allowed:
    "这个指令种类不能这样下发（高危种类必须先创建再显式下发）",
  command_kind_unknown: "中心不认识这个指令种类（版本未对齐）",
  command_payload_invalid: "指令参数不适用于这个种类或取值越界",
  command_target_not_found: "目标网关不存在，或目标列表为空",
  command_target_limit_exceeded: "单条指令最多 50 个目标（更大批量走发布计划）",
  command_state_conflict:
    "指令当前状态不允许这个操作（只有待下发的指令能取消 / 下发）",
  command_not_found: "指令不存在（可能已被清理）",
  command_store_unavailable: "中心指令存储不可用",
  command_idempotency_conflict: "同一个幂等键被用于了不同内容",
  idempotency_key_required: "缺少幂等键（页面会自动生成，重试请刷新）",
  gateway_archived: "网关已归档，不再接受下发",
  gateway_not_found: "网关不存在",
  agent_not_found: "中心还没见过这台 Agent（等它上报一次状态）",
  agent_investigate_unsupported:
    "该网关的 gwlinkd 版本太旧，不支持下发调查（需 ≥ 0.22）",
  gwlinkd_unsupported: "该网关的 gwlinkd 版本太旧，不认识这个指令",
  rate_limited: "请求过于频繁，稍后再试",
};

function describeAdminCommandError(error: unknown): string {
  if (error && typeof error === "object") {
    const maybe = error as { code?: string; status?: number; detail?: string };
    const code = maybe.code ?? "";
    const mapped = COMMAND_ERROR_LABELS[code];
    if (mapped) return `${mapped}${maybe.detail ? `：${maybe.detail}` : ""}`;
    if (maybe.status !== undefined) {
      return `请求失败（${code || maybe.status}）${maybe.detail ? `：${maybe.detail}` : ""}`;
    }
    if (error instanceof Error && error.message) return error.message;
  }
  return String(error);
}
