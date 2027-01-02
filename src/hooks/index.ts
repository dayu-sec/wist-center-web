import { useEffect, useRef, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueries,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ADMIN_AUTH_CHANGED_EVENT,
  ApiError,
  advanceUpgradePlan,
  approveUpgradePlan,
  bindGatewayCustomer,
  cancelAdminCommand,
  cancelJob,
  cancelUpgradePlan,
  createAdminCommand,
  createGatewayInstance,
  createUpgradePlan,
  deletePlan,
  dispatchAdminCommand,
  fetchAdminCommands,
  fetchBackendVersion,
  fetchCustomers,
  fetchGatewayAgents,
  fetchGatewayBindCommand,
  fetchGatewayBindingHistory,
  fetchAgentHistory,
  fetchAgentInvestigations,
  fetchAllAgents,
  fetchGatewayHistory,
  fetchGatewayInstances,
  fetchGatewayLifecycle,
  fetchGatewayList,
  fetchGatewayInitialConfig,
  fetchGatewayStatus,
  fetchGatewayStatusView,
  fetchGatewayUpgradeScript,
  fetchGatewayUptime,
  fetchJobs,
  fetchLightAuthorizations,
  fetchLighthouseNodes,
  fetchLightSettings,
  fetchPackageLatest,
  fetchPackageSources,
  fetchReleases,
  fetchReleaseJob,
  fetchReleaseJobs,
  fetchUpgradePlan,
  fetchUpgradePlans,
  fetchWparseRepos,
  fetchWparseTags,
  getAdminApiToken,
  isAdminJobTerminal,
  isReleaseJobTerminal,
  publishRelease,
  publishReleaseBatch,
  publishWparseRelease,
  releaseGatewayWpInsId,
  resolveCosPath,
  resolveHubRelease,
  resolveGitHubRelease,
  retryUpgradePlan,
  rotateGatewayLinkToken,
  setGatewayArchived,
  setGatewayQuarantined,
  setPlanArchived,
  setReleaseStatus,
  updateLightSettings,
  type AdminCommandListQuery,
  type AdminJobQuery,
  type AgentLightProbeOutcome,
  type BindGatewayCustomerCommand,
  type CreateGatewayInstanceCommand,
  type CreateUpgradePlanCommand,
  type GetGatewayInitialConfigCommand,
  type GatewayUpgradeScriptCommand,
  type LightAuthorizationQuery,
  type PlanRefCommand,
  type PublishReleaseBatchCommand,
  type PublishReleaseCommand,
  type ReleaseGatewayWpInsIdCommand,
  type ReleasePackage,
  type ReleaseStatus,
  type RetryPlanCommand,
  type RotateGatewayLinkTokenCommand,
  type WparsePublishResult,
} from "../api";
import {
  enqueueGatewayDiagnose,
  enqueueGatewayReportAgents,
  fetchAgentInvestigationContent,
  launchAgentFactExtract,
  launchAgentFactRefresh,
  launchAgentInvestigation,
  launchAgentSelfCheck,
  launchAgentWatchFlow,
  enqueueGatewayRestart,
  fetchGatewayControlCommand,
  fetchLatestGatewayDiagnose,
  type CreateAdminCommandInput,
  type GatewayControlTarget,
  type LaunchAgentFactExtractInput,
  type LaunchAgentWatchFlowInput,
} from "../api";
import {
  buildAgentBatchRequests,
  buildFactRefreshFanOutRequests,
  isTerminalAdminCommandState,
  type CommandFormFields,
} from "../components/commandsForm";
import { isTerminalCommandState } from "../components/gatewayOps";

/**
 * 当前缓存里有多少个查询**回落到示例数据**（`source === "example"`）。
 *
 * 为什么需要它：`source` 由每个取数函数自己标（只有**非鉴权**的失败才回落，见 `fetchOrFallback`）。
 * 状态条据此说「现在是示例数据」，才不会把假机队说成真的 —— 未鉴权 / 无 token 已被内容区 gate
 * 拦在前面，不会走到这里。
 */
export function useExampleFallbackCount(): number {
  const queryClient = useQueryClient();
  const [count, setCount] = useState(0);
  useEffect(() => {
    const scan = () => {
      let example = 0;
      for (const query of queryClient.getQueryCache().getAll()) {
        const data = query.state.data as { source?: string } | undefined;
        if (data && typeof data === "object" && data.source === "example") {
          example += 1;
        }
      }
      setCount(example);
    };
    scan();
    return queryClient.getQueryCache().subscribe(scan);
  }, [queryClient]);
  return count;
}

// 当 Admin Token 变化时触发重渲染，使查询能立即从禁用切到启用。
function useAuthVersion() {
  const [, setAuthVersion] = useState(0);
  useEffect(() => {
    const onAuthChanged = () => setAuthVersion((version) => version + 1);
    window.addEventListener(ADMIN_AUTH_CHANGED_EVENT, onAuthChanged);
    return () =>
      window.removeEventListener(ADMIN_AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);
}

/** 订阅当前 Admin Token（token 变化时重渲染）；供内容区 gate / 状态条用。 */
export function useAdminToken(): string | null {
  const [token, setToken] = useState<string | null>(() => getAdminApiToken());
  useEffect(() => {
    const onAuthChanged = () => setToken(getAdminApiToken());
    window.addEventListener(ADMIN_AUTH_CHANGED_EVENT, onAuthChanged);
    return () =>
      window.removeEventListener(ADMIN_AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);
  return token;
}

/**
 * 缓存里是否出现了 401（缺 / 错 Admin Token）。
 *
 * **换 token 时复位**：给一次重试机会 —— 否则旧 token 的错误会一直把 gate 关着，
 * 而且错 token 在每 5~15s 的轮询下会把本机 IP 撞满限流（5 次/60s → 封 60s）。
 */
export function useAuthErrorSignal(): boolean {
  const queryClient = useQueryClient();
  const [hasError, setHasError] = useState(false);
  useEffect(() => {
    const scan = () => {
      setHasError(
        queryClient
          .getQueryCache()
          .getAll()
          .some(
            (query) =>
              query.state.error instanceof ApiError &&
              query.state.error.status === 401,
          ),
      );
    };
    scan();
    const unsubscribe = queryClient.getQueryCache().subscribe(scan);
    const onAuthChanged = () => setHasError(false);
    window.addEventListener(ADMIN_AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      unsubscribe();
      window.removeEventListener(ADMIN_AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, [queryClient]);
  return hasError;
}

/** 网关状态视图；`includeArchived` = 把**已归档**的网关也带回来（默认隐藏）。 */
export function useGatewayStatusView(includeArchived = false) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    // 归档开关进 key：两个集合各自缓存，切回来不用重新等。
    queryKey: ["gateway-status-view", includeArchived],
    queryFn: () => fetchGatewayStatusView(includeArchived),
    // 有 token 才发（5s 轮询）；无 token **不轮询**（`false`）—— 不发就不会拿 401、更不会回落成假数据。
    refetchInterval: enabled ? 5_000 : false,
    enabled,
  });
}

export function useGatewayStatus(gatewayId: string) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["gateway-status", gatewayId],
    queryFn: () => fetchGatewayStatus(gatewayId),
    refetchInterval: enabled ? 5_000 : false,
    enabled: enabled && Boolean(gatewayId),
  });
}

/** 轮询网关历史序列；Query key 包含窗口，避免不同时间范围共享缓存。 */
export function useGatewayHistory(gatewayId: string, window = "1h") {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken()) && Boolean(gatewayId);
  return useQuery({
    queryKey: ["gateway-history", gatewayId, window],
    queryFn: () => fetchGatewayHistory(gatewayId, window),
    refetchInterval: enabled ? 15_000 : false,
    enabled,
  });
}

/** 批量查询列表页网关历史，避免每张卡片各自创建一套 Query 生命周期。 */
export function useGatewayHistories(gatewayIds: string[], window = "1h") {
  useAuthVersion();
  const hasAdminToken = Boolean(getAdminApiToken());
  const enabled = hasAdminToken && gatewayIds.length > 0;
  return useQuery({
    queryKey: ["gateway-histories", gatewayIds, window],
    queryFn: async () => {
      const results = await Promise.all(
        gatewayIds.map((gatewayId) => fetchGatewayHistory(gatewayId, window)),
      );
      return Object.fromEntries(
        results.map((result) => [result.data.gatewayId, result]),
      );
    },
    refetchInterval: enabled ? 15_000 : false,
    enabled,
  });
}

/** 批量查询当前网关下 Agent 的历史，保持每个 Agent 独立缓存和错误回退。 */
export function useAgentHistories(gatewayId: string, agentIds: string[]) {
  useAuthVersion();
  const hasAdminToken = Boolean(getAdminApiToken());
  const enabled = hasAdminToken && Boolean(gatewayId) && agentIds.length > 0;
  return useQuery({
    queryKey: ["agent-histories", gatewayId, agentIds],
    queryFn: async () => {
      const results = await Promise.all(
        agentIds.map((agentId) => fetchAgentHistory(gatewayId, agentId)),
      );
      return Object.fromEntries(
        results.map((result) => [result.data.agentId, result]),
      );
    },
    refetchInterval: enabled ? 15_000 : false,
    enabled,
  });
}

export function useGatewayLifecycle(gatewayId: string) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["gateway-lifecycle", gatewayId],
    queryFn: () => fetchGatewayLifecycle(gatewayId),
    refetchInterval: enabled ? 10_000 : false,
    enabled: enabled && Boolean(gatewayId),
  });
}

/** 换绑审计：谁在什么时候把该网关绑到哪个客户（随实例列表一起刷新）。 */
export function useGatewayBindingHistory(gatewayId: string) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["gateway-binding-history", gatewayId],
    queryFn: () => fetchGatewayBindingHistory(gatewayId),
    refetchInterval: enabled ? 10_000 : false,
    enabled: enabled && Boolean(gatewayId),
  });
}

/**
 * 最近一次绑定命令（下发记录）。
 *
 * 轮询口径与体检/重启一致：命令在飞（pending / leased）时每 1.5s 追一次，
 * 到终态就停；绑定是异步的，停太早会让人以为“一直不生效”。
 */
export function useGatewayBindCommand(gatewayId: string) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["gateway-bind-command", gatewayId],
    queryFn: () => fetchGatewayBindCommand(gatewayId),
    enabled: enabled && Boolean(gatewayId),
    refetchInterval: (query) => {
      const state = query.state.data?.data?.state;
      if (!state) return false;
      return state === "pending" || state === "leased" ? 1500 : false;
    },
  });
}

/** 批量查询多网关下的 Agent 状态（版本发布页展示各 Agent 当前版本）。 */
export function useGatewayAgentsForAll(gatewayIds: string[]) {
  useAuthVersion();
  const hasAdminToken = Boolean(getAdminApiToken());
  const enabled = hasAdminToken && gatewayIds.length > 0;
  return useQuery({
    queryKey: ["all-gateway-agents", gatewayIds],
    queryFn: async () => {
      const results = await Promise.all(
        gatewayIds.map((gatewayId) => fetchGatewayAgents(gatewayId)),
      );
      return results.flatMap((result, index) =>
        (result.data ?? []).map((agent) => ({
          ...agent,
          gatewayId: gatewayIds[index],
        })),
      );
    },
    refetchInterval: enabled ? 15_000 : false,
    enabled,
  });
}

export function useAllAgents() {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["all-agents"],
    queryFn: fetchAllAgents,
    refetchInterval: enabled ? 10_000 : false,
    enabled,
  });
}

export function useGatewayAgents(gatewayId: string) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["gateway-agents", gatewayId],
    queryFn: () => fetchGatewayAgents(gatewayId),
    refetchInterval: enabled ? 5_000 : false,
    enabled: enabled && Boolean(gatewayId),
  });
}

export function useGatewayList() {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["gateway-list"],
    queryFn: fetchGatewayList,
    refetchInterval: enabled ? 5_000 : false,
    enabled,
  });
}

/** 一次拉取多个网关的在线率，返回 { gateway_id: uptime|null } 映射（列表页用）。 */
/**
 * 自动探测最新版本（GitHub 列 releases / COS 从已知版本往后探）。
 *
 * 只在组件/基准版本/来源变化时重取；`staleTime` 内不因窗口聚焦重复探测。
 */
export function usePackageLatest(
  component: string,
  baseVersion?: string,
  source?: "hub" | "github" | "cos",
  useProxy?: boolean,
  target?: string,
) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken()) && Boolean(component);
  return useQuery({
    queryKey: [
      "package-latest",
      component,
      baseVersion ?? "",
      source ?? "",
      // 勾选框也是查询条件：切换后要重新探测（不能吃旧结果）。
      useProxy === undefined ? "" : String(useProxy),
      target ?? "",
    ],
    queryFn: () =>
      fetchPackageLatest(component, baseVersion, source, useProxy, target),
    enabled,
    staleTime: 2 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/**
 * 安装包来源（配置里的 `[[packages.sources]]`）：录入页据此按版本号拼 URL。
 *
 * 静态配置（启动期读入），不轮询；没配 token 时不请求，页面自动回落到手工粘贴。
 */
export function usePackageSources() {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["package-sources"],
    queryFn: fetchPackageSources,
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useReleases(component: string) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["releases", component],
    queryFn: () => fetchReleases(component),
    refetchInterval: enabled ? 15_000 : false,
    enabled,
  });
}

/** 一次拉取多个组件的发布记录，返回 `{ component: 版本列表 }`（升级目标版本下拉用）。 */
export function useReleasesForComponents(components: readonly string[]): {
  /** 组件 → 已发布版本（新→旧，接口顺序）。 */
  versions: Record<string, string[]>;
  /** 有任一组件回落到**示例数据**（接口不可达 / 未鉴权）—— 调用方据此别拿假版本去建计划。 */
  source: "real" | "example";
} {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  const results = useQueries({
    queries: components.map((component) => ({
      queryKey: ["releases", component],
      queryFn: () => fetchReleases(component),
      refetchInterval: enabled ? 15_000 : false,
      enabled,
    })),
  });
  const versions: Record<string, string[]> = {};
  let source: "real" | "example" = "real";
  components.forEach((component, index) => {
    const result = results[index]?.data;
    if (result?.source === "example") source = "example";
    versions[component] = result?.data?.map((release) => release.version) ?? [];
  });
  return { versions, source };
}

/** 一条托管安装包 + 数据来源（安装包管理页汇总列表用）。 */
export interface ManagedRelease extends ReleasePackage {
  source: "real" | "example";
}

/**
 * 汇总多个组件的托管安装包，返回扁平列表（新→旧；按组件顺序归并再按时间降序）。
 *
 * 与 `useReleases` 共用 `["releases", component]` 缓存键 —— 录入 / 改状态后失效即可同步。
 */
export function useAllReleases(components: readonly string[]): {
  data: ManagedRelease[];
  isLoading: boolean;
  source: "real" | "example";
} {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  const results = useQueries({
    queries: components.map((component) => ({
      queryKey: ["releases", component],
      queryFn: () => fetchReleases(component),
      refetchInterval: enabled ? 15_000 : false,
      enabled,
    })),
  });
  const records: ManagedRelease[] = [];
  let source: "real" | "example" = "real";
  components.forEach((component, index) => {
    const result = results[index]?.data;
    if (!result) return;
    if (result.source === "example") source = "example";
    for (const release of result.data) {
      records.push({
        ...release,
        component: release.component || component,
        source: result.source,
      });
    }
  });
  records.sort(
    (left, right) =>
      new Date(right.publishedAt).getTime() -
      new Date(left.publishedAt).getTime(),
  );
  return {
    data: records,
    isLoading: results.some((result) => result.isLoading),
    source,
  };
}

/** 实例总览；`includeArchived` = 把**已归档**的实例也带回来（默认隐藏，实例页的开关用这个）。 */
export function useGatewayInstances(includeArchived = false) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["gateway-instances", includeArchived],
    queryFn: () => fetchGatewayInstances(includeArchived),
    refetchInterval: enabled ? 10_000 : false,
    enabled,
  });
}

/**
 * 归档 / 取消归档一台网关；成功后刷新实例与态势两类视图 —— 归档改的正是「哪些网关该出现在
 * 默认视图里」，两处都得跟着变。
 */
export function useSetGatewayArchived() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: { gatewayId: string; archived: boolean }) =>
      setGatewayArchived(command.gatewayId, command.archived),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["gateway-instances"] });
      void queryClient.invalidateQueries({ queryKey: ["gateway-status-view"] });
      void queryClient.invalidateQueries({ queryKey: ["gateway-list"] });
    },
  });
}

/**
 * 隔离 / 解除隔离一台网关。
 *
 * 隔离不改可见集合（不是归档），但会改变「能不能被选成下发目标」——所以同样把实例与态势
 * 两类视图都刷一遍：发布计划页的候选机队就是从这两份数据里算的。
 */
export function useSetGatewayQuarantined() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: {
      gatewayId: string;
      quarantined: boolean;
      reason?: string;
    }) =>
      setGatewayQuarantined(
        command.gatewayId,
        command.quarantined,
        command.reason,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["gateway-instances"] });
      void queryClient.invalidateQueries({ queryKey: ["gateway-status-view"] });
      void queryClient.invalidateQueries({ queryKey: ["gateway-list"] });
    },
  });
}

export function useGatewayUptimes(gatewayIds: string[]) {
  useAuthVersion();
  const hasAdminToken = Boolean(getAdminApiToken());
  // 有 token 才发：无 token 不发请求（也就不会拿 401、不会回落成假的在线率）。
  const enabled = hasAdminToken && gatewayIds.length > 0;
  return useQuery({
    queryKey: ["gateway-uptimes", gatewayIds],
    queryFn: async () => {
      const results = await Promise.all(
        gatewayIds.map((id) => fetchGatewayUptime(id)),
      );
      const map: Record<string, number | null> = {};
      for (const result of results) {
        map[result.data.gatewayId] = result.data.uptime;
      }
      return map;
    },
    enabled,
    refetchInterval: enabled ? 5_000 : false,
  });
}

export function useCreateGatewayInstance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: CreateGatewayInstanceCommand) =>
      createGatewayInstance(command),
    // 创建成功后立即刷新总览，避免等待轮询周期才能看到新实例。
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["gateway-instances"] }),
  });
}

export function useBindGatewayCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: BindGatewayCustomerCommand) =>
      bindGatewayCustomer(command),
    // 绑定后列表/详情/审计都要立刻反映（否则得等 10s 轮询）。
    onSuccess: (_binding, command) => {
      void queryClient.invalidateQueries({ queryKey: ["gateway-instances"] });
      void queryClient.invalidateQueries({
        queryKey: ["gateway-binding-history", command.gatewayId],
      });
      // 刚下发的那条命令要马上出现在「下发记录」里（pending → 会被轮询追到终态）。
      void queryClient.invalidateQueries({
        queryKey: ["gateway-bind-command", command.gatewayId],
      });
    },
  });
}

export function useReleaseGatewayWpInsId() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: ReleaseGatewayWpInsIdCommand) =>
      releaseGatewayWpInsId(command),
    // 释放后「当前绑定」与可绑定的空闲车道都变了，列表立即刷新。
    onSuccess: (_binding, command) => {
      void queryClient.invalidateQueries({ queryKey: ["gateway-instances"] });
      void queryClient.invalidateQueries({
        queryKey: ["gateway-binding-history", command.gatewayId],
      });
    },
  });
}

/** 生成/轮换一次性接入券（明文仅返回一次，由调用方立即展示）。 */
export function useRotateGatewayLinkToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: RotateGatewayLinkTokenCommand) =>
      rotateGatewayLinkToken(command),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["gateway-instances"] }),
  });
}

export function useGatewayInitialConfig() {
  return useMutation({
    mutationFn: (command: GetGatewayInitialConfigCommand) =>
      fetchGatewayInitialConfig(command),
  });
}

export function usePublishRelease(component: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: PublishReleaseCommand) =>
      publishRelease(component, command),
    // 只入队：先把新任务拉进「下载任务」列表；发布记录等任务成功后再刷。
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["release-jobs"] });
    },
  });
}

/** 多平台一次录入（galaxy-ops 两平台 / galaxy-flow 等三平台齐备）：同样只入队，成功后刷新任务列表。 */
export function usePublishReleaseBatch(component: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: PublishReleaseBatchCommand) =>
      publishReleaseBatch(component, command),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["release-jobs"] });
    },
  });
}

/**
 * 取消一条排队中的下载任务。成功后刷新当前任务与任务列表（状态会变成 `canceled`）。
 */
export function useCancelJob() {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["release-job"] });
    void queryClient.invalidateQueries({ queryKey: ["release-jobs"] });
    // 通用任务队列页看的是同一批任务，取消后一起刷。
    void queryClient.invalidateQueries({ queryKey: ["jobs"] });
  };
  return useMutation({
    mutationFn: (jobId: string) => cancelJob(jobId),
    onSuccess: refresh,
    // 409（已开始 / 已终结）说明本地状态旧了：照样刷新，让行切到真实状态。
    onError: refresh,
  });
}

/**
 * 某组件的**远程包下载任务**（新→旧）。
 *
 * 有排队 / 执行中的任务时 2s 轮询，全部到终态就停 —— 录入页按它显示「排队中 / 取包中 /
 * 成功 / 失败」以及失败原因；刷新页面也还能看到最近的任务。
 */
export function useReleaseJobs(component: string) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["release-jobs", component],
    queryFn: () => fetchReleaseJobs(component),
    refetchInterval: (query) => {
      // 拉取失败也继续重试：一次抖动不应该让「在飞任务」的反馈永久停在旧状态。
      if (query.state.status === "error") return 5000;
      const jobs = query.state.data ?? [];
      // 非终态（含未知中间态）就继续问；列表为空时不必空转。
      return jobs.some((job) => !isReleaseJobTerminal(job.state))
        ? 2000
        : false;
    },
    enabled,
  });
}

/**
 * 单条下载任务的反馈（表单用）。
 *
 * **按 job_id 单独轮询**，不依赖「最近 N 条」列表：任务可能因为列表上限 / 列表接口抖动
 * 而暂时看不到，但当前这次提交必须一直追到终态。没拿到过数据 / 状态不认识时继续轮询，
 * 只有 `succeeded` / `failed` 才停。
 */
export function useReleaseJob(jobId: string | null) {
  useAuthVersion();
  const enabled = Boolean(jobId) && Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["release-job", jobId],
    queryFn: () => fetchReleaseJob(jobId as string),
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state !== undefined && isReleaseJobTerminal(state) ? false : 2000;
    },
    enabled,
  });
}

/**
 * 通用任务队列（`GET /api/v1/admin/jobs`，新→旧）。
 *
 * 有非终态任务时 2s 轮询，全部结束就停；拉取失败时 5s 重试（一次抖动不应该让「在飞任务」
 * 永久停在旧状态 —— 与 `useReleaseJobs` 同一取舍）。
 */
export function useJobs(query: AdminJobQuery = {}) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["jobs", query],
    queryFn: () => fetchJobs(query),
    refetchInterval: (result) => {
      if (result.state.status === "error") return 5000;
      const jobs = result.state.data ?? [];
      return jobs.some((job) => !isAdminJobTerminal(job.state)) ? 2000 : false;
    },
    enabled,
  });
}

/**
 * 客户列表 + 客户外部地址（`GET /api/v1/admin/customers`）。
 *
 * 30s 轮询：外部地址快照由 field-api 周期分发，页面保持近实时。
 */
export function useCustomers() {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["customers"],
    queryFn: fetchCustomers,
    refetchInterval: enabled ? 30_000 : false,
    enabled,
  });
}

/**
 * 客户探测授权列表（`GET /api/v1/admin/lighthouse/tasks`，新→旧）。
 *
 * 5s 轮询：授权是「刚下发 → 灯塔拉取 → 过期」的短生命周期状态，打开页面就能看到变化。
 */
export function useLightAuthorizations(query: LightAuthorizationQuery = {}) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["light-authorizations", query],
    queryFn: () => fetchLightAuthorizations(query),
    refetchInterval: 5000,
    enabled,
  });
}

/** 已注册灯塔节点列表（管理面；节点态势 / 节点管理据此区分网关与探灯）。 */
export function useLighthouseNodes() {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["lighthouse-nodes"],
    queryFn: fetchLighthouseNodes,
    refetchInterval: enabled ? 15_000 : false,
    enabled,
  });
}

/** 中心灯塔实测运行态开关（管理面「探测授权」页）。 */
export function useLightSettings() {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["light-settings"],
    queryFn: fetchLightSettings,
    enabled,
  });
}

/** 切换中心灯塔实测开关，成功后立即刷新区内开关状态。 */
export function useUpdateLightSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => updateLightSettings(enabled),
    onSuccess: (settings) => {
      queryClient.setQueryData(["light-settings"], settings);
      void queryClient.invalidateQueries({ queryKey: ["light-authorizations"] });
    },
  });
}

/** 解析 GitHub Release（拉 tag + 多平台制品地址），供录入页一键填充。非写操作，不刷新缓存。 */
export function useResolveGitHubRelease() {
  return useMutation({
    mutationFn: (vars: { releaseUrl: string; useProxy?: boolean }) =>
      resolveGitHubRelease(vars.releaseUrl, vars.useProxy),
  });
}

/** 解析 COS 路径（列前缀 + 读回 sha256 元数据），供录入页一键填充。非写操作，不刷新缓存。 */
export function useResolveCosPath() {
  return useMutation({
    mutationFn: (cosPath: string) => resolveCosPath(cosPath),
  });
}

/** 解析 wist-hub 上的组件/版本，供录入页一键填充。非写操作，不刷新缓存。 */
export function useResolveHubRelease() {
  return useMutation({
    mutationFn: (vars: {
      component: string;
      version?: string;
      target?: string;
    }) => resolveHubRelease(vars.component, vars.version, vars.target),
  });
}

/** 改某组件某版本的托管状态（published / expired），成功后刷新该组件历史。 */
export function useSetReleaseStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      component: string;
      version: string;
      status: ReleaseStatus;
    }) => setReleaseStatus(vars.component, vars.version, vars.status),
    onSuccess: (_data, vars) =>
      queryClient.invalidateQueries({ queryKey: ["releases", vars.component] }),
  });
}

/**
 * 灰度发布计划列表。
 *
 * 传 `includeArchived = true` 时把**已归档**的执行记录也带回来（发布执行页的「已归档」
 * 分区用）；其他页面默认只取未归档的。
 */
export function useUpgradePlans(includeArchived = false) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  return useQuery({
    queryKey: ["upgrade-plans", includeArchived],
    queryFn: () => fetchUpgradePlans(includeArchived),
    refetchInterval: enabled ? 15_000 : false,
    enabled,
  });
}

/** 单份计划及其逐目标进度（计划详情）。 */
export function useUpgradePlan(planId: string | null) {
  useAuthVersion();
  return useQuery({
    queryKey: ["upgrade-plan", planId],
    queryFn: () => fetchUpgradePlan(planId as string),
    enabled: Boolean(planId) && Boolean(getAdminApiToken()),
  });
}

export function useCreateUpgradePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: CreateUpgradePlanCommand) =>
      createUpgradePlan(command),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
    },
  });
}

/**
 * 生成单台网关的**手动升级执行脚本**（不建计划、不下发任务）。
 *
 * 写类操作：失败要冒出来（不回落示例数据），由页面直接展示错误。
 */
export function useGatewayUpgradeScript() {
  return useMutation({
    mutationFn: (command: GatewayUpgradeScriptCommand) =>
      fetchGatewayUpgradeScript(command),
  });
}

/** 批准（进入第一阶段）与推进（下一阶段）共用一套刷新（同页相邻按钮）。 */
export function useApproveUpgradePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: PlanRefCommand) => approveUpgradePlan(command),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plan"] });
    },
  });
}

export function useAdvanceUpgradePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: PlanRefCommand) => advanceUpgradePlan(command),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plan"] });
    },
  });
}

/** 取消一份尚未终结的计划（draft / rolling → canceled）。 */
export function useCancelUpgradePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: PlanRefCommand) => cancelUpgradePlan(command),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plan"] });
    },
  });
}

/**
 * 重派失败目标（「重试」）：中心新建一份**补跑计划**，返回的是那份新计划。
 *
 * 成功后刷新列表与详情 —— 新计划会出现在列表里（`-retry` 结尾），页面据此说清「重派成了哪一份」。
 */
export function useRetryUpgradePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: RetryPlanCommand) => retryUpgradePlan(command),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plan"] });
    },
  });
}

/**
 * 归档 / 取消归档一份执行记录（只改列表可见性，不改计划状态、不触发网关）。
 *
 * 归档是标记：计划与逐目标条目全留，随时可以取消归档恢复。
 */
export function useSetPlanArchived() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (command: { planId: string; archived: boolean }) =>
      setPlanArchived(command.planId, command.archived),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plan"] });
    },
  });
}

/**
 * 删除一份执行记录（物理删除，不可恢复）。
 *
 * 只对**终结态**（完成 / 失败 / 取消）开放；中心同样会拒执行中的计划（409）。
 */
export function useDeletePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => deletePlan(planId),
    onSuccess: () => invalidateRolloutPlans(queryClient),
  });
}

/** 批量删除的逐条结果：单条失败不打断其余，页面据此报「删了几条 / 哪几条没删掉」。 */
export interface DeletePlansResult {
  deleted: number;
  failed: { planId: string; error: unknown }[];
}

/**
 * 批量清理失败记录（发布执行页的「清理失败记录」）。
 *
 * 中心只有单条 `DELETE`；这里**顺序**逐条删（不并发，避免一次写出 N 个请求把中心打满）。
 * 单条失败不打断其余 —— 返回成功计数与失败清单，页面才能把「部分清理」说清楚。
 */
export function useDeletePlans() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (planIds: string[]): Promise<DeletePlansResult> => {
      const failed: DeletePlansResult["failed"] = [];
      let deleted = 0;
      for (const planId of planIds) {
        try {
          await deletePlan(planId);
          deleted += 1;
        } catch (error) {
          failed.push({ planId, error });
        }
      }
      return { deleted, failed };
    },
    onSuccess: () => invalidateRolloutPlans(queryClient),
  });
}

/** 计划列表 / 详情的统一刷新（删除、归档、批准、推进、重派都会改它们）。 */
function invalidateRolloutPlans(
  queryClient: ReturnType<typeof useQueryClient>,
): void {
  void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
  void queryClient.invalidateQueries({ queryKey: ["upgrade-plan"] });
}

/**
 * 中心（后端）版本（`GET /api/v1/version`）。
 *
 * 与别的查询不同，这条**不**等 admin token：端点是公开的，未登录时也要显示后端版本。
 * 版本只在中心重启后才会变，`staleTime: Infinity` 让一次会话只取一次（切窗口不重拉）。
 * 失败不刷新成示例值：拿不到就是未知，由版本块显示成 `—`。
 *
 * 注意：**不走 `fetchOrFallback`** —— 版本号绝不回落示例数据（`useExampleFallbackCount` 只看
 * `data.source === "example"`，本查询的数据是裸字符串，天然不会计入回落计数）。
 */
export function useBackendVersion() {
  return useQuery({
    queryKey: ["backend-version"],
    queryFn: fetchBackendVersion,
    staleTime: Infinity,
  });
}

// ── 网关运行时操作（体检 / 重启）──
//
// 轮询口径：后端返回的 `state` 是命令队列状态（pending → leased → done/failed/expired）。
// **只在这三个终态停**（`isTerminalCommandState`）；其它取值（老后端 / 契约漂移）继续轮询，
// 宁可能多问几次，也不能把“还在跑”提前当成“结束了”。

/** 最近一次体检（含报告）。体检在飞时每 1.5s 自动刷新。 */
export function useLatestGatewayDiagnose(gatewayId: string) {
  return useQuery({
    queryKey: ["gateway-diagnose", gatewayId],
    queryFn: () => fetchLatestGatewayDiagnose(gatewayId),
    enabled: Boolean(gatewayId),
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state === "pending" || state === "leased" ? 1500 : false;
    },
  });
}

/** 一条控制命令的状态；未到终态时每 1.5s 自动刷新。 */
export function useGatewayCommandStatus(
  gatewayId: string,
  commandId: string | null,
) {
  return useQuery({
    queryKey: ["gateway-command", gatewayId, commandId],
    queryFn: () => fetchGatewayControlCommand(gatewayId, commandId ?? ""),
    enabled: Boolean(gatewayId && commandId),
    refetchInterval: (query) =>
      isTerminalCommandState(query.state.data?.state) ? false : 1500,
  });
}

/** 下发一次体检。成功后立刻刷新「最近一次体检」（会先显示 pending）。 */
export function useRunGatewayDiagnose() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (gatewayId: string) => enqueueGatewayDiagnose(gatewayId),
    onSuccess: (_result, gatewayId) => {
      void queryClient.invalidateQueries({
        queryKey: ["gateway-diagnose", gatewayId],
      });
    },
  });
}

/**
 * 让网关立即上报一次 Agent 明细 / 数据清单。
 *
 * 下发成功后立刻作废机队查询：命令是异步的（gwlinkd 短轮询取走），页面会用自己的
 * 5s 轮询拿到新数据；这里不做本地乐观合并，避免把「已下发」显示成「已刷新」。
 */
export function useReportGatewayAgents() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (gatewayId: string) => enqueueGatewayReportAgents(gatewayId),
    onSuccess: (_result, gatewayId) => {
      void queryClient.invalidateQueries({
        queryKey: ["gateway-agents", gatewayId],
      });
    },
  });
}

/**
 * 某台 Agent 的最近几条调查任务（含证据就绪）。
 *
 * 轮询节奏分三档：
 *   · 还有任务没终态（`queued` / `claimed`）/ 报告刚下发但证据未就绪 → 5s；
 *   · **刚下发、任务行还没上来** → 5s（这一步最容易漏：中心的任务列表来自网关随 60s 机队
 *     上报带上来的 `investigations[]`，下发后头一次 refetch 必然是空表；只按「有没有 pending
 *     任务」决定轮询，会把页面永远停在「已下发，等网关取走」）；
 *   · 已下发很久但仍无任务行（离线机器）→ 30s 慢轮询，不拿 5s 去打一个不动的目标；
 *   · 全部终态且证据已就绪（或明确不可用）→ 停，由用户手动刷新。
 */
const INVESTIGATION_FAST_POLL_MS = 5_000;
const INVESTIGATION_SLOW_POLL_MS = 30_000;
/** 下发后「认为它还在路上」的窗口：与网关的待执行窗口（1h）错开，只覆盖最可能的 10 分钟。 */
const INVESTIGATION_DISPATCH_GRACE_MS = 10 * 60_000;

export function useAgentInvestigations(gatewayId: string, agentId: string) {
  useAuthVersion();
  const enabled =
    Boolean(getAdminApiToken()) && Boolean(gatewayId) && Boolean(agentId);
  return useQuery({
    queryKey: ["agent-investigations", gatewayId, agentId],
    queryFn: () => fetchAgentInvestigations(gatewayId, agentId),
    refetchInterval: (query) => {
      if (!enabled) return false;
      const data = query.state.data;
      const tasks = data?.tasks ?? [];
      // 终态是闭集：`expired` / `superseded` 已经是「结束」了，不能当成还在跑。
      const pending = tasks.some(
        (task) =>
          task.state === "queued" ||
          task.state === "claimed" ||
          task.evidence.reason === "not_yet_available",
      );
      if (pending) return INVESTIGATION_FAST_POLL_MS;
      if (tasks.length > 0) return false;
      // 没有任务行：刚下发就继续追，追了很久就降频（机器可能一直离线）。
      const requestedAt = data?.lastDispatch?.requestedAt;
      if (!requestedAt) return false;
      const age = Date.now() - Date.parse(requestedAt);
      if (!Number.isFinite(age)) return INVESTIGATION_SLOW_POLL_MS;
      return age < INVESTIGATION_DISPATCH_GRACE_MS
        ? INVESTIGATION_FAST_POLL_MS
        : INVESTIGATION_SLOW_POLL_MS;
    },
    enabled,
  });
}

/** 发起一次调查。 */
export function useLaunchAgentInvestigation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      gatewayId: string;
      agentId: string;
      topic: string;
      top?: number;
      minSize?: number;
      depth?: number;
      maxSeconds?: number;
      since?: number;
      limit?: number;
      source?: string;
      reason?: string;
    }) =>
      launchAgentInvestigation(input.gatewayId, input.agentId, {
        topic: input.topic,
        top: input.top,
        minSize: input.minSize,
        depth: input.depth,
        maxSeconds: input.maxSeconds,
        since: input.since,
        limit: input.limit,
        source: input.source,
        reason: input.reason,
      }),
    onSuccess: (_result, input) => {
      // 命令是异步的（gwlinkd 短轮询取走）；只作废查询，让上面的 5s 轮询拿到真实进度。
      void queryClient.invalidateQueries({
        queryKey: ["agent-investigations", input.gatewayId, input.agentId],
      });
    },
  });
}

/**
 * 读报告正文（中心代理证据库）。缓存按 `command_id` 计，证据不可变，重取没有意义。
 */
export function useAgentInvestigationContent(
  gatewayId: string,
  agentId: string,
  commandId: string | null,
) {
  useAuthVersion();
  return useQuery({
    queryKey: ["agent-investigation-content", gatewayId, agentId, commandId],
    queryFn: () =>
      fetchAgentInvestigationContent(gatewayId, agentId, commandId as string),
    enabled: Boolean(getAdminApiToken()) && Boolean(commandId),
    staleTime: Infinity,
    retry: false,
  });
}

/** 下发重启（`gateway` 容器 / `gwlinkd` 宿主常驻）。 */
export function useRestartGatewayRuntime() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { gatewayId: string; target: GatewayControlTarget }) =>
      enqueueGatewayRestart(input.gatewayId, input.target),
    onSuccess: (_result, input) => {
      // 重启会换掉进程/容器：状态视图与体检记录都要重新取。
      void queryClient.invalidateQueries({
        queryKey: ["gateway-command", input.gatewayId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["gateway-status", input.gatewayId],
      });
    },
  });
}

// ── 规则 / 配置发布入口（wparse-rules / wparse-infra） ──
//
// tag 候选是读接口；发布是写接口。两者都**不回落示例数据**：候选列表为空就是没有候选，
// 发布失败必须显式报错（与体检 / 重启同一取舍）。

export function useWparseRepos() {
  return useQuery({
    queryKey: ["wparse-repos"],
    queryFn: fetchWparseRepos,
    staleTime: 60_000,
  });
}

/**
 * 某个入口的 tag 候选。
 *
 * `refresh()` 会让**下一次**请求带 `refresh=true` 绕过服务端缓存；平时走缓存（默认 60s）。
 * 用 ref 而不是 queryKey：刷新按钮不应改变缓存身份，否则页面上会留下两套 tag 列表。
 */
export function useWparseTags(repoName: string, enabled = true) {
  const refreshNext = useRef(false);
  const query = useQuery({
    queryKey: ["wparse-tags", repoName],
    queryFn: () => {
      const refresh = refreshNext.current;
      refreshNext.current = false;
      return fetchWparseTags(repoName, { refresh });
    },
    enabled: Boolean(repoName) && enabled,
    staleTime: 30_000,
  });
  return {
    ...query,
    refresh: () => {
      refreshNext.current = true;
      return query.refetch();
    },
  };
}

export function usePublishWparseRelease(repoName: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      tag: string;
      gatewayIds: string[];
      reason?: string;
      verifyTag?: boolean;
    }): Promise<WparsePublishResult> => publishWparseRelease(repoName, input),
    onSuccess: () => {
      // 发布入口只**建计划**：新计划要立刻出现在「发布执行」页的待审批列表里。
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plans"] });
      void queryClient.invalidateQueries({ queryKey: ["upgrade-plan"] });
    },
  });
}

// ── 指令（Command）资源：`/api/v1/admin/commands` ──
//
// 读列表不回落示例数据（`fetchAdminCommands` 直接走 `requestJson`）：这是机队正在执行的
// 真实指令，假行会让人以为下过单。轮询口径与体检一致：
//   · 还有未终态的指令（validated / queued / leased）→ 5s；
//   · 全终态 → 15s 慢轮询（运维可能刚在别处下发了一条）。

export function useAdminCommands(query: AdminCommandListQuery = {}) {
  useAuthVersion();
  const enabled = Boolean(getAdminApiToken());
  const kind = query.kind ?? "";
  const state = query.state ?? "";
  const limit = query.limit ?? 0;
  return useQuery({
    queryKey: ["admin-commands", kind, state, limit],
    queryFn: () =>
      fetchAdminCommands({
        kind: kind || undefined,
        state: state || undefined,
        limit: limit || undefined,
      }),
    enabled,
    refetchInterval: (queryResult) => {
      if (!enabled) return false;
      const list = queryResult.state.data ?? [];
      const active = list.some(
        (command) => !isTerminalAdminCommandState(command.state),
      );
      return active ? 5_000 : 15_000;
    },
  });
}

export function useCreateAdminCommand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAdminCommandInput) => createAdminCommand(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

export function useDispatchAdminCommand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { commandId: string; targetIds?: string[] }) =>
      dispatchAdminCommand(input.commandId, input.targetIds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

export function useCancelAdminCommand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commandId: string) => cancelAdminCommand(commandId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

// ── 迁出通道（自检 / 限时观测 / 事实抽取）的下发 ──

export function useLaunchAgentSelfCheck() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      gatewayId: string;
      agentId: string;
      reason?: string;
    }) => launchAgentSelfCheck(input.gatewayId, input.agentId, input.reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

export function useLaunchAgentWatchFlow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      gatewayId: string;
      agentId: string;
      options: LaunchAgentWatchFlowInput;
    }) =>
      launchAgentWatchFlow(input.gatewayId, input.agentId, input.options),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

export function useLaunchAgentFactExtract() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      gatewayId: string;
      agentId: string;
      options: LaunchAgentFactExtractInput;
    }) =>
      launchAgentFactExtract(input.gatewayId, input.agentId, input.options),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

/** 发现快照立即重采（复用 `refresh_facts`）。 */
export function useLaunchAgentFactRefresh() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      gatewayId: string;
      agentId: string;
      reason?: string;
    }) => launchAgentFactRefresh(input.gatewayId, input.agentId, input.reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

export interface FactRefreshFanOutFailure {
  agentId: string;
  error: unknown;
}

export interface FactRefreshFanOutResult {
  created: { agentId: string; commandId: string }[];
  failed: FactRefreshFanOutFailure[];
}

/**
 * 发现快照立即重采「该网关全体 Agent」：按网关内 Agent 清单逐台创建一条指令。
 *
 * 后端契约是「一个目标网关 + 一个 `agent_id`」，所以全体下发由前端逐台展开（每台一条
 * `gateway.agent-fact-refresh`，仍可逐条看回执）。顺序提交而不是 `Promise.all`：
 * 避免一次性把中心打满，失败也能逐台归因。
 */
export function useLaunchFactRefreshForAgents() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      gatewayId: string;
      agentIds: string[];
      reason?: string;
      dispatchNow?: boolean;
    }): Promise<FactRefreshFanOutResult> => {
      const requests = buildFactRefreshFanOutRequests(
        input.gatewayId,
        input.agentIds,
        { reason: input.reason, dispatchNow: input.dispatchNow },
      );
      const created: { agentId: string; commandId: string }[] = [];
      const failed: FactRefreshFanOutFailure[] = [];
      for (const request of requests) {
        const agentId = String(request.payload.agent_id ?? "");
        try {
          const command = await createAdminCommand({
            kind: request.kind,
            targetType: request.target.type,
            targetIds: request.target.ids,
            payload: request.payload,
            reason: request.reason,
            dispatchNow: request.dispatch_now,
          });
          created.push({ agentId, commandId: command.commandId });
        } catch (error) {
          failed.push({ agentId, error });
        }
      }
      return { created, failed };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

export interface AgentBatchCommandFailure {
  gatewayId: string;
  agentId: string;
  error: unknown;
}

export interface AgentBatchCommandResult {
  created: { gatewayId: string; agentId: string; commandId: string }[];
  failed: AgentBatchCommandFailure[];
}

/**
 * 需要 `agent_id` 的 Agent 指令（调查 / 自检 / 限时观测 / 事实抽取）的全 Gateway 批量：
 * 每个 `(网关, Agent)` 一条指令。
 *
 * 只建不下发（高危 kind 后端强制 `dispatch_now=false`）；下发由用户在页面上确认后
 * 再调 `useDispatchAdminCommandsBatch`，保持“先建待下发 → 显式下发”两步语义。
 */
export function useLaunchAgentBatchCommands() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      kind: string;
      targets: { gatewayId: string; agentId: string }[];
      fields: CommandFormFields;
      reason?: string;
      dispatchNow?: boolean;
    }): Promise<AgentBatchCommandResult> => {
      const { requests, error } = buildAgentBatchRequests(
        input.kind,
        input.targets,
        input.fields,
        { reason: input.reason, dispatchNow: input.dispatchNow },
      );
      if (error) throw new Error(error);
      const created: AgentBatchCommandResult["created"] = [];
      const failed: AgentBatchCommandFailure[] = [];
      for (const request of requests) {
        const agentId = String(request.payload.agent_id ?? "");
        const gatewayId = request.target.ids[0] ?? "";
        try {
          const command = await createAdminCommand({
            kind: request.kind,
            targetType: request.target.type,
            targetIds: request.target.ids,
            payload: request.payload,
            reason: request.reason,
            dispatchNow: request.dispatch_now,
          });
          created.push({ gatewayId, agentId, commandId: command.commandId });
        } catch (err) {
          failed.push({ gatewayId, agentId, error: err });
        }
      }
      return { created, failed };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

export interface AdminCommandBatchDispatchResult {
  dispatched: string[];
  failed: { commandId: string; error: unknown }[];
  /** 逐条派发回执里带回来的灯塔探测授权摘要（仅暴露面调查会有）。 */
  probes: { commandId: string; lightProbe: AgentLightProbeOutcome }[];
}

/** 对一批已创建（待下发）的指令逐条显式下发；单条失败不打断其余。 */
export function useDispatchAdminCommandsBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      commandIds: string[],
    ): Promise<AdminCommandBatchDispatchResult> => {
      const dispatched: string[] = [];
      const failed: { commandId: string; error: unknown }[] = [];
      const probes: AdminCommandBatchDispatchResult["probes"] = [];
      for (const commandId of commandIds) {
        try {
          const command = await dispatchAdminCommand(commandId);
          dispatched.push(commandId);
          if (command.lightProbe) {
            probes.push({ commandId, lightProbe: command.lightProbe });
          }
        } catch (error) {
          failed.push({ commandId, error });
        }
      }
      return { dispatched, failed, probes };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-commands"] });
    },
  });
}

/**
 * 多网关 Agent 清单（带 `source`）：供批量下发预览用。
 *
 * 不能用 `useGatewayAgentsForAll`：它只透传示例回落的 `data`，预览会把假 Agent 当真。
 */
export function useGatewayAgentsDetailed(gatewayIds: string[]) {
  useAuthVersion();
  const hasAdminToken = Boolean(getAdminApiToken());
  return useQueries({
    queries: gatewayIds.map((gatewayId) => ({
      queryKey: ["gateway-agents-detailed", gatewayId],
      queryFn: () => fetchGatewayAgents(gatewayId),
      refetchInterval: hasAdminToken ? 15_000 : false,
      enabled: hasAdminToken && Boolean(gatewayId),
    })),
  });
}
