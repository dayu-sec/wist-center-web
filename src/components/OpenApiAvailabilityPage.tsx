import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  fetchOpenApiStatus,
  runOpenApiExe,
  type OpenApiDocument,
  type OpenApiExeCheck,
  type OpenApiExeReport,
  type OpenApiGroup,
  type OpenApiGroupAuth,
  type OpenApiInterface,
  type OpenApiOperation,
  type OpenApiStatus,
} from "../api";
import {
  Badge,
  ErrorBanner,
  LoadingDots,
  MetricCard,
  PageShell,
  SectionCard,
  formatRelativeTime,
  type BadgeTone,
} from "./ui";
import {
  curlForOperation,
  isSecured,
  operationsOf,
  parameterRows,
  requestBodyExample,
  responseSummary,
  schemaFields,
} from "./openApiHealth";
import { useCopyFeedback } from "./copyFeedback";
import styles from "./OpenApiAvailabilityPage.module.css";

/**
 * 开放面（第三方调查 API）的「接口说明」页。
 *
 * - **探活**由后端自己做（中心回环打开放面），页面只展示结果；
 * - **接口清单**来自后端 spec（`GET /api/v1/admin/open-api`），页面不维护第二份路径 / 参数；
 * - curl 示例的基地址直接用中心配置的 `open_public_url`（页面不提供手填入口）；
 *   令牌在示例里统一写成 `${WCR_TOKEN}`（示例要能安全复制）；
 * - 页内「执行自检」用下面那个 token 输入框：令牌只活在**本页内存**
 *   （不写 localStorage、不进 URL、不打日志），刷新即清；请求由**中心在本机回环**发出
 *   （`POST /api/v1/admin/open-api/exe`），浏览器不直连开放面 —— 员工电脑到不了 3104。
 *
 * 注意路径不能叫 `/api-health`：dev / 生产都把 `/api` 前缀反代给中心，页面会被吞成 404。
 */
const REFRESH_MS = 30_000;

type Section = "probes" | "api";

function probeTone(probe: OpenApiInterface): BadgeTone {
  if (probe.status === "ok") return "green";
  if (probe.status === "warning") return "amber";
  if (probe.status === "not_configured" || probe.status === "not_verified") {
    return "gray";
  }
  return "red";
}

function probeLabel(probe: OpenApiInterface): string {
  if (probe.status === "ok") return "可用";
  if (probe.status === "warning") return "将到期";
  if (probe.status === "not_verified") return "未验证";
  if (probe.status === "not_configured") return "未配置";
  return "不可用";
}

/** 「最近检查」的人话：刚跑完的那几十次复查不该显示成 0 秒前。 */
function checkedAtLabel(at: number | null): string {
  if (at === null) return "—";
  if (Date.now() - at < 5_000) return "刚刚";
  return formatRelativeTime(new Date(at));
}

function availabilityTone(
  availability: number | null,
): "green" | "amber" | "red" | undefined {
  if (availability === null) return undefined;
  if (availability >= 100) return "green";
  if (availability >= 50) return "amber";
  return "red";
}

/** 老版本后端没有 `groups` 时，把旧的开放面字段折成一组，避免页面空白。 */
function fallbackGroup(data: OpenApiStatus): OpenApiGroup {
  return {
    id: "open",
    label: "第三方开放面",
    description: "第三方调查 API（/api/v1/open/**）。",
    prefix: "/api/v1/open",
    enabled: data.enabled,
    listen_addr: data.listen_addr,
    base_url: data.base_url,
    auth: {
      scheme: "bearer",
      label: "authorization: Bearer wcr_…（wist-cred 签发，需 api 角色）",
      token_var: "WCR_TOKEN",
      required_role: data.required_role,
    },
    required_role: data.required_role,
    credentials_enabled: data.credentials_enabled,
    checked_at_ms: data.checked_at_ms,
    interfaces: data.interfaces,
    openapi: data.openapi,
    openapi_url: "/api/v1/open/openapi.json",
    llms_txt_url: null,
  };
}

interface UiGroup {
  id: string;
  label: string;
  faces: OpenApiGroup[];
}

function probesOfGroups(groups: OpenApiGroup[]): OpenApiInterface[] {
  return groups.flatMap((group) =>
    group.faces?.length
      ? group.faces.flatMap((face) => face.interfaces)
      : group.interfaces,
  );
}

function panelProbeHint(panel: UiGroup): string {
  const probes = probesOfGroups(panel.faces);
  if (probes.length === 0) {
    return panel.faces.some((face) => face.enabled) ? "未配置" : "未启用";
  }
  const ok = probes.filter((probe) => probe.status === "ok").length;
  return `${ok}/${probes.length}`;
}

/** 顶部分组：客户侧接口 + 平台侧接口（internal / open 作为组内两个面）。 */
function mergeGroups(raw: OpenApiGroup[]): UiGroup[] {
  const out: UiGroup[] = [];
  const used = new Set<string>();
  const gateway = raw.find((group) => group.id === "gateway");
  if (gateway) {
    out.push({ id: "gateway", label: gateway.label, faces: [gateway] });
    used.add("gateway");
  }
  const platform = raw.find((group) => group.id === "platform");
  if (platform) {
    out.push({
      id: "platform",
      label: platform.label,
      faces: platform.faces?.length ? platform.faces : [platform],
    });
    used.add("platform");
  } else {
    const faces = raw.filter(
      (group) => group.id === "internal" || group.id === "open",
    );
    if (faces.length > 0) {
      out.push({ id: "platform", label: "平台侧接口", faces });
      faces.forEach((face) => used.add(face.id));
    }
  }
  for (const group of raw) {
    if (used.has(group.id)) continue;
    out.push({
      id: group.id,
      label: group.label,
      faces: group.faces?.length ? group.faces : [group],
    });
  }
  return out;
}

export function OpenApiAvailabilityPage() {
  const [data, setData] = useState<OpenApiStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<Section>("probes");
  const [groupId, setGroupId] = useState<string | null>(null);
  // 令牌只留在内存：不落 localStorage、不进 URL、也不打日志（刷新即清）。
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  // 只在「打开页面之后」统计：这里不是长期趋势，是现场自查。
  const [samples, setSamples] = useState<{ total: number; ok: number }>({
    total: 0,
    ok: 0,
  });
  const mounted = useRef(true);
  const { state: copyState, copy: copyAiUrl } = useCopyFeedback();
  const aiReaderUrl = `${window.location.origin}/api/v1/interfaces/openapi.json`;

  const load = useCallback(async () => {
    try {
      const next = await fetchOpenApiStatus();
      if (!mounted.current) return;
      setData(next);
      setError(null);
      setCheckedAt(Date.now());
      const probes = next.groups?.length
        ? probesOfGroups(next.groups)
        : next.interfaces;
      setSamples((previous) => ({
        total: previous.total + probes.length,
        ok:
          previous.ok + probes.filter((probe) => probe.status === "ok").length,
      }));
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
    };
  }, [load]);

  const groups = useMemo<UiGroup[]>(() => {
    const raw = data?.groups?.length ? data.groups : data ? [fallbackGroup(data)] : [];
    return mergeGroups(raw);
  }, [data]);
  const activePanel = useMemo(
    () => groups.find((group) => group.id === groupId) ?? groups[0] ?? null,
    [groups, groupId],
  );
  const displayGroup = useMemo<OpenApiGroup | null>(() => {
    if (!activePanel) return null;
    if (activePanel.faces.length === 1) return activePanel.faces[0];
    const first = activePanel.faces[0];
    return {
      ...first,
      id: activePanel.id,
      label: activePanel.label,
      enabled: activePanel.faces.some((face) => face.enabled),
      listen_addr: null,
      base_url: null,
      interfaces: activePanel.faces.flatMap((face) => face.interfaces),
      faces: activePanel.faces,
    };
  }, [activePanel]);
  const openFace = useMemo(
    () => activePanel?.faces.find((face) => face.id === "open") ?? null,
    [activePanel],
  );
  const operations = useMemo(
    () =>
      (activePanel?.faces ?? [])
        .flatMap((face, faceIndex) =>
          operationsOf(face.openapi).map((entry) => ({
            ...entry,
            face,
            faceIndex,
          })),
        )
        .sort(
          (left, right) =>
            left.faceIndex - right.faceIndex ||
            left.path.localeCompare(right.path),
        ),
    [activePanel],
  );
  const availability =
    samples.total === 0 ? null : Math.round((samples.ok / samples.total) * 100);
  // 未配置时，「0/0 项正常」会被读成故障；这时如实说「未配置 / 未启用」。
  const probeHint = activePanel
    ? panelProbeHint(activePanel)
    : loading
      ? "读取中…"
      : "暂无结果";

  return (
    <PageShell title="接口说明">
      {/* ErrorBanner 自带与页头一致的宽度口径，所以放在内容块外面，避免被二次收窄。 */}
      {error ? (
        <ErrorBanner>
          读取接口状态失败：{error}
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => void load()}
          >
            重试
          </button>
        </ErrorBanner>
      ) : null}

      <div className={styles.content}>
        <div className={styles.toolbar}>
          {groups.length > 0 ? (
            <div
              className={styles.groupTabs}
              role="tablist"
              aria-label="接口分组"
            >
              {groups.map((panel) => (
                <button
                  key={panel.id}
                  type="button"
                  role="tab"
                  aria-selected={activePanel?.id === panel.id}
                  className={`${styles.groupTab} ${activePanel?.id === panel.id ? styles.groupTabActive : ""}`}
                  onClick={() => setGroupId(panel.id)}
                >
                  {panel.label}
                  <span className={styles.tabHint}>{panelProbeHint(panel)}</span>
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}
          <div className={styles.toolbarRight}>
            <div
              className={styles.viewTabs}
              role="tablist"
              aria-label="接口说明视图"
            >
              <button
                type="button"
                role="tab"
                aria-selected={section === "probes"}
                className={`${styles.viewTab} ${section === "probes" ? styles.viewTabActive : ""}`}
                onClick={() => setSection("probes")}
              >
                接口状态
                <span className={styles.tabHint}>{probeHint}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={section === "api"}
                className={`${styles.viewTab} ${section === "api" ? styles.viewTabActive : ""}`}
                onClick={() => setSection("api")}
              >
                接口定义
                <span className={styles.tabHint}>
                  {operations.length > 0 ? `${operations.length} 个` : "—"}
                </span>
              </button>
            </div>
            <button
              type="button"
              className={styles.button}
              title="重新读取接口探活与接口清单"
              onClick={() => void load()}
            >
              刷新
            </button>
          </div>
        </div>

        <div className={styles.aiCard}>
          <div className={styles.aiCardHead}>
            <div className={styles.aiCardText}>
              <span className={styles.aiCardTitle}>AI 阅读</span>
            </div>
            <button
              type="button"
              className={styles.button}
              onClick={() => void copyAiUrl(aiReaderUrl)}
            >
              {copyState === "ok"
                ? "已复制"
                : copyState === "failed"
                  ? "复制失败"
                  : "复制地址"}
            </button>
          </div>
          <input
            className={`${styles.input} ${styles.inputReadonly} ${styles.aiInput}`}
            value={aiReaderUrl}
            readOnly
            aria-readonly="true"
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>

        {loading && !data ? (
          <SectionCard title="接口状态">
            <LoadingDots />
          </SectionCard>
        ) : null}

        {section === "probes" && displayGroup ? (
          <ProbeSection
            group={displayGroup}
            availability={availability}
            checkedAt={checkedAt}
            samples={samples}
          />
        ) : null}

        {section === "api" && activePanel && displayGroup ? (
          <SectionCard title={`${activePanel.label}清单`}>
            <div className={styles.baseRow}>
              {activePanel.faces.map((face) => (
                <Fragment key={face.id}>
                  <div className={styles.baseField}>
                    <span className={styles.label}>
                      {activePanel.faces.length > 1
                        ? `${face.label}基地址`
                        : "调用基地址（curl 示例用）"}
                    </span>
                    <input
                      className={`${styles.input} ${styles.inputReadonly}`}
                      value={face.base_url ?? ""}
                      readOnly
                      aria-readonly="true"
                      placeholder={
                        face.id === "gateway"
                          ? "未配置 server.public_url"
                          : face.id === "internal"
                            ? "未配置 server.internal_addr"
                            : "未配置 server.open_public_url"
                      }
                      title="来自中心配置；页面不可修改"
                    />
                  </div>
                  {face.id === "open" ? (
                    <div className={styles.baseField}>
                      <span className={styles.label}>
                        {activePanel.faces.length > 1 ? "第三方开放面 API token" : "API token"}
                        <button
                          type="button"
                          className={styles.linkButton}
                          onClick={() => setShowToken((value) => !value)}
                        >
                          {showToken ? "隐藏" : "显示"}
                        </button>
                      </span>
                      <input
                        className={styles.input}
                        type={showToken ? "text" : "password"}
                        value={token}
                        placeholder="wcr_…（wist-cred 签发，需 api 角色）"
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(event) => setToken(event.target.value)}
                      />
                    </div>
                  ) : (
                    <div className={styles.baseField}>
                      <span className={styles.label}>
                        {activePanel.faces.length > 1 ? `${face.label}鉴权` : "调用鉴权"}
                      </span>
                      <input
                        className={`${styles.input} ${styles.inputReadonly}`}
                        value={face.auth.label}
                        readOnly
                        aria-readonly="true"
                        title="来自后端接口分组描述"
                      />
                    </div>
                  )}
                </Fragment>
              ))}
              <div className={styles.metaRow}>
                <Badge tone={operations.length > 0 ? "blue" : "gray"}>
                  {operations.length > 0
                    ? `${operations.length} 个接口`
                    : "无清单"}
                </Badge>
              </div>
            </div>

            {openFace && !openFace.base_url ? (
              <p className={styles.note}>
                开放面还没有对外地址 —— 配{" "}
                <code className={styles.mono}>CENTER_OPEN_DOMAIN</code>（只给域名，按端口派生）或{" "}
                <code className={styles.mono}>CENTER_OPEN_PUBLIC_URL</code>{" "}
                （显式覆盖，走 NAT / 负载均衡时用）后重启中心，curl 示例里就会带上真实地址。
              </p>
            ) : null}

            {operations.length > 0 ? (
              <div className={styles.apiList}>
                {operations.map(({ path, method, operation, face }) => (
                  <OperationCard
                    key={`${face.id}:${method}:${path}`}
                    path={path}
                    method={method}
                    operation={operation}
                    document={face.openapi}
                    baseUrl={face.base_url ?? ""}
                    auth={face.auth}
                    requiredRole={face.required_role ?? face.auth.required_role}
                  />
                ))}
              </div>
            ) : (
              <p className={styles.empty}>
                这个中心版本还没有输出{activePanel.label}清单。
              </p>
            )}

            {openFace ? (
              <SelfCheck token={token} enabled={openFace.enabled} />
            ) : null}

          </SectionCard>
        ) : null}
      </div>
    </PageShell>
  );
}

function ProbeSection({
  group,
  availability,
  checkedAt,
  samples,
}: {
  group: OpenApiGroup;
  availability: number | null;
  checkedAt: number | null;
  samples: { total: number; ok: number };
}) {
  const probeCount = group.interfaces.length;
  const okCount = group.interfaces.filter(
    (probe) => probe.status === "ok",
  ).length;
  const probeToneValue =
    okCount === probeCount ? "green" : okCount === 0 ? "red" : "amber";

  return (
    <SectionCard title={`${group.label}状态`}>
      {probeCount === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>
            {group.enabled ? `${group.label}暂无可探活目标` : `${group.label}未启用`}
          </p>
          <p className={styles.emptyBody}>
            {group.faces && group.faces.length > 1 ? (
              <>
                平台服务面与第三方开放面都没有可探活目标，请检查{" "}
                <code className={styles.mono}>server.internal_addr</code> /{" "}
                <code className={styles.mono}>server.open_addr</code>。
              </>
            ) : group.id === "internal" ? (
              <>
                中心的 <code className={styles.mono}>server.internal_addr</code>{" "}
                为空，平台服务面没有独立的 listener。
              </>
            ) : group.id === "open" ? (
              <>
                中心的 <code className={styles.mono}>server.open_addr</code>{" "}
                为空，这一版没有可探活的目标。
              </>
            ) : (
              <>
                请确认 <code className={styles.mono}>server.listen_addr</code> 与路由配置。
              </>
            )}
          </p>
          {group.id !== "gateway" &&
          !(group.faces && group.faces.length > 1) ? (
            <ol className={styles.steps}>
              <li>
                配置{" "}
                <code className={styles.mono}>
                  {group.id === "internal" ? "server.internal_addr" : "server.open_addr"}
                </code>
                （{group.id === "internal" ? "平台服务" : "开放面"}监听地址）。
              </li>
              <li>重启中心。此后本页会出现 listener 与路由两项探活，并按上面节奏自动复查。</li>
            </ol>
          ) : null}
        </div>
      ) : (
        <>
          <div className={styles.statusBar}>
            <Badge tone={group.enabled ? "green" : "gray"}>
              {group.enabled ? `${group.label}已启用` : `${group.label}未启用`}
            </Badge>
            {group.faces && group.faces.length > 1 ? (
              group.faces.map((face) => (
                <span key={face.id} className={styles.chip}>
                  {face.label}{" "}
                  <code className={styles.mono}>
                    {face.base_url ?? face.listen_addr ?? (face.enabled ? "未配置地址" : "未启用")}
                  </code>
                </span>
              ))
            ) : (
              <>
                {group.listen_addr ? (
                  <span className={styles.chip}>
                    监听 <code className={styles.mono}>{group.listen_addr}</code>
                  </span>
                ) : null}
                {group.base_url ? (
                  <span className={styles.chip}>
                    对外地址 <code className={styles.mono}>{group.base_url}</code>
                  </span>
                ) : null}
              </>
            )}
          </div>

          <div className={styles.metrics}>
            <MetricCard
              label="探活项"
              value={`${okCount}/${probeCount}`}
              tone={probeToneValue}
            />
            <MetricCard
              label="本次会话可用率"
              value={availability === null ? "—" : `${availability}%`}
              tone={availabilityTone(availability)}
            />
            <MetricCard
              label="最近检查"
              value={checkedAtLabel(checkedAt)}
            />
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>检查</th>
                  <th>覆盖</th>
                  <th>状态</th>
                  <th>延迟</th>
                  <th>说明</th>
                </tr>
              </thead>
              <tbody>
                {group.interfaces.map((probe) => (
                  <tr key={probe.id}>
                    <td>
                      <div className={styles.probeLabel}>{probe.label}</div>
                      <div className={styles.probeUrl}>
                        <span
                          className={styles.loopbackTag}
                          title={
                            probe.id === "open_tls"
                              ? "按对外主机名校验证书；连接仍由中心在本机发起"
                              : "中心从本机回环探活（listener / 路由 / TLS 握手），不代表对外地址"
                          }
                        >
                          {probe.id === "open_tls" ? "对外地址" : "本机回环"}
                        </span>
                        {probe.url}
                      </div>
                    </td>
                    <td className={styles.meta}>{probe.covers ?? "—"}</td>
                    <td>
                      <Badge tone={probeTone(probe)}>{probeLabel(probe)}</Badge>
                    </td>
                    <td className={styles.meta}>
                      {probe.latency_ms === undefined
                        ? "—"
                        : `${probe.latency_ms} ms`}
                    </td>
                    <td className={styles.meta}>{probe.detail ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </SectionCard>
  );
}

function OperationCard({
  path,
  method,
  operation,
  document,
  baseUrl,
  auth,
  requiredRole,
}: {
  path: string;
  method: string;
  operation: OpenApiOperation;
  document: OpenApiDocument;
  baseUrl: string;
  auth?: OpenApiGroupAuth;
  requiredRole?: string;
}) {
  const parameters = parameterRows(operation, document);
  const media = operation.requestBody?.content?.["application/json"];
  const fields = media ? schemaFields(media.schema, document) : [];
  const example = requestBodyExample(operation, document);
  const secured = isSecured(operation, document);
  const curl = curlForOperation({ method, path, baseUrl, example, auth });

  return (
    <details className={styles.operation}>
      <summary className={styles.summary}>
        <span className={styles.method}>{method.toUpperCase()}</span>
        <code className={styles.path}>{path}</code>
        {operation.summary ? (
          <span className={styles.opSummary}>{operation.summary}</span>
        ) : null}
        {secured ? (
          <span className={styles.lock}>
            {auth?.scheme === "mtls"
              ? "需要 mTLS 客户端证书"
              : `需要令牌${requiredRole ? ` · 角色 ${requiredRole}` : ""}`}
          </span>
        ) : null}
      </summary>
      <div className={styles.operationBody}>
        <div>
          <div className={styles.label}>调用示例</div>
          <pre className={styles.code}>{curl}</pre>
        </div>

        {parameters.length > 0 ? (
          <div>
            <div className={styles.label}>参数</div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>参数</th>
                    <th>位置</th>
                    <th>类型</th>
                    <th>必填</th>
                    <th>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {parameters.map(({ parameter, type }) => (
                    <tr key={`${parameter.in}:${parameter.name}`}>
                      <td>
                        <code className={styles.mono}>{parameter.name}</code>
                      </td>
                      <td>{parameter.in}</td>
                      <td>{type}</td>
                      <td>{parameter.required ? "是" : "否"}</td>
                      <td className={styles.meta}>
                        {parameter.description ?? ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {fields.length > 0 ? (
          <div>
            <div className={styles.label}>请求体</div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>字段</th>
                    <th>类型</th>
                    <th>必填</th>
                    <th>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((field) => (
                    <tr key={field.name}>
                      <td>
                        <code className={styles.mono}>{field.name}</code>
                      </td>
                      <td>{field.type}</td>
                      <td>{field.required ? "是" : "否"}</td>
                      <td className={styles.meta}>{field.description ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className={styles.meta}>
          响应：{responseSummary(operation) || "—"}
        </div>
      </div>
    </details>
  );
}

function expectLabel(expect: number | number[] | undefined): string | number {
  if (expect === undefined) return "—";
  return Array.isArray(expect) ? expect.join(" / ") : expect;
}

/** 预期结果全是 4xx/5xx 的检查属于“错误测试”（故意触发错误，验证错误路径）。 */
function isErrorTest(item: OpenApiExeCheck): boolean {
  if (item.expect === undefined) return false;
  const expected = Array.isArray(item.expect) ? item.expect : [item.expect];
  return expected.length > 0 && expected.every((code) => code >= 400);
}

function SelfCheckTable({ results }: { results: OpenApiExeCheck[] }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>检查</th>
            <th>方法 / 路径</th>
            <th>期望</th>
            <th>实际</th>
            <th>耗时</th>
            <th>返回体</th>
          </tr>
        </thead>
        <tbody>
          {results.map((item) => (
            <tr key={item.id}>
              <td>
                <code className={styles.mono}>{item.id}</code>
                <div className={styles.meta}>{item.label}</div>
              </td>
              <td className={styles.meta}>
                {item.method ?? "—"} {item.path ?? ""}
              </td>
              <td>{expectLabel(item.expect)}</td>
              <td>
                <span
                  className={
                    item.ok === true
                      ? styles.resultOk
                      : item.ok === false
                        ? styles.resultBad
                        : styles.meta
                  }
                >
                  {item.http_status ?? "跳过"}
                </span>
              </td>
              <td>{item.latency_ms != null ? `${item.latency_ms} ms` : "—"}</td>
              <td className={styles.meta}>
                <div>{item.detail ?? "—"}</div>
                {(() => {
                  const error = bodyError(item.body);
                  if (!error?.code) return null;
                  const expected = item.ok === true;
                  return (
                    <div className={expected ? styles.meta : styles.resultBad}>
                      {expected ? "预期错误码" : "错误码"} {error.code}
                      {error.message ? `：${error.message}` : ""}
                    </div>
                  );
                })()}
                {item.body != null ? (
                  <details>
                    <summary>查看原始返回体</summary>
                    <pre className={styles.code}>
                      {JSON.stringify(item.body, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 从自检返回体里取错误码 / 消息：401 这类失败要直接可读，而不是藏在折叠里。 */
function bodyError(body: unknown): { code?: string; message?: string } | null {
  if (!body || typeof body !== "object") return null;
  const error = (body as { error?: unknown }).error;
  if (!error || typeof error !== "object") return null;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return {
    code: typeof code === "string" ? code : undefined,
    message: typeof message === "string" ? message : undefined,
  };
}

/**
 * 「执行自检」：把令牌交给**中心**，由中心在本机回环调用开放面，把七条结果摆回页面。
 *
 * 为什么不是浏览器直连：开放面绑内网 IP + 独立端口（3104），员工电脑连不到；
 * 中心只收令牌，调哪几条写死在中心里（所以它不是通用代理，也不存在"用你的 token 打任意路径"）。
 * 令牌只存在本组件外部传进来的 state 里：不写 storage、不进 URL、不打日志。
 */
function SelfCheck({
  token,
  enabled,
}: {
  token: string;
  enabled: boolean | null;
}) {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<OpenApiExeReport | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const ready = token.trim().length > 0;
  // 开放面没起（server.open_addr 为空）时，中心侧那条回环调用必然 503；
  // 按钮直接置灰并说明原因，别让人点了才看到一个像故障的状态码。
  // null = 状态还没读回来：同样不让人点，但不说「未启用」。
  const canRun = enabled === true && ready;
  const results = report?.results ?? [];
  const errorChecks = results.filter(isErrorTest);
  const normalChecks = results.filter((item) => !isErrorTest(item));
  const authenticated =
    results.filter((item) => item.expect !== 401 && item.ok !== null) ?? [];
  const unauthorized = authenticated.filter((item) => item.http_status === 401);
  const tokenRejected =
    authenticated.length > 0 && unauthorized.length === authenticated.length;

  async function run() {
    setRunning(true);
    setFailure(null);
    try {
      setReport(await runOpenApiExe(token.trim()));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <div className={styles.runRow}>
        <button
          type="button"
          className={styles.button}
          disabled={running || !canRun}
          title={
            enabled === false ? "开放面未启用（server.open_addr 为空）" : undefined
          }
          onClick={() => void run()}
        >
          {running ? "执行中…" : "执行自检"}
        </button>
        <span className={styles.configLine}>
          {enabled === null
            ? "正在读取开放面状态…"
            : !enabled
              ? "开放面未启用：中心没有回环 listener，自检不可用"
              : ready
                ? "由中心在本机回环调用开放面（浏览器不直连 3104）"
                : "先在上面填 token（需要 api 角色）"}
        </span>
      </div>

      {enabled === false ? (
        <p className={styles.note}>
          开放面未启用（<code className={styles.mono}>server.open_addr</code> 为空），
          自检不可用。先在现场 values 里配
          <code className={styles.mono}>CENTER_OPEN_ADDR</code>，或运行
          <code className={styles.mono}>scripts/enable-open-face.sh</code>
          完成 cred 接入与开面，再重启中心。
        </p>
      ) : null}

      {failure ? <p className={styles.note}>自检失败：{failure}</p> : null}

      {report && tokenRejected ? (
        <p className={styles.note}>
          令牌没有通过鉴权：带令牌的检查全部返回 401。请确认 token 完整、未过期 / 未撤销，
          并且带 <code className={styles.mono}>api</code> 角色（audience = wist-center）。
          下面「返回体」里有具体错误码。
        </p>
      ) : null}

      {report ? (
        <>
          {normalChecks.length > 0 ? (
            <SelfCheckTable results={normalChecks} />
          ) : null}
          {errorChecks.length > 0 ? (
            <div className={styles.errorTests}>
              <div className={styles.errorTestsHead}>
                <span className={styles.label}>错误测试区</span>
                <span className={styles.meta}>
                  以下检查故意触发错误响应（如不带令牌 / 不存在的 id），用来验证鉴权闸与错误路径；实际状态命中预期即通过，返回体里的错误码不是故障。
                </span>
              </div>
              <SelfCheckTable results={errorChecks} />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
