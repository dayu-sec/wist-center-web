import { useState } from "react";
import { Link } from "react-router-dom";
import {
  useLaunchAgentFactExtract,
  useLaunchAgentFactRefresh,
  useLaunchAgentSelfCheck,
  useLaunchAgentWatchFlow,
} from "../hooks";
import { describeLaunchError } from "./agentInvestigationPresentation";
import {
  EMPTY_COMMAND_FORM,
  buildAdminCommandPayload,
  type CommandFormFields,
} from "./commandsForm";
import styles from "./AgentChannelPanel.module.css";

/**
 * 迁出通道（自检 / 限时观测 / 事实抽取）的下发面板。
 *
 * 这三条指令后端早有管理面端点（`…/agents/{id}/self-check` / `/watch-flows` /
 * `/facts/extract`），但此前只有 API、页面没有入口 —— 运维想跑一次自检或开一段限时观测，
 * 只能自己拼 curl。这里给三个通道各一个按钮 + 必要参数，下发后可以在「指令」页看到回执。
 *
 * 为什么与「调查」分开一块而不是塞进题面选择器：这三条已迁出调查通道（`investigation
 * _topic_moved`），结果形态与报告落点都不同，混在一起会让人以为它们是同一种任务。
 */

type ChannelId = "self-check" | "watch-flow" | "fact-extract" | "fact-refresh";

const CHANNELS: {
  id: ChannelId;
  kind: string;
  label: string;
  hint: string;
}[] = [
  {
    id: "self-check",
    kind: "gateway.agent-self-check",
    label: "自检",
    hint: "让 agentd 跑一次自检（diagnose），报告走自检通道。",
  },
  {
    id: "watch-flow",
    kind: "gateway.agent-watch-flow",
    label: "限时观测",
    hint: "限时观测主机流量（默认 10 分钟，最长 30 分钟）；不采集报文内容。",
  },
  {
    id: "fact-extract",
    kind: "gateway.agent-fact-extract",
    label: "事实抽取",
    hint: "抽取扩展事实；目前只支持进程面（process）。",
  },
  {
    id: "fact-refresh",
    kind: "gateway.agent-fact-refresh",
    label: "发现快照",
    hint: "让 Agent 立即重采事实并上送一帧发现快照（DSNAP），不等控制面的周期设置。",
  },
];

interface ChannelForm {
  durationSeconds: string;
  cidrs: string;
  ports: string;
  ifname: string;
  factKind: string;
  maxEntries: string;
}

const EMPTY_CHANNEL_FORM: ChannelForm = {
  durationSeconds: "",
  cidrs: "",
  ports: "",
  ifname: "",
  factKind: "process",
  maxEntries: "",
};

export function AgentChannelPanel({
  gatewayId,
  agentId,
}: {
  gatewayId: string;
  agentId: string;
}) {
  const [channel, setChannel] = useState<ChannelId>("self-check");
  const [form, setForm] = useState<ChannelForm>({ ...EMPTY_CHANNEL_FORM });
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selfCheck = useLaunchAgentSelfCheck();
  const watchFlow = useLaunchAgentWatchFlow();
  const factExtract = useLaunchAgentFactExtract();
  const factRefresh = useLaunchAgentFactRefresh();
  const active =
    channel === "self-check"
      ? selfCheck
      : channel === "watch-flow"
        ? watchFlow
        : channel === "fact-extract"
          ? factExtract
          : factRefresh;
  const selected = CHANNELS.find((item) => item.id === channel) ?? CHANNELS[0];

  const update = (key: keyof ChannelForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormError(null);
    setConfirming(false);
  };

  const submit = () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    const fields: CommandFormFields = {
      ...EMPTY_COMMAND_FORM,
      agentId,
      durationSeconds: form.durationSeconds,
      cidrs: form.cidrs,
      ports: form.ports,
      ifname: form.ifname,
      factKind: form.factKind,
      maxEntries: form.maxEntries,
    };
    const built = buildAdminCommandPayload(selected.kind, fields);
    if (built.error || !built.payload) {
      setFormError(built.error ?? "指令参数不合法");
      return;
    }
    setFormError(null);
    const trimmedReason = reason.trim() || undefined;
    if (channel === "self-check") {
      selfCheck.mutate(
        { gatewayId, agentId, reason: trimmedReason },
        { onSuccess: () => setReason("") },
      );
      return;
    }
    if (channel === "fact-refresh") {
      factRefresh.mutate(
        { gatewayId, agentId, reason: trimmedReason },
        { onSuccess: () => setReason("") },
      );
      return;
    }
    if (channel === "watch-flow") {
      const payload = built.payload;
      watchFlow.mutate(
        {
          gatewayId,
          agentId,
          options: {
            durationSeconds:
              typeof payload.duration_seconds === "number"
                ? payload.duration_seconds
                : undefined,
            cidrs: Array.isArray(payload.cidrs)
              ? (payload.cidrs as string[])
              : undefined,
            ports: Array.isArray(payload.ports)
              ? (payload.ports as number[])
              : undefined,
            ifname:
              typeof payload.ifname === "string" ? payload.ifname : undefined,
            reason: trimmedReason,
          },
        },
        { onSuccess: () => setReason("") },
      );
      return;
    }
    const payload = built.payload;
    factExtract.mutate(
      {
        gatewayId,
        agentId,
        options: {
          factKind:
            typeof payload.fact_kind === "string"
              ? payload.fact_kind
              : form.factKind.trim(),
          maxEntries:
            typeof payload.max_entries === "number"
              ? payload.max_entries
              : undefined,
          reason: trimmedReason,
        },
      },
      { onSuccess: () => setReason("") },
    );
  };

  const changeChannel = (next: ChannelId) => {
    setChannel(next);
    setConfirming(false);
    setFormError(null);
    setForm({ ...EMPTY_CHANNEL_FORM });
  };

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.channels} role="group" aria-label="指令通道">
          {CHANNELS.map((item) => {
            const activeChannel = item.id === channel;
            return (
              <button
                key={item.id}
                type="button"
                className={
                  activeChannel ? styles.channelActive : styles.channel
                }
                aria-pressed={activeChannel}
                title={`${item.label} — ${item.hint}`}
                disabled={active.isPending}
                onClick={() => changeChannel(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <div className={styles.launchBar}>
          <input
            className={styles.reason}
            placeholder="为什么发（可选，留痕）"
            value={reason}
            maxLength={200}
            onChange={(event) => {
              setReason(event.target.value);
              setConfirming(false);
            }}
          />
          <button
            type="button"
            className={confirming ? styles.confirm : styles.launch}
            disabled={active.isPending}
            onClick={submit}
          >
            {active.isPending
              ? "下发中…"
              : confirming
                ? `确认发起「${selected.label}」`
                : `发起${selected.label}`}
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
        {selected.hint} 下发后中心的命令队列会回执结果（见{" "}
        <Link className={styles.link} to="/commands">
          指令
        </Link>
        ）。
      </div>

      {channel === "watch-flow" ? (
        <div className={styles.fields}>
          <label className={styles.field}>
            <span>观测时长（秒）</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="默认 600（最大 1800）"
              value={form.durationSeconds}
              disabled={active.isPending}
              onChange={(event) =>
                update("durationSeconds", event.target.value)
              }
            />
          </label>
          <label className={styles.field}>
            <span>目标网段（CIDR，逗号分隔）</span>
            <input
              type="text"
              placeholder="可空：默认内网几段"
              value={form.cidrs}
              disabled={active.isPending}
              onChange={(event) => update("cidrs", event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <span>目标端口（逗号分隔）</span>
            <input
              type="text"
              placeholder="可空：默认常见端口"
              value={form.ports}
              disabled={active.isPending}
              onChange={(event) => update("ports", event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <span>网卡（可选）</span>
            <input
              type="text"
              placeholder="如 eth0"
              value={form.ifname}
              disabled={active.isPending}
              onChange={(event) => update("ifname", event.target.value)}
            />
          </label>
        </div>
      ) : null}

      {channel === "fact-extract" ? (
        <div className={styles.fields}>
          <div className={styles.field}>
            <span>事实类型</span>
            <div className={styles.choices} role="group" aria-label="事实类型">
              {/* 目前只支持 process：不用下拉框，直接显示唯一选项。 */}
              <span className={styles.choiceStatic} aria-pressed="true">
                进程（process）
              </span>
            </div>
          </div>
          <label className={styles.field}>
            <span>最多条目数</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="可空（agentd 默认）"
              value={form.maxEntries}
              disabled={active.isPending}
              onChange={(event) => update("maxEntries", event.target.value)}
            />
          </label>
        </div>
      ) : null}

      {channel === "self-check" ? (
        <div className={styles.hint}>
          自检无参数：agentd 按本机配置跑一遍诊断项。
        </div>
      ) : null}
      {channel === "fact-refresh" ? (
        <div className={styles.hint}>
          无参数：复用 agentd 既有的 <code>refresh_facts</code>，
          立即重采并上送一帧发现快照。
        </div>
      ) : null}

      {formError ? <div className={styles.error}>{formError}</div> : null}
      {active.error ? (
        <div className={styles.error}>{describeLaunchError(active.error)}</div>
      ) : null}
      {active.isSuccess ? (
        <div className={styles.notice}>
          已下发（<code>{active.data.commandId}</code>），当前状态：
          {active.data.state}
          {active.data.lastError ? (
            <>
              ；最近错误：<code>{active.data.lastError}</code>
            </>
          ) : null}
          。
          <Link className={styles.link} to="/commands">
            在「指令」页查看回执 →
          </Link>
        </div>
      ) : null}
    </div>
  );
}
