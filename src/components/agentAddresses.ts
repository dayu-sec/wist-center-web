// Agent IP 地址过滤：只展示真正有定位价值的物理网卡地址。
//
// 背景：一台 Mac 会同时上报 bridge100…108 / utun / vmnet 等虚拟网卡，外加
// fe80 / fd00 这类 IPv6 本地地址；全铺出来会淹没真正有用的 `en0 192.168.x.x/24`。
// 这里统一过滤虚拟网卡、回环、链路本地、未指定 / 组播 / ULA IPv6，并按物理网卡优先排序。

export interface DisplayAddress {
  iface: string;
  cidr: string;
  label: string;
}

export interface FilteredAddresses {
  visible: string[];
  hidden: number;
}

/** 虚拟 / 隧道 / 容器 / VPN 网卡前缀（按小写比较）。 */
const VIRTUAL_IFACE_PREFIXES = [
  "lo",
  "bridge",
  "vmnet",
  "docker",
  "veth",
  "br-",
  "virbr",
  "utun",
  "tun",
  "tap",
  "wg",
  "tailscale",
  "zt",
  "ztl",
  "awdl",
  "llw",
  "anpi",
  "gif",
  "stf",
  "ipsec",
  "cni",
  "flannel",
  "kube",
  "cilium",
  "podman",
  "vboxnet",
  "vnic",
  "vnet",
  "ham",
  "p2p",
];

function isVirtualInterface(iface: string): boolean {
  if (!iface) return false;
  const name = iface.toLowerCase();
  return VIRTUAL_IFACE_PREFIXES.some(
    (prefix) => name === prefix || name.startsWith(prefix),
  );
}

function isUsableIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = numbers;
  // 未指定 / 回环 / 组播与保留段 / 链路本地 / 广播。
  if (a === 0 || a === 127 || a >= 224) return false;
  if (a === 169 && b === 254) return false;
  return true;
}

function isUsableIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return false;
  // fe80::/10 链路本地；fc00::/7 ULA（fd…）；ff00::/8 组播。
  if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
    return false;
  }
  if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("ff")) {
    return false;
  }
  // 只保留全球单播 2000::/3。
  return lower.startsWith("2") || lower.startsWith("3");
}

/** 解析 `en0 192.168.1.128/24`（或裸地址）为网卡 + CIDR。 */
export function parseAgentAddress(raw: string): DisplayAddress | null {
  const text = raw.trim();
  if (!text) return null;
  const parts = text.split(/\s+/);
  let iface = "";
  let cidr = parts[0];
  if (parts.length >= 2) {
    iface = parts[0];
    cidr = parts[1];
  }
  const slash = cidr.indexOf("/");
  const ip = slash >= 0 ? cidr.slice(0, slash) : cidr;
  if (!ip) return null;
  return { iface, cidr, label: iface ? `${iface} ${cidr}` : cidr };
}

function usableAddress(address: DisplayAddress): boolean {
  if (isVirtualInterface(address.iface)) return false;
  if (address.cidr.includes(".")) {
    return isUsableIpv4(address.cidr.split("/")[0]);
  }
  if (address.cidr.includes(":")) {
    const ip = address.cidr.split("/")[0];
    return isUsableIpv6(ip);
  }
  return false;
}

function addressRank(address: DisplayAddress): number {
  const iface = address.iface.toLowerCase();
  const ipv6 = address.cidr.includes(":");
  const family = ipv6 ? 10 : 0;
  if (!iface) return family + 4;
  // 主网卡排最前（en0 / eth0），其余物理网卡随后。
  if (iface === "en0" || iface === "eth0") return family + 0;
  if (iface.startsWith("en") || iface.startsWith("eth")) return family + 1;
  return family + 3;
}

/** 过滤后返回可展示的地址与隐藏数量；同一地址去重并按物理网卡优先排序。 */
export function filterDisplayAddresses(addresses: string[]): FilteredAddresses {
  const parsed = addresses
    .map((raw, index) => ({ raw, index, address: parseAgentAddress(raw) }))
    .filter(
      (item): item is { raw: string; index: number; address: DisplayAddress } =>
        item.address !== null,
    );
  if (parsed.length === 0) {
    return { visible: [], hidden: addresses.length };
  }
  const seen = new Set<string>();
  const kept: { address: DisplayAddress; index: number }[] = [];
  let hidden = addresses.length - parsed.length;
  for (const item of parsed) {
    if (!usableAddress(item.address)) {
      hidden += 1;
      continue;
    }
    const key = `${item.address.iface.toLowerCase()}|${item.address.cidr}`;
    if (seen.has(key)) {
      hidden += 1;
      continue;
    }
    seen.add(key);
    kept.push({ address: item.address, index: item.index });
  }
  kept.sort(
    (left, right) =>
      addressRank(left.address) - addressRank(right.address) ||
      left.index - right.index,
  );
  return { visible: kept.map((item) => item.address.label), hidden };
}

/** 表格单元格展示：只拼过滤后的地址；隐藏了杂项时在 title 提示。 */
export function formatDisplayAddresses(addresses: string[]): {
  text: string;
  title: string;
} {
  const { visible, hidden } = filterDisplayAddresses(addresses);
  if (visible.length === 0) {
    const text = hidden > 0 ? `—（已过滤 ${hidden} 个虚拟/本地地址）` : "—";
    return { text, title: text };
  }
  const text = visible.join("；");
  return {
    text,
    title:
      hidden > 0
        ? `${text}（已过滤 ${hidden} 个虚拟/本地地址）`
        : text,
  };
}
