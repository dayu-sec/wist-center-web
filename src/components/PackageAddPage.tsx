import { useState } from "react";
import { PageShell } from "./ui";
import { PackagePanel } from "./PackagePanel";
import { PACKAGE_CATEGORIES, RELEASE_TARGETS } from "./packageTargets";
import styles from "./ReleaseWorkspace.module.css";

/**
 * 制品录入：按组件录入来源（镜像制品）并查看该组件最近录入。
 * 已托管包一览与状态管理在独立页「制品管理」（`/packages`）。
 */
export function PackageAddPage() {
  const [activeComponent, setActiveComponent] = useState(
    RELEASE_TARGETS[0].component,
  );
  const activeTarget =
    RELEASE_TARGETS.find((target) => target.component === activeComponent) ??
    RELEASE_TARGETS[0];

  return (
    <PageShell title="制品录入">
      <section className={styles.workspace}>
        <header className={styles.workspaceHeader}>
          <div>
            <h2 className={styles.workspaceTitle}>安装包</h2>
            <p className={styles.workspaceSubtitle}>
              一次只处理一个组件，减少误录入并让历史记录保持聚焦。
            </p>
          </div>
        </header>
        <div className={styles.tabGroups}>
          {PACKAGE_CATEGORIES.map((category) => {
            const targets = RELEASE_TARGETS.filter(
              (target) => target.category === category.value,
            );
            if (targets.length === 0) return null;
            return (
              <div className={styles.tabGroup} key={category.value}>
                <span className={styles.groupLabel}>{category.label}</span>
                <div
                  className={styles.tabs}
                  role="tablist"
                  aria-label={`${category.label}安装包`}
                >
                  {targets.map((target) => (
                    <button
                      key={target.component}
                      type="button"
                      role="tab"
                      id={`package-tab-${target.component}`}
                      aria-selected={target.component === activeTarget.component}
                      aria-controls="package-panel"
                      className={
                        target.component === activeTarget.component
                          ? `${styles.tab} ${styles.tabActive}`
                          : styles.tab
                      }
                      onClick={() => setActiveComponent(target.component)}
                    >
                      <strong>{target.name}</strong>
                      <span>{target.tagline}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div
          id="package-panel"
          role="tabpanel"
          aria-labelledby={`package-tab-${activeTarget.component}`}
          className={styles.tabPanel}
        >
          <PackagePanel key={activeTarget.component} target={activeTarget} />
        </div>
      </section>
    </PageShell>
  );
}
