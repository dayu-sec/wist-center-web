/**
 * 已发布版本按成熟度分组（供发布 / 升级的版本下拉使用）。
 *
 * 输入按接口顺序（新 → 旧）；每个成熟度只保留最新 `limit` 个，避免老版本把下拉撑得很长。
 */
export type ReleaseChannel = "alpha" | "beta" | "stable";

export const RELEASE_CHANNELS: readonly ReleaseChannel[] = [
  "alpha",
  "beta",
  "stable",
];

export const VERSIONS_PER_CHANNEL = 5;

export function releaseChannelOf(version: string): ReleaseChannel {
  const lower = version.toLowerCase();
  if (lower.includes("alpha")) return "alpha";
  if (lower.includes("beta")) return "beta";
  return "stable";
}

export interface VersionGroup {
  channel: ReleaseChannel;
  versions: string[];
}

export function groupVersionsByChannel(
  versions: readonly string[],
  limit: number = VERSIONS_PER_CHANNEL,
): VersionGroup[] {
  const buckets: Record<ReleaseChannel, string[]> = {
    alpha: [],
    beta: [],
    stable: [],
  };
  for (const version of versions) {
    const channel = releaseChannelOf(version);
    if (buckets[channel].length < limit) {
      buckets[channel].push(version);
    }
  }
  return RELEASE_CHANNELS.map((channel) => ({
    channel,
    versions: buckets[channel],
  })).filter((group) => group.versions.length > 0);
}
