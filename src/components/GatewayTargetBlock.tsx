import type { GatewayStatusView } from "../api";
import type { NodeScope } from "./gatewayUpgradeTargets";
import styles from "./PlanForm.module.css";

/**
 * 「创建发布计划」三个面板（① 升级安装 / ② Agent 包 / ③ 知识库）共用的**目标选择块**。
 *
 * 默认全选在线（排掉明确离线的 —— 它们拉不到计划，排进金丝雀 / 批次只会把整段卡住），
 * 但**可以逐个改**：现场常常只想先发一两台，或把压测机、待下线机器排除在外。
 * 选中的目标就是这次任务的范围，灰度阶段在**这个范围**内按阶梯切分。
 *
 * 机队本身来自中心的状态视图 = **已接入并上报过**、且未归档的网关（未接入的实例留在
 * 实例页的「待接入」组里，不会出现在这里）。
 */
export function GatewayTargetBlock({
  gateways,
  targetIds,
  fleetSize,
  offlineCount,
  quarantinedCount = 0,
  mismatchedCount = 0,
  scope = "any",
  exampleFleet,
  exampleVersions,
  onToggle,
  onResetToDefault,
  onClear,
}: {
  gateways: readonly GatewayStatusView[];
  /** 当前选中的目标（已排序）。 */
  targetIds: readonly string[];
  fleetSize: number;
  offlineCount: number;
  /** 已隔离、因此**没进候选**的台数（它们不在 `gateways` 里）。 */
  quarantinedCount?: number;
  /** 节点类型与所选组件不匹配、因此没进候选的台数。 */
  mismatchedCount?: number;
  /** 所选组件要求的目标节点类型（决定过滤说明文案）。 */
  scope?: NodeScope;
  /** 机队来自内置示例数据（接口不可达 / 未鉴权）。 */
  exampleFleet: boolean;
  /** 版本列表来自内置示例数据。 */
  exampleVersions: boolean;
  onToggle: (gatewayId: string) => void;
  onResetToDefault: () => void;
  onClear: () => void;
}) {
  const selected = new Set(targetIds);
  const excluded = gateways.filter((gateway) => gateway.status === "offline");
  const exampleData = exampleFleet || exampleVersions;
  // 手选了离线网关：允许，但把后果说清楚（阶段可能永远不了结）。
  const offlineSelected = excluded.filter((gateway) =>
    selected.has(gateway.gatewayId),
  );

  return (
    <div className={styles.block}>
      <div className={styles.blockHeader}>
        <span className={styles.blockTitle}>
          节点目标（已选 {targetIds.length} / {fleetSize} 台）
        </span>
        <span className={styles.targetActions}>
          <button
            type="button"
            className={styles.targetAction}
            onClick={onResetToDefault}
            disabled={exampleFleet}
          >
            全选在线
          </button>
          <button
            type="button"
            className={styles.targetAction}
            onClick={onClear}
            disabled={exampleFleet || targetIds.length === 0}
          >
            清空
          </button>
        </span>
      </div>

      {quarantinedCount > 0 ? (
        <div className={styles.formNote}>
          已隔离的 {quarantinedCount}{" "}
          台不在此候选内：中心不会向隔离中的节点下发任何计划 /
          命令。要发布到它，先到「节点管理」解除隔离。
        </div>
      ) : null}

      {mismatchedCount > 0 ? (
        <div className={styles.formNote}>
          已过滤 {mismatchedCount} 台不匹配的节点：
          {scope === "lighthouse"
            ? "该组件只发布到探灯节点（网关节点不参与）。"
            : "该组件只发布到网关节点（探灯不参与）。"}
        </div>
      ) : null}

      {exampleData ? (
        <div className={styles.exampleBanner} role="alert">
          <strong>当前是内置示例数据，不是你的真实机队 / 版本</strong>
          {exampleFleet ? "（网关列表）" : ""}
          {exampleVersions ? "（已发布版本）" : ""}
          ：后端管理接口未就绪或未鉴权（左侧填 Admin
          Token；中心不可达也会这样）。示例里的 gateway_id
          与版本号在中心并不存在，建出来的计划要么被拒、要么永远解析不出制品 ——
          所以这里先禁掉了提交。
        </div>
      ) : null}

      {gateways.length === 0 ? (
        <div className={styles.empty}>
          {exampleData
            ? "（示例机队里也没有可用网关。）"
            : "暂无已接入的节点：实例页里先完成接入，节点首次上报后才会出现在这里。"}
        </div>
      ) : (
        <div className={styles.gatewayGrid}>
          {gateways.map((gateway) => {
            const offline = gateway.status === "offline";
            const checked = selected.has(gateway.gatewayId);
            return (
              <button
                key={gateway.gatewayId}
                type="button"
                aria-pressed={checked}
                disabled={exampleFleet}
                onClick={() => onToggle(gateway.gatewayId)}
                className={[
                  styles.gatewayCard,
                  checked ? styles.gatewayCardSelected : "",
                  !checked && offline ? styles.gatewayCardExcluded : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={styles.gatewayCardId}>
                  {checked ? "✓ " : ""}
                  {gateway.gatewayId}
                </span>
                <span className={styles.gatewayCardSub}>
                  {gateway.version}
                  {offline ? (checked ? " · 离线（已选）" : " · 离线") : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {offlineSelected.length > 0 && !exampleData ? (
        <span className={styles.formWarn}>
          已选中的离线网关：
          {offlineSelected.map((gateway) => gateway.gatewayId).join("、")}
          —— 它们拉不到计划，排进金丝雀 /
          批次会把该段卡住（阶段永远不了结）。确认已恢复再推进。
        </span>
      ) : null}
    </div>
  );
}
