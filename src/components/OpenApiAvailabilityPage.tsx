import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  fetchOpenApiStatus,
  runOpenApiExe,
  type OpenApiDocument,
  type OpenApiExeReport,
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
import styles from "./OpenApiAvailabilityPage.module.css";

/**
 * 开放面（第三方调查 API）的「接口可用性」页。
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

export function OpenApiAvailabilityPage() {
  const [data, setData] = useState<OpenApiStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<Section>("probes");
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

  const load = useCallback(async () => {
    try {
      const next = await fetchOpenApiStatus();
      if (!mounted.current) return;
      setData(next);
      setError(null);
      setCheckedAt(Date.now());
      const probes = next.interfaces;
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

  const document: OpenApiDocument | null = data?.openapi ?? null;
  const operations = useMemo(() => operationsOf(document), [document]);
  // 基地址只认中心自报的 `open_public_url`：不对就先去改中心配置，页面不制造第二份地址。
  const baseUrl = data?.base_url ?? "";

  const okProbes =
    data?.interfaces.filter((probe) => probe.status === "ok").length ?? 0;
  const probeCount = data?.interfaces.length ?? 0;
  const availability =
    samples.total === 0 ? null : Math.round((samples.ok / samples.total) * 100);
  // 未配置开放面时，「0/0 项正常」会被读成故障；这时如实说「未配置」。
  const probeHint = data
    ? probeCount === 0
      ? "未配置"
      : `${okProbes}/${probeCount}`
    : loading
      ? "读取中…"
      : "暂无结果";

  return (
    <PageShell
      title="接口可用性"
      summary="第三方调查 API 的现场自查：开放面 listener 与调查路由是否真的可用，以及当前版本的接口清单与 curl 示例。"
    >
      {/* ErrorBanner 自带与页头一致的宽度口径，所以放在内容块外面，避免被二次收窄。 */}
      {error ? (
        <ErrorBanner>
          读取开放面状态失败：{error}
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
        <div className={styles.tabBar}>
          <div
            className={styles.tabs}
            role="tablist"
            aria-label="接口可用性视图"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === "probes"}
              className={`${styles.tab} ${section === "probes" ? styles.tabActive : ""}`}
              onClick={() => setSection("probes")}
            >
              接口状态
              <span className={styles.tabHint}>{probeHint}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === "api"}
              className={`${styles.tab} ${section === "api" ? styles.tabActive : ""}`}
              onClick={() => setSection("api")}
            >
              接口定义
              <span className={styles.tabHint}>
                {operations.length > 0 ? `${operations.length} 个` : "—"}
              </span>
            </button>
          </div>
          <div className={styles.tabMeta}>
            <span>每 {REFRESH_MS / 1000} 秒自动复查</span>
            <button
              type="button"
              className={styles.button}
              title="重新读取开放面探活与接口清单"
              onClick={() => void load()}
            >
              刷新
            </button>
          </div>
        </div>

        {loading && !data ? (
          <SectionCard title="接口状态">
            <LoadingDots />
          </SectionCard>
        ) : null}

        {section === "probes" && data ? (
          <ProbeSection
            data={data}
            availability={availability}
            checkedAt={checkedAt}
            samples={samples}
          />
        ) : null}

        {section === "api" ? (
          <SectionCard
            title="接口清单"
            subtitle={
              document
                ? `接口清单由中心自己输出（OpenAPI ${document.openapi}，v${document.info.version}）。`
                : "接口清单来自后端 GET /api/v1/admin/open-api；拿不到时先看「接口状态」。"
            }
          >
            <div className={styles.baseRow}>
              <div className={styles.baseField}>
                <span className={styles.label}>调用基地址（curl 示例用）</span>
                <input
                  className={`${styles.input} ${styles.inputReadonly}`}
                  value={baseUrl}
                  readOnly
                  aria-readonly="true"
                  placeholder="未配置 server.open_public_url"
                  title="来自中心配置的 open_public_url；页面不可修改"
                />
              </div>
              <div className={styles.baseField}>
                <span className={styles.label}>
                  API token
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
              <div className={styles.metaRow}>
                <Badge tone={operations.length > 0 ? "blue" : "gray"}>
                  {operations.length > 0
                    ? `${operations.length} 个接口`
                    : "无清单"}
                </Badge>
                {data ? (
                  <span className={styles.configLine}>
                    令牌角色{" "}
                    <code className={styles.mono}>{data.required_role}</code>
                    <span className={styles.dot}>·</span>
                    凭据服务 {data.credentials_enabled ? "已启用" : "未启用"}
                  </span>
                ) : null}
              </div>
            </div>

            <p className={styles.note}>
              调用鉴权：<code className={styles.mono}>/api/v1/open/**</code> 全部需要{" "}
              <code className={styles.mono}>authorization: Bearer wcr_…</code>
              （由 <code className={styles.mono}>wist-cred</code> 签发），角色{" "}
              <code className={styles.mono}>{data?.required_role ?? "api"}</code>；
              带该角色即可调全部被调查机器（本期不做按凭据的机器范围限制，
              <code className={styles.mono}>resources</code> 写了也不生效）。
              上面那个 token 只活在<b>本页内存</b>（不写 localStorage、不进 URL、不打日志），
              刷新即清 —— 「执行自检」把它交给中心，由中心在本机回环调用开放面。
            </p>

            <SelfCheck
              token={token}
              enabled={data ? data.enabled : null}
            />

            {data && !data.base_url ? (
              <p className={styles.note}>
                开放面还没有对外地址 —— 配{" "}
                <code className={styles.mono}>CENTER_OPEN_DOMAIN</code>（只给域名，按端口派生）或{" "}
                <code className={styles.mono}>CENTER_OPEN_PUBLIC_URL</code>{" "}
                （显式覆盖，走 NAT / 负载均衡时用）后重启中心，curl 示例里就会带上真实地址。
              </p>
            ) : null}

            {operations.length > 0 && document ? (
              <div className={styles.apiList}>
                {operations.map(({ path, method, operation }) => (
                  <OperationCard
                    key={`${method}:${path}`}
                    path={path}
                    method={method}
                    operation={operation}
                    document={document}
                    baseUrl={baseUrl}
                    requiredRole={data?.required_role}
                  />
                ))}
              </div>
            ) : (
              <p className={styles.empty}>
                这个中心版本还没有输出开放面接口清单。
              </p>
            )}

            <p className={styles.note}>
              令牌由 <code className={styles.mono}>wist-cred</code> 为第三方签发
              （<code className={styles.mono}>audience = wist-center</code>、
              <code className={styles.mono}>roles = api</code>{" "}
              即可调全部被调查机器）。下面的<b>调用示例</b>统一写成{" "}
              <code className={styles.mono}>
                {'"authorization: Bearer ${WCR_TOKEN}"'}
              </code>
              ，在自己的终端里先灌进去再跑；页内「执行自检」用的是上面那个 token 输入框：
            </p>

            <pre className={styles.code}>
              {
                "read -rs WCR_TOKEN && export WCR_TOKEN   # 不回显，也不进 shell history"
              }
            </pre>

            <p className={styles.note}>
              不要直接把令牌拼进命令行：那会留在{" "}
              <code className={styles.mono}>~/.zsh_history</code> 里，
              运行期间也会出现在 <code className={styles.mono}>ps</code>{" "}
              输出中。也不要把令牌写进工单或截图。
            </p>

            <p className={styles.note}>
              报告正文不在中心：调查成功后按返回的{" "}
              <code className={styles.mono}>evidence.cmd_id</code> 去{" "}
              <code className={styles.mono}>wist-field</code> 取。
            </p>
          </SectionCard>
        ) : null}
      </div>
    </PageShell>
  );
}

function ProbeSection({
  data,
  availability,
  checkedAt,
  samples,
}: {
  data: OpenApiStatus;
  availability: number | null;
  checkedAt: number | null;
  samples: { total: number; ok: number };
}) {
  const probeCount = data.interfaces.length;
  const okCount = data.interfaces.filter(
    (probe) => probe.status === "ok",
  ).length;
  const probeToneValue =
    okCount === probeCount ? "green" : okCount === 0 ? "red" : "amber";

  return (
    <SectionCard
      title="接口状态"
      subtitle="前两条由中心回环探活；TLS 那条按对外主机名校验证书（连接仍由中心在本机发起，不依赖浏览器直连）。"
    >
      {probeCount === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>开放面未配置</p>
          <p className={styles.emptyBody}>
            中心的 <code className={styles.mono}>server.open_addr</code>{" "}
            为空，这一版没有可探活的目标。
          </p>
          <ol className={styles.steps}>
            <li>
              配置 <code className={styles.mono}>server.open_addr</code>
              （开放面监听地址）； 给第三方看的对外地址是{" "}
              <code className={styles.mono}>server.open_public_url</code>。
            </li>
            <li>
              重启中心。此后本页会出现 listener
              与调查路由两项探活，并按上面节奏自动复查。
            </li>
          </ol>
        </div>
      ) : (
        <>
          <div className={styles.statusBar}>
            <Badge tone={data.enabled ? "green" : "gray"}>
              {data.enabled ? "开放面已启用" : "开放面未启用"}
            </Badge>
            {data.listen_addr ? (
              <span className={styles.chip}>
                监听 <code className={styles.mono}>{data.listen_addr}</code>
              </span>
            ) : null}
            {data.base_url ? (
              <span className={styles.chip}>
                对外地址 <code className={styles.mono}>{data.base_url}</code>
              </span>
            ) : null}
          </div>

          <div className={styles.metrics}>
            <MetricCard
              label="探活项"
              value={`${okCount}/${probeCount}`}
              hint="listener 与调查路由，中心回环自查"
              tone={probeToneValue}
            />
            <MetricCard
              label="本次会话可用率"
              value={availability === null ? "—" : `${availability}%`}
              hint={`打开页面以来共 ${samples.total} 次探活`}
              tone={availabilityTone(availability)}
            />
            <MetricCard
              label="最近检查"
              value={checkedAtLabel(checkedAt)}
              hint="页面打开期间每 30 秒复查一次"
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
                {data.interfaces.map((probe) => (
                  <tr key={probe.id}>
                    <td>
                      <div className={styles.probeLabel}>{probe.label}</div>
                      {/* 前两条是**本机回环**打出去的：地址既不是对外地址，也不代表第三方能用。
                          TLS 那条按对外主机名校验证书（连接仍由中心发起），标成「对外地址」。 */}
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
  requiredRole,
}: {
  path: string;
  method: string;
  operation: OpenApiOperation;
  document: OpenApiDocument;
  baseUrl: string;
  requiredRole?: string;
}) {
  const parameters = parameterRows(operation, document);
  const media = operation.requestBody?.content?.["application/json"];
  const fields = media ? schemaFields(media.schema, document) : [];
  const example = requestBodyExample(operation, document);
  const secured = isSecured(operation, document);
  const curl = curlForOperation({ method, path, baseUrl, example });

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
            需要令牌{requiredRole ? ` · 角色 ${requiredRole}` : ""}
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
 * 「执行自检」：把令牌交给**中心**，由中心在本机回环调用开放面，把六条结果摆回页面。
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
  const authenticated =
    report?.results.filter((item) => item.expect !== 401 && item.ok !== null) ?? [];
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
              {report.results.map((item) => (
                <tr key={item.id}>
                  <td>
                    <code className={styles.mono}>{item.id}</code>
                    <div className={styles.meta}>{item.label}</div>
                  </td>
                  <td className={styles.meta}>
                    {item.method ?? "—"} {item.path ?? ""}
                  </td>
                  <td>{item.expect ?? "—"}</td>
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
                      return (
                        <div className={styles.resultBad}>
                          错误码 {error.code}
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
      ) : null}
    </div>
  );
}
