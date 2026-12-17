import { groupVersionsByChannel } from "./releaseVersions";
import styles from "./PlanForm.module.css";

/**
 * 已发布版本的 tab 选择块：按 alpha / beta / stable 分区，每区最新 5 个。
 */
export function VersionTabs({
  versions,
  value,
  onChange,
  emptyLabel,
}: {
  versions: readonly string[];
  value: string;
  onChange: (version: string) => void;
  emptyLabel: string;
}) {
  const groups = groupVersionsByChannel(versions);
  if (groups.length === 0) {
    return <span className={styles.formNote}>{emptyLabel}</span>;
  }
  return (
    <div className={styles.versionGroups}>
      {groups.map((group) => (
        <div
          key={group.channel}
          className={styles.versionGroup}
          data-channel={group.channel}
        >
          <span className={styles.versionChannel}>{group.channel}</span>
          <div
            className={styles.versionTabs}
            role="group"
            aria-label={`${group.channel} 版本`}
          >
            {group.versions.map((version) => (
              <button
                key={version}
                type="button"
                aria-pressed={value === version}
                className={
                  value === version
                    ? `${styles.versionTab} ${styles.versionTabActive}`
                    : styles.versionTab
                }
                onClick={() => onChange(version)}
              >
                {version}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
