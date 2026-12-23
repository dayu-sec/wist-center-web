import { useEffect, useState, type FormEvent } from "react";
import { clearAdminApiToken, setAdminApiToken } from "../api";
import styles from "./LoginPage.module.css";

/**
 * 独立登录页：未持有有效 Admin Token 时只渲染这一页，不渲染侧边栏与首页壳。
 * 「退出」清掉令牌后也会回到这里；令牌被中心拒绝（401）时清理旧令牌并提示重新输入。
 */
export function LoginPage({ invalid }: { invalid?: boolean }) {
  const [token, setToken] = useState("");
  const [notice, setNotice] = useState(Boolean(invalid));

  useEffect(() => {
    if (!invalid) return;
    clearAdminApiToken();
    setNotice(true);
  }, [invalid]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = token.trim();
    if (!next) return;
    setNotice(false);
    setAdminApiToken(next);
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <svg viewBox="0 0 20 20" width="20" height="20">
              <g
                fill="none"
                stroke="#fff"
                strokeWidth="1.3"
                strokeLinejoin="round"
              >
                <path d="M10 2.39 13.77 4.565v4.35L10 11.09 6.23 8.915v-4.35Z" />
                <path d="M6.23 8.915 10 11.09v4.35L6.23 17.615 2.46 15.44v-4.35Z" />
                <path d="M13.77 8.915 17.54 11.09v4.35L13.77 17.615 10 15.44v-4.35Z" />
              </g>
            </svg>
          </span>
          <div>
            <div className={styles.brandTitle}>WistCenter</div>
            <div className={styles.brandSub}>全局控制中心</div>
          </div>
        </div>

        <h1 className={styles.title}>Admin Token</h1>
        <p className={styles.subtitle}>
          请输入中心管理令牌以进入控制台；令牌仅存于本浏览器会话标签页。
        </p>

        {notice ? (
          <p className={styles.warn}>
            管理令牌无效或已过期，请重新输入正确的令牌。
          </p>
        ) : null}

        <form className={styles.form} onSubmit={handleSubmit}>
          <label className={styles.label} htmlFor="center-login-token">
            管理令牌
          </label>
          <input
            id="center-login-token"
            className={styles.input}
            type="password"
            autoComplete="off"
            autoFocus
            placeholder="粘贴管理令牌"
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
          <button
            className={styles.submit}
            type="submit"
            disabled={!token.trim()}
          >
            登录
          </button>
        </form>
      </div>
    </div>
  );
}
