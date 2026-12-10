import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  fetchOpenApiStatus,
  type OpenApiDocument,
  type OpenApiInterface,
  type OpenApiOperation,
  type OpenApiParameter,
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
 * - curl 示例的基地址默认取 `open_public_url`，令牌在示例里统一写成 `${WCR_TOKEN}`（示例要能安全复制）；
 * - 页内「试一试」用下面那个 token 输入框直接发请求：令牌只活在**本页内存**
 *   （不写 localStorage、不进 URL、不打日志），刷新即清。为此开放面在 `/api/v1/open/**`
 *   上答 CORS（center 的 `open_api_cors`）。
 *
 * 注意路径不能叫 `/api-health`：dev / 生产都把 `/api` 前缀反代给中心，页面会被吞成 404。
 */
const BASE_URL_KEY = "warpInsightCenterOpenApiBase";
const REFRESH_MS = 30_000;

type Section = "probes" | "api";

function readBaseUrl(): string {
  try {
    return window.localStorage.getItem(BASE_URL_KEY) ?? "";
  } catch {
    return "";
  }
}

function probeTone(probe: OpenApiInterface): BadgeTone {
  if (probe.status === "ok") return "green";
  if (probe.status === "not_configured") return "gray";
  return "red";
}

function probeLabel(probe: OpenApiInterface): string {
  if (probe.status === "ok") return "可用";
  if (probe.status === "not_configured") return "未启用";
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
  const [baseUrl, setBaseUrl] = useState(readBaseUrl);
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
  const effectiveBase = baseUrl.trim() || data?.base_url || "";

  // 中心已经知道开放面的对外地址（`open_public_url`）就直接填上：示例里的地址得是**真地址**，
  // 不能只当占位符 —— 现场剪贴一行就要能跑。本地存过的一律以本地为准。
  useEffect(() => {
    if (!data?.base_url) return;
    setBaseUrl((current) => (current.trim() ? current : (data.base_url ?? "")));
  }, [data?.base_url]);

  function updateBaseUrl(value: string) {
    setBaseUrl(value);
    try {
      window.localStorage.setItem(BASE_URL_KEY, value);
    } catch {
      // 存不下就只在本页生效。
    }
  }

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
              <label className={styles.baseField}>
                <span className={styles.label}>调用基地址（curl 示例用）</span>
                <input
                  className={styles.input}
                  value={baseUrl}
                  placeholder={data?.base_url ?? "https://<开放面地址>"}
                  onChange={(event) => updateBaseUrl(event.target.value)}
                />
              </label>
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
              刷新即清 —— 「试一试」拿它直接请求开放面。
            </p>

            {data && !data.base_url ? (
              <p className={styles.note}>
                开放面还没有对外地址 —— 配{" "}
                <code className={styles.mono}>CENTER_OPEN_DOMAIN</code>（只给域名，按端口派生）或{" "}
                <code className={styles.mono}>CENTER_OPEN_PUBLIC_URL</code>{" "}
                （显式覆盖，走 NAT / 负载均衡时用）后重启中心，它就会自动填到这里，示例即可直接复制。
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
                    baseUrl={effectiveBase}
                    token={token}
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
              ，在自己的终端里先灌进去再跑；页内「试一试」用的是上面那个 token 输入框：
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
      subtitle="探活由中心自己回环发起（外部系统可能连不到开放面，中心一定连得到本机 listener）。"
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
                      {/* 探活是**本机回环**打出去的：这个地址既不是对外地址，也不代表第三方能用。
                          不标注的话，`127.0.0.1` 很容易被读成我们给的接入地址。 */}
                      <div className={styles.probeUrl}>
                        <span
                          className={styles.loopbackTag}
                          title="中心从本机回环探活（listener / 路由 / TLS 握手），不代表对外地址"
                        >
                          本机回环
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
  token,
  requiredRole,
}: {
  path: string;
  method: string;
  operation: OpenApiOperation;
  document: OpenApiDocument;
  baseUrl: string;
  token: string;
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

        <TryItSection
          path={path}
          method={method}
          parameters={parameters}
          example={example}
          secured={secured}
          baseUrl={baseUrl}
          token={token}
        />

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

/** 把返回体撑开好看一点；不是 JSON（纯文本 / 空）就原样给。 */
function prettyBody(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "（空响应体）";
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return trimmed;
  }
}

/**
 * 页内「试一试」：拿上面填的 token 直接请求开放面，把真实状态码与返回体摆在页面上。
 *
 * 两个硬约束（都是故意的）：
 * - **令牌只在浏览器内存**：不写 localStorage / sessionStorage、不进 URL、不打日志；
 * - **POST 必须勾确认**：那一下会真的往网关下发一条调查命令，不能在页面上被误点。
 */
function TryItSection({
  path,
  method,
  parameters,
  example,
  secured,
  baseUrl,
  token,
}: {
  path: string;
  method: string;
  parameters: { parameter: OpenApiParameter }[];
  example?: string | null;
  secured: boolean;
  baseUrl: string;
  token: string;
}) {
  const editable = parameters.filter(
    ({ parameter }) => parameter.in === "path" || parameter.in === "query",
  );
  const isPost = method.toLowerCase() === "post";
  const [values, setValues] = useState<Record<string, string>>({});
  const [body, setBody] = useState(example ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    status: number;
    ms: number;
    text: string;
  } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const missingRequired = editable.some(({ parameter }) => {
    if (!parameter.required) return false;
    return !(values[`${parameter.in}:${parameter.name}`] ?? "").trim();
  });
  const missingBase = !baseUrl.trim();
  const needToken = secured && !token.trim();
  const needConfirm = isPost && !confirmed;
  const hint = missingBase
    ? "先填调用基地址（浏览器要能直连它）"
    : needToken
      ? "先在上面填 token（需要 api 角色）"
      : missingRequired
        ? "先填完必填参数"
        : needConfirm
          ? "勾选确认后才能下发"
          : `${method.toUpperCase()} ${baseUrl}${path}`;

  async function run() {
    setRunning(true);
    setFailure(null);
    setResult(null);
    try {
      let target = path;
      const query = new URLSearchParams();
      for (const { parameter } of editable) {
        const value = (values[`${parameter.in}:${parameter.name}`] ?? "").trim();
        if (!value) continue;
        if (parameter.in === "path") {
          target = target.replace(
            `{${parameter.name}}`,
            encodeURIComponent(value),
          );
        } else {
          query.set(parameter.name, value);
        }
      }
      const queryString = query.toString();
      const url = `${baseUrl.trim().replace(/\/+$/, "")}${target}${
        queryString ? `?${queryString}` : ""
      }`;

      const headers: Record<string, string> = {};
      if (secured) headers.authorization = `Bearer ${token.trim()}`;
      // 先建好 headers 再建 init：靠“先建 init 再改 headers 对象”也能跑，
      // 但哪天有人改成 `{ ...headers }` 就会静默丢头。
      let payload: string | undefined;
      if (isPost) {
        headers["content-type"] = "application/json";
        headers["idempotency-key"] = crypto.randomUUID();
        payload = body;
      }
      const init: RequestInit = {
        method: method.toUpperCase(),
        headers,
        body: payload,
      };

      const started = performance.now();
      const response = await fetch(url, init);
      const raw = await response.text();
      setResult({
        status: response.status,
        ms: Math.round(performance.now() - started),
        text: prettyBody(raw),
      });
    } catch (err) {
      setFailure(
        `${
          err instanceof Error ? err.message : String(err)
        }（浏览器直连不到开放面？把上面基地址填成浏览器可达的地址）`,
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <div className={styles.label}>试一试</div>
      {editable.length > 0 ? (
        <div className={styles.paramGrid}>
          {editable.map(({ parameter }) => (
            <label
              key={`${parameter.in}:${parameter.name}`}
              className={styles.baseField}
            >
              <span className={styles.label}>
                {parameter.name}（{parameter.in}）
                {parameter.required ? " · 必填" : ""}
              </span>
              <input
                className={styles.input}
                value={values[`${parameter.in}:${parameter.name}`] ?? ""}
                placeholder={parameter.description ?? ""}
                spellCheck={false}
                onChange={(event) =>
                  setValues((previous) => ({
                    ...previous,
                    [`${parameter.in}:${parameter.name}`]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
        </div>
      ) : null}

      {isPost ? (
        <>
          <textarea
            className={styles.textarea}
            rows={7}
            value={body}
            spellCheck={false}
            onChange={(event) => setBody(event.target.value)}
          />
          <label className={styles.confirm}>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            我知道这会向网关真的下发一条调查命令
          </label>
        </>
      ) : null}

      <div className={styles.runRow}>
        <button
          type="button"
          className={styles.button}
          disabled={running || missingBase || needToken || missingRequired || needConfirm}
          onClick={() => void run()}
        >
          {running ? "执行中…" : "执行"}
        </button>
        <span className={styles.configLine}>{hint}</span>
      </div>

      {failure ? <p className={styles.note}>执行失败：{failure}</p> : null}

      {result ? (
        <>
          <div className={styles.runRow}>
            <span
              className={result.status < 400 ? styles.resultOk : styles.resultBad}
            >
              {result.status}
            </span>
            <span className={styles.configLine}>{result.ms} ms</span>
          </div>
          <pre className={styles.code}>{result.text}</pre>
        </>
      ) : null}
    </div>
  );
}
