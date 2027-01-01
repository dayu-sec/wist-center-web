import { useState } from "react";
import { Link } from "react-router-dom";
import {
  INVESTIGATION_TOPICS,
  type AgentDataManifest,
  type AgentInvestigationTask,
} from "../api/admin";
import {
  useAgentInvestigationContent,
  useAgentInvestigations,
  useLaunchAgentInvestigation,
} from "../hooks";
import { formatRelativeTime } from "./ui";
import {
  EMPTY_INVESTIGATION_FORM,
  buildInvestigationLaunchInput,
  describeDispatchError,
  describeLaunchError,
  evidenceLabel,
  lightProbeSummary,
  outcomeLabel,
  outcomeTone,
  prettyJson,
  stateLabel,
  topicAvailability,
  topicLabel,
  type InvestigationFormFields,
} from "./agentInvestigationPresentation";
import styles from "./AgentInvestigationPanel.module.css";

/**
 * Agent 详情页的「调查」块：发起一次只读取证，并看它跑到哪、报告到没到。
 *
 * 三段分开说（设计 §7）：中心知道的是**任务状态**（网关随 60s 机队上报带上来），
 * 报告正文在证据库（按 `command_id` 取）。所以「在扫」「报告同步中」「证据服务不可达」
 * 是三种不同的现实，不能糊成一句「没有结果」。
 *
 * 为什么不做成弹窗式向导：调查是一次性、低频、需要留痕的动作；页面上就地选题目 + 二次确认
 * 已经足够，多一层向导只会让「上一次跑到哪」更难看到。
 */
export function AgentInvestigationPanel({
  gatewayId,
  agentId,
  manifest = null,
}: {
  gatewayId: string;
  agentId: string;
  /** 数据清单里的授权与能力面：用于锁住本机不可下发的题面。 */
  manifest?: AgentDataManifest | null;
}) {
  const [topic, setTopic] = useState<string>("disk");
  const [form, setForm] = useState<InvestigationFormFields>({
    ...EMPTY_INVESTIGATION_FORM,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [openCommandId, setOpenCommandId] = useState<string | null>(null);

  const investigations = useAgentInvestigations(gatewayId, agentId);
  const launch = useLaunchAgentInvestigation();
  const tasks = investigations.data?.tasks ?? [];
  const topics = INVESTIGATION_TOPICS.map((item) => ({
    ...item,
    availability: topicAvailability(item.id, manifest),
  }));
  const selectableTopics = topics.filter((item) => item.availability.selectable);
  const effectiveTopic = selectableTopics.some((item) => item.id === topic)
    ? topic
    : (selectableTopics[0]?.id ?? null);
  const selected = topics.find((item) => item.id === effectiveTopic);
  const updateForm = (key: keyof InvestigationFormFields, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormError(null);
  };

  const submit = () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    if (!effectiveTopic) return;
    const built = buildInvestigationLaunchInput(effectiveTopic, form, reason);
    if (built.error || !built.input) {
      setFormError(built.error ?? "调查参数不合法");
      return;
    }
    setFormError(null);
    launch.mutate(
      { gatewayId, agentId, ...built.input },
      {
        onSuccess: () => {
          setReason("");
          setForm({ ...EMPTY_INVESTIGATION_FORM });
        },
      },
    );
  };

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.topics} role="group" aria-label="调查题目">
          {topics.map((item) => {
            const active = item.id === effectiveTopic;
            const reasonSuffix = item.availability.selectable
              ? ""
              : ` — ${item.availability.reason}`;
            return (
              <button
                key={item.id}
                type="button"
                className={active ? styles.topicActive : styles.topic}
                aria-pressed={active}
                title={`${item.label} — ${item.hint}${reasonSuffix}`}
                disabled={!item.availability.selectable || launch.isPending}
                onClick={() => {
                  setTopic(item.id);
                  setFormError(null);
                  setConfirming(false);
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <div className={styles.launchBar}>
          <input
            className={styles.reason}
            placeholder="为什么查（可选，留痕）"
            value={reason}
            maxLength={200}
            onChange={(event) => setReason(event.target.value)}
          />
          <button
            type="button"
            className={confirming ? styles.confirm : styles.launch}
            disabled={launch.isPending || !effectiveTopic}
            onClick={submit}
          >
            {launch.isPending
              ? "下发中…"
              : confirming
                ? `确认发起${selected ? `「${selected.label}」` : ""}调查`
                : "发起调查"}
          </button>
          {confirming ? (
            <button
              type="button"
              className={styles.cancel}
              onClick={() => setConfirming(false)}
            >
              取消
            </button>
          ) : null}
        </div>
      </div>
      <div className={styles.hint}>
        {selected?.hint}。调查在客户机上跑几十秒到两分钟，报告只进证据库；
        这里看到的是任务进度，正文按需读取。
        {effectiveTopic === "exposure" ? (
          <>
            {" "}
            暴露面调查会自动向灯塔签发探测授权，灯塔只实测本次调查发现到的监听端口；可在{" "}
            <Link className={styles.probeLink} to="/light-authorizations">
              探测授权
            </Link>{" "}
            页查看。
          </>
        ) : null}
      </div>

      {effectiveTopic === "disk" ? (
        <div className={styles.fields}>
          <ParamField
            label="列前 N 条"
            placeholder="默认 10（最大 50）"
            value={form.top}
            min={1}
            max={50}
            disabled={launch.isPending}
            onChange={(value) => updateForm("top", value)}
          />
          <ParamField
            label="最小文件大小（字节）"
            placeholder="可空"
            value={form.minSize}
            min={0}
            disabled={launch.isPending}
            onChange={(value) => updateForm("minSize", value)}
          />
          <ParamField
            label="扫描深度"
            placeholder="默认 16（最大 64）"
            value={form.depth}
            min={1}
            max={64}
            disabled={launch.isPending}
            onChange={(value) => updateForm("depth", value)}
          />
          <ParamField
            label="最长秒数"
            placeholder="默认 120（最大 300）"
            value={form.maxSeconds}
            min={1}
            max={300}
            disabled={launch.isPending}
            onChange={(value) => updateForm("maxSeconds", value)}
          />
        </div>
      ) : null}

      {effectiveTopic === "logins" ? (
        <div className={styles.fields}>
          <label className={styles.field}>
            <span>来源 IP / CIDR</span>
            <input
              type="text"
              placeholder="10.0.0.0/24"
              value={form.source}
              disabled={launch.isPending}
              onChange={(event) => updateForm("source", event.target.value)}
            />
          </label>
          <ParamField
            label="起始时间（unix 秒）"
            placeholder="可空"
            value={form.since}
            min={0}
            disabled={launch.isPending}
            onChange={(value) => updateForm("since", value)}
          />
          <ParamField
            label="每节最多 N 条"
            placeholder="默认 50（最大 200）"
            value={form.limit}
            min={1}
            max={200}
            disabled={launch.isPending}
            onChange={(value) => updateForm("limit", value)}
          />
        </div>
      ) : null}

      {effectiveTopic === "weak-passwords" ? (
        <div className={styles.fields}>
          <ParamField
            label="最多核对 N 个账号"
            placeholder="默认 200（由 gateway 夹紧上限）"
            value={form.limit}
            min={1}
            disabled={launch.isPending}
            onChange={(value) => updateForm("limit", value)}
          />
          <ParamField
            label="最长秒数"
            placeholder="默认 120（最大 300）"
            value={form.maxSeconds}
            min={1}
            max={300}
            disabled={launch.isPending}
            onChange={(value) => updateForm("maxSeconds", value)}
          />
        </div>
      ) : null}

      {effectiveTopic === null ? (
        <div className={styles.warn}>
          当前没有可下发的调查面：这台机器可能还没被授权，或 agentd 还没上报调查能力。
        </div>
      ) : null}
      {formError ? <div className={styles.error}>{formError}</div> : null}

      {launch.error ? (
        <div className={styles.error}>
          {describeLaunchError(launch.error)}
        </div>
      ) : null}
      {launch.isSuccess ? (
        <div className={styles.notice}>
          已下发（<code>{launch.data.commandId}</code>），状态会随网关上自动更新。
          {launch.data.lightProbe ? (
            <div
              className={
                launch.data.lightProbe.queued
                  ? styles.probeNotice
                  : styles.probeMuted
              }
            >
              {lightProbeSummary(launch.data.lightProbe)}
              {launch.data.lightProbe.queued ? (
                <Link
                  className={styles.probeLink}
                  to="/light-authorizations"
                >
                  查看探测授权 →
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 网关拒绝时不会有任务上报：只有中心命令回执能说清为什么没反应。 */}
      {investigations.data?.lastDispatch?.resultError ? (
        <div className={styles.error}>
          上次下发未成功：
          {describeDispatchError(investigations.data.lastDispatch.resultError)}
        </div>
      ) : null}

      {investigations.isLoading ? (
        <div className={styles.empty}>读取调查任务…</div>
      ) : tasks.length === 0 ? (
        <div className={styles.empty}>
          {investigations.data?.lastDispatch
            ? waitingText(
                investigations.data.reportedAt,
                investigations.data.lastDispatch.requestedAt,
              )
            : "还没有调查过这台机器。"}
          <div className={styles.emptyHint}>
            最近 3 条、7 天内的任务会显示在这里；更早的请到证据库按 `command_id` 查。
          </div>
        </div>
      ) : (
        <ul className={styles.list}>
          {tasks.map((task) => (
            <TaskRow
              key={task.commandId}
              task={task}
              open={openCommandId === task.commandId}
              onToggle={() =>
                setOpenCommandId((current) =>
                  current === task.commandId ? null : task.commandId,
                )
              }
              gatewayId={gatewayId}
              agentId={agentId}
            />
          ))}
        </ul>
      )}

      {investigations.error ? (
        <div className={styles.error}>
          读取任务状态失败：{String(investigations.error)}
        </div>
      ) : null}
    </div>
  );
}

function TaskRow({
  task,
  open,
  onToggle,
  gatewayId,
  agentId,
}: {
  task: AgentInvestigationTask;
  open: boolean;
  onToggle: () => void;
  gatewayId: string;
  agentId: string;
}) {
  const label = topicLabel(task.topic);
  const evidence = task.evidence;
  // `succeeded` 不再加一个绿徽标：「已回执」已经是这个意思。
  const outcome = task.outcome === "succeeded" ? null : outcomeLabel(task.outcome);
  const tone = outcomeTone(task.outcome);
  return (
    <li className={styles.item}>
      <div className={styles.itemHead}>
        <span className={styles.name}>{label}</span>
        <span className={`${styles.state} ${stateClass(task.state)}`}>
          {stateLabel(task.state)}
        </span>
        {outcome ? (
          <span
            className={`${styles.outcome} ${tone === "crit" ? styles.outcomeCrit : styles.outcomeWarn}`}
            title={task.detail ?? undefined}
          >
            {outcome}
          </span>
        ) : null}
      </div>
      <div className={styles.meta}>
        <span>{formatRelativeTime(task.requestedAt)}</span>
        <code>{task.commandId}</code>
        {task.detail ? <span>{task.detail}</span> : null}
      </div>
      <div className={styles.evidence}>
        <span className={evidence.available ? styles.evidenceOk : styles.evidenceMuted}>
          {evidenceLabel(evidence)}
        </span>
        {evidence.available ? (
          <button type="button" className={styles.reportLink} onClick={onToggle}>
            {open ? "收起报告" : "查看报告"}
          </button>
        ) : null}
      </div>
      {open ? (
        <ReportBody gatewayId={gatewayId} agentId={agentId} commandId={task.commandId} />
      ) : null}
    </li>
  );
}

function ReportBody({
  gatewayId,
  agentId,
  commandId,
}: {
  gatewayId: string;
  agentId: string;
  commandId: string;
}) {
  const content = useAgentInvestigationContent(gatewayId, agentId, commandId);
  if (content.isLoading) {
    return <div className={styles.empty}>读取报告…</div>;
  }
  if (content.error) {
    return <div className={styles.error}>{String(content.error)}</div>;
  }
  return <pre className={styles.report}>{prettyJson(content.data)}</pre>;
}

/**
 * 已下发但还没有任务行时的提示。
 *
 * 把「网关多久没收到这台机器的状态」端出来 —— 这正是最多的那种情况：命令排在网关，
 * 机器/agentd 没在跑，而中心只能看到「等」。`reportedAt` 是网关随状态上报带上来的
 * `last_seen_at`，它比任何猜测都准。
 */
function waitingText(reportedAt: string | null, requestedAt: string): string {
  const requested = Date.parse(requestedAt);
  const since = Number.isFinite(requested)
    ? Math.max(0, Math.round((Date.now() - requested) / 60_000))
    : null;
  const seen = reportedAt ? Date.parse(reportedAt) : NaN;
  const offlineMinutes = Number.isFinite(seen)
    ? Math.max(0, Math.round((Date.now() - seen) / 60_000))
    : null;
  if (offlineMinutes !== null && offlineMinutes >= 3) {
    return `已下发 ${since ?? "?"} 分钟，但网关已经 ${offlineMinutes} 分钟没收到这台机器的状态 —— 机器离线或 agentd 没在跑，命令还排在网关。`;
  }
  return `已下发 ${since ?? "?"} 分钟，等网关取走（状态随机队上报更新，≤60s）。`;
}

function ParamField({
  label,
  placeholder,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type="number"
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

function stateClass(state: string): string {
  switch (state) {
    case "queued":
      return styles.stateQueued;
    case "claimed":
      return styles.stateClaimed;
    case "acked":
      return styles.stateAcked;
    // 过期 / 被取代都是「没跑」：不给绿色，也不能与「已回执」同色。
    case "expired":
    case "superseded":
      return styles.stateVoid;
    default:
      return styles.stateQueued;
  }
}
