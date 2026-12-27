import type { PackageTarget, PlatformSlot } from "./PackagePanel";

/**
 * 多平台组件的平台槽位：一次录入必须各平台齐备。
 * `id` 为**完整 target-triple**（gnu / musl 算不同平台），与后端按包文件名解析出的一致。
 *
 * wist-approve / galaxy-flow / wist-gwlinkd 共用三平台组；galaxy-ops 为两平台组（已不再发布 macOS 制品）；
 * wist-agentd 额外有 Windows。
 * 网关侧 `wist-gateway` `install_package.rs` 的 `PLATFORM_*` 常量是同一份口径：
 * 网关按平台分别托管/取件；gwlinkd 是宿主侧常驻，也按宿主平台取件。
 */
const LINUX_PLATFORMS: PlatformSlot[] = [
  {
    id: "x86_64-unknown-linux-musl",
    label: "Linux · x86_64 · musl",
    hint: "x86_64-unknown-linux-musl",
  },
  {
    id: "aarch64-unknown-linux-musl",
    label: "Linux · ARM64 · musl",
    hint: "aarch64-unknown-linux-musl",
  },
];

const THREE_PLATFORMS: PlatformSlot[] = [
  {
    id: "aarch64-apple-darwin",
    label: "macOS · ARM",
    hint: "aarch64-apple-darwin",
  },
  ...LINUX_PLATFORMS,
];

/** wist-agentd：三平台 + Windows x86_64（zip 制品）。 */
const AGENTD_PLATFORMS: PlatformSlot[] = [
  ...THREE_PLATFORMS,
  {
    id: "x86_64-pc-windows-msvc",
    label: "Windows · x86_64",
    hint: "x86_64-pc-windows-msvc",
  },
];

/**
 * 安装包分类（安装包录入页按此分组展示）。
 *
 * - 系统：可部署的运行栈（gateway-stack / light-stack）；
 * - 服务：长期运行的服务进程（agentd / gwlinkd）；
 * - 工具：CLI / 部署与工作流工具（approve / galaxy-ops / galaxy-flow）；
 * - 知识库：内容与数据包（knowledge / weak-passwords）。
 */
export type PackageCategory = "system" | "service" | "tool" | "knowledge";

export const PACKAGE_CATEGORIES: {
  value: PackageCategory;
  label: string;
}[] = [
  { value: "system", label: "系统" },
  { value: "service", label: "服务" },
  { value: "tool", label: "工具" },
  { value: "knowledge", label: "知识库" },
];

/**
 * 中心**托管**的安装包目录（`component` 即后端 `:component` 路径段）：
 * agentd 包 / approve 包 / gateway-stack 包 / light-stack 包 / galaxy-ops 包 / galaxy-flow 包 /
 * gwlinkd 包 / knowledge 内容包 / weak-passwords 弱口令字典。
 *
 * 多平台（`platforms`）的是 agentd（四平台） / approve / galaxy-flow / gwlinkd（三平台）与
 * galaxy-ops（两平台，Linux x86_64 / ARM64）；gateway-stack / light-stack / knowledge /
 * weak-passwords 是**单制品**（包名里没有 target-triple）—— 不带 `platforms`。
 *
 * 四类可直接进「发布 ① 升级安装」（gwlinkd 由宿主侧常驻自更新：覆盖后重启并核对版本）；
 * agentd 走「发布 ② Agent 包下发」；approve 由网关的「审批终端安装包」按平台取件。
 *
 * 列表页与录入页共用这一份目标定义，避免两处漂移。
 */
export const RELEASE_TARGETS: PackageTarget[] = [
  {
    component: "wist-gateway-stack",
    name: "WarpGateWay",
    category: "system",
    tagline: "网关运行时",
    subtitle: "网关运行时安装包（gateway-stack 部署包），供 Gateway 实例升级。",
    artifactPlaceholder:
      "https://artifacts.example.com/wist-gateway-stack/v3.1.0.tar.gz",
  },
  {
    component: "wist-light-stack",
    name: "WarpLightStack",
    category: "system",
    tagline: "灯塔运行时",
    subtitle:
      "灯塔运行时安装包（light-stack 部署包），供探灯节点部署与升级。单制品、无平台：一次录入一个包。",
    artifactPlaceholder:
      "https://artifacts.example.com/wist-light-stack/v0.3.0-alpha.tar.gz",
  },
  {
    component: "wist-agentd",
    name: "WistAgentd",
    category: "service",
    tagline: "Agent 服务",
    subtitle:
      "Agent 服务安装包，供各 WarpGateWay 实例按平台拉取。多平台：一次录入四平台。",
    artifactPlaceholder:
      "https://artifacts.example.com/wist-agentd/v2.4.1-aarch64-apple-darwin.tar.gz",
    platforms: AGENTD_PLATFORMS,
  },
  {
    component: "wist-approve",
    name: "审批终端",
    category: "tool",
    tagline: "审批签名 CLI",
    subtitle:
      "审批终端（wist-approve）安装包，供各 WarpGateWay 按平台托管、审批人下载。多平台：一次录入三平台。",
    artifactPlaceholder:
      "https://artifacts.example.com/wist-approve/v0.59.2-alpha/wist-approve-v0.59.2-alpha-aarch64-apple-darwin.tar.gz",
    platforms: THREE_PLATFORMS,
  },
  {
    component: "galaxy-ops",
    name: "galaxy-ops",
    category: "tool",
    tagline: "部署工具",
    subtitle:
      "galaxy-ops 部署工具包（网关执行器 `gops prj upgrade` 依赖）。多平台：一次录入两平台（Linux x86_64 / ARM64）。",
    artifactPlaceholder:
      "https://artifacts.example.com/galaxy-ops/v0.18.2-x86_64-unknown-linux-musl.tar.gz",
    platforms: LINUX_PLATFORMS,
  },
  {
    component: "galaxy-flow",
    name: "galaxy-flow",
    category: "tool",
    tagline: "工作流工具",
    subtitle: "galaxy-flow 工作流工具包。多平台：一次录入三平台。",
    artifactPlaceholder:
      "https://artifacts.example.com/galaxy-flow/v0.15.1-aarch64-apple-darwin.tar.gz",
    platforms: THREE_PLATFORMS,
  },
  {
    component: "wist-gwlinkd",
    name: "wist-gwlinkd",
    category: "service",
    tagline: "网关接入器",
    subtitle:
      "网关宿主侧常驻（宿主上、容器外）：把本网关接入上级控制中心。多平台：一次录入三平台。",
    artifactPlaceholder:
      "https://artifacts.example.com/wist-gwlinkd/v0.1.0-x86_64-unknown-linux-musl.tar.gz",
    platforms: THREE_PLATFORMS,
  },
  {
    component: "wist-knowledge",
    name: "知识库",
    category: "knowledge",
    tagline: "采集内容包",
    subtitle:
      "知识库内容包（采集目录 / 包 / 模板 / 用途规则 / 发现策略）。单制品、无平台：一次录入一个包；推送时可选是否立即激活。",
    artifactPlaceholder:
      "https://artifacts.example.com/wist-knowledge/0.3.0/wist-knowledge-0.3.0.tar.gz",
  },
  {
    component: "wist-weak-passwords",
    name: "弱口令字典",
    category: "knowledge",
    tagline: "独立字典库",
    subtitle:
      "弱口令字典库（wist-weak-passwords）制品：供中心下发到网关，agentd 弱口令调查启动时拉取。单制品、无平台：一次录入一个包。",
    artifactPlaceholder:
      "https://artifacts.example.com/wist-weak-passwords/0.1.0/wist-weak-passwords-0.1.0.tar.gz",
  },
];
