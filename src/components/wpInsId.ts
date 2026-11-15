/**
 * wparse 事件号（`wp_event_id`）的实例段：布局是 `秒 32 | 实例 10 | 每秒计数器 22`，
 * 实例段取 `WP_INS_ID - 100`，所以 100..=1123 是全部可用车道。
 *
 * 多站点把数据汇到同一个中心时**必须互不相同**，否则同一秒发号会撞 ID；
 * 越界 / 非数字会让 wparse **启动失败**（上游有意的 fail-closed）。
 * 口径与上游 `wp-examples/core/instance_id` 一致。
 */
export const WP_INS_ID_MIN = 100;
export const WP_INS_ID_MAX = 1123;

/** 表单值 → 合法实例号；空 / 非整数 / 越界 → `null`。 */
export function parseWpInsId(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isSafeInteger(value)) return null;
  if (value < WP_INS_ID_MIN || value > WP_INS_ID_MAX) return null;
  return value;
}

/** 展示用：缺失（旧后端没返回）显示 `—`，而不是 0 / NaN。 */
export function wpInsIdLabel(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : String(value);
}
