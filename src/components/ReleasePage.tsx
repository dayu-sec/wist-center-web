import { useState } from "react";
import { PageShell } from "./ui";
import { UpgradePlanCreatePanel } from "./UpgradePlanCreatePanel";
import { AgentPackagePushPanel } from "./AgentPackagePushPanel";
import { ApproverPackagePushPanel } from "./ApproverPackagePushPanel";
import { KnowledgePackagePushPanel } from "./KnowledgePackagePushPanel";
import { WeakPasswordDictionaryPushPanel } from "./WeakPasswordDictionaryPushPanel";
import { CertificatePushPanel } from "./CertificatePushPanel";
import { WparseReleasePanel } from "./WparseReleasePanel";
import { UPGRADE_COMPONENTS } from "./releaseComponents";
import styles from "./ReleaseWorkspace.module.css";

const UPGRADE_FLOW_PREFIX = "upgrade:";

type ReleaseFlow =
  | `upgrade:${string}`
  | "agent-package"
  | "approver-package"
  | "weak-password-dictionary"
  | "certificate"
  | "knowledge"
  | "wparse-rules"
  | "wparse-infra"
  | "wparse-infra-platform";

type Flow = { key: ReleaseFlow; name: string; tagline?: string };

/**
 * 发布方式分三组，避免把「升级」「分发」和「推内容 / 规则」混在一排：
 * - 升级：① 宿主组件升级安装；
 * - 分发：② Agent 包下发、③ 审批终端包下发、弱口令字典下发、证书下发；
 * - 内容与配置：④ 知识库、⑤ wparse-rules、⑥ wparse-infra。
 */
const FLOW_GROUPS: { key: string; label: string; flows: Flow[] }[] = [
  {
    key: "upgrade",
    label: "升级",
    flows: UPGRADE_COMPONENTS.map((component) => ({
      key: `${UPGRADE_FLOW_PREFIX}${component}` as ReleaseFlow,
      name: component,
    })),
  },
  {
    key: "dispatch",
    label: "分发",
    flows: [
      {
        key: "agent-package",
        name: "Agent 包下发",
        tagline: "推到网关包管理",
      },
      {
        key: "approver-package",
        name: "审批终端包下发",
        tagline: "推到网关审批终端包管理",
      },
      {
        key: "weak-password-dictionary",
        name: "弱口令字典下发",
        tagline: "切为网关当前生效字典",
      },
      {
        key: "certificate",
        name: "证书下发",
        tagline: "中心 CA 根落到网关身份目录",
      },
    ],
  },
  {
    key: "content",
    label: "内容与配置",
    flows: [
      { key: "knowledge", name: "知识库下发", tagline: "推到网关知识库管理" },
      {
        key: "wparse-rules",
        name: "wparse-rules",
        tagline: "规则 / 模型 tag 发布",
      },
      {
        key: "wparse-infra",
        name: "wparse-infra",
        tagline: "自建模式配置 / infra tag 发布",
      },
      {
        key: "wparse-infra-platform",
        name: "wparse-infra-platform",
        tagline: "平台模式配置 / infra tag 发布",
      },
    ],
  },
];

/**
 * 发布：把**中心托管的包**装出去，三种运行时方式（区别在「谁决定升级 / 生效」）：
 * ① 升级安装 —— `wist-gateway-stack` / `galaxy-ops` / `galaxy-flow` / `wist-gwlinkd` 推到网关，
 *    中心决定、装下去（gwlinkd 自己覆盖二进制，重启后核对版本回执）；
 * ② Agent 包下发 —— `wist-agentd` 推到网关的包管理，是否升级由网关决定；
 * ③ 审批终端包下发 —— `wist-approve` 推到网关的审批终端包管理，审批人从网关下载；
 * ④ 弱口令字典下发 —— `wist-weak-passwords` 字典包推到网关，校验后切为当前生效字典；
 * ⑤ 证书下发 —— 中心公开证书（CA-G 根）推到网关宿主侧身份目录，不重建网关。
 *
 * 包本身的录入/历史见「安装包管理」页。
 */
export function ReleasePage() {
  const [activeFlow, setActiveFlow] = useState<ReleaseFlow>(
    `${UPGRADE_FLOW_PREFIX}wist-gateway-stack`,
  );

  return (
    <PageShell title="发布计划">
      <section className={styles.workspace}>
        <header className={styles.workspaceHeader}>
          <div>
            <h2 className={styles.workspaceTitle}>发布方式</h2>
          </div>
        </header>
        <div className={styles.tabGroups}>
          {FLOW_GROUPS.map((group) => (
            <div className={styles.tabGroup} key={group.key}>
              <span className={styles.groupLabel}>{group.label}</span>
              <div
                className={styles.tabs}
                role="tablist"
                aria-label={`${group.label}发布方式`}
              >
                {group.flows.map((flow) => (
                  <button
                    key={flow.key}
                    type="button"
                    role="tab"
                    id={`release-tab-${flow.key}`}
                    aria-selected={flow.key === activeFlow}
                    aria-controls="release-panel"
                    className={
                      flow.key === activeFlow
                        ? `${styles.tab} ${styles.tabActive}`
                        : styles.tab
                    }
                    onClick={() => setActiveFlow(flow.key)}
                  >
                    <strong>{flow.name}</strong>
                    {flow.tagline ? <span>{flow.tagline}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div
          id="release-panel"
          role="tabpanel"
          aria-labelledby={`release-tab-${activeFlow}`}
          className={styles.tabPanel}
        >
          {activeFlow.startsWith(UPGRADE_FLOW_PREFIX) ? (
            <UpgradePlanCreatePanel
              key={activeFlow}
              component={activeFlow.slice(UPGRADE_FLOW_PREFIX.length)}
            />
          ) : activeFlow === "agent-package" ? (
            <AgentPackagePushPanel />
          ) : activeFlow === "approver-package" ? (
            <ApproverPackagePushPanel />
          ) : activeFlow === "weak-password-dictionary" ? (
            <WeakPasswordDictionaryPushPanel />
          ) : activeFlow === "certificate" ? (
            <CertificatePushPanel />
          ) : activeFlow === "knowledge" ? (
            <KnowledgePackagePushPanel />
          ) : activeFlow === "wparse-rules" ? (
            <WparseReleasePanel repoName="wparse-rules" title="wparse-rules 发布" />
          ) : activeFlow === "wparse-infra" ? (
            <WparseReleasePanel repoName="wparse-infra" title="wparse-infra 发布" />
          ) : (
            <WparseReleasePanel
              repoName="wparse-infra-platform"
              title="wparse-infra-platform 发布"
            />
          )}
        </div>
      </section>
    </PageShell>
  );
}
