import styles from "./NodeRoleTabs.module.css";

/** 节点类型筛选：全部 / 网关 / 探灯。 */
export type NodeRoleFilter = "all" | "gateway" | "lighthouse";

export interface NodeRoleCounts {
  all: number;
  gateway: number;
  lighthouse: number;
}

const OPTIONS: { value: NodeRoleFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "gateway", label: "网关" },
  { value: "lighthouse", label: "探灯" },
];

/**
 * 节点类型切页（tab）：全部 / 网关 / 探灯。
 *
 * 「探灯」的判据是 lighthouse_nodes 里 `kind=internet`（共享互联网灯塔）；
 * 普通网关与内置办公灯塔（`kind=internal`）都归在「网关」。
 */
export function NodeRoleTabs({
  value,
  onChange,
  counts,
}: {
  value: NodeRoleFilter;
  onChange: (value: NodeRoleFilter) => void;
  counts: NodeRoleCounts;
}) {
  return (
    <div className={styles.tabs} role="tablist" aria-label="节点类型">
      {OPTIONS.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={
              active ? `${styles.tab} ${styles.tabActive}` : styles.tab
            }
            onClick={() => onChange(option.value)}
          >
            {option.label}
            <span className={styles.count}>{counts[option.value]}</span>
          </button>
        );
      })}
    </div>
  );
}
