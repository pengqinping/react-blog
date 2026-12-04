import { useEffect, useEffectEvent, useRef, useState } from 'react';

type Theme = 'light' | 'dark';
type ConnectionResult = { attempts: number; theme: Theme };
type LogEntry = { id: number; source: string; message: string };

const themeText: Record<Theme, string> = { light: '浅色', dark: '深色' };

export function HookLabDemo() {
  const [theme, setTheme] = useState<Theme>('light');
  const [ordinaryResult, setOrdinaryResult] = useState<ConnectionResult | null>(null);
  const [eventResult, setEventResult] = useState<ConnectionResult | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const ordinaryAttempts = useRef(0);
  const eventAttempts = useRef(0);
  const nextLogId = useRef(0);

  // 普通 Effect 把 theme 当作真正的响应式依赖：主题变化就会重连。
  useEffect(() => {
    const attempt = ++ordinaryAttempts.current;
    const timer = window.setTimeout(() => {
      setOrdinaryResult({ attempts: attempt, theme });
      setLogs((current) => [
        { id: ++nextLogId.current, source: '普通 Effect', message: `第 ${attempt} 次连接完成，读取到${themeText[theme]}主题。` },
        ...current,
      ].slice(0, 6));
    }, 450);

    return () => window.clearTimeout(timer);
  }, [theme]);

  // Effect Event 不订阅主题；定时器触发时总是读取调用它的最新渲染。
  const reportEventConnection = useEffectEvent(() => {
    const attempt = eventAttempts.current;
    setEventResult({ attempts: attempt, theme });
    setLogs((current) => [
      { id: ++nextLogId.current, source: 'Effect Event', message: `连接完成，读取到最新${themeText[theme]}主题；没有重连。` },
      ...current,
    ].slice(0, 6));
  });

  useEffect(() => {
    eventAttempts.current += 1;
    const timer = window.setTimeout(() => reportEventConnection(), 450);
    return () => window.clearTimeout(timer);
  }, []);

  const ordinaryWaiting = ordinaryResult === null || ordinaryResult.theme !== theme;

  return (
    <div className="hook-lab-demo" style={{ display: 'grid', gap: 16 }}>
      <section className="panel" aria-label="主题与连接控制">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <strong>当前主题：{themeText[theme]}</strong>
            <p style={{ margin: '6px 0 0', color: '#475569', fontSize: 14 }}>连接由本地定时器模拟，切换主题不会访问网络。</p>
          </div>
          <button
            className="button"
            type="button"
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
          >
            切换到{theme === 'light' ? '深色' : '浅色'}主题
          </button>
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <section className="panel" aria-labelledby="ordinary-effect-title">
          <h3 id="ordinary-effect-title" style={{ marginTop: 0, fontSize: 17 }}>普通 Effect</h3>
          <p style={{ margin: 0, lineHeight: 1.7 }}>
            依赖：<code>[theme]</code><br />
            连接尝试：<strong>{ordinaryAttempts.current}</strong> 次<br />
            状态：<span>{ordinaryWaiting ? '主题已变化，正在重连…' : `已连接${themeText[ordinaryResult.theme]}主题`}</span>
          </p>
          <p style={{ marginBottom: 0, color: '#475569', fontSize: 14 }}>每次主题变化都会取消旧定时器并建立新连接。</p>
        </section>

        <section className="panel" aria-labelledby="event-effect-title">
          <h3 id="event-effect-title" style={{ marginTop: 0, fontSize: 17 }}>useEffectEvent</h3>
          <p style={{ margin: 0, lineHeight: 1.7 }}>
            连接尝试：<strong>{eventAttempts.current}</strong> 次<br />
            状态：<span>{eventResult ? `已连接${themeText[eventResult.theme]}主题` : '首次连接中…'}</span><br />
            最近结果读取：<strong>{eventResult ? themeText[eventResult.theme] : '等待完成'}</strong>
          </p>
          <p style={{ marginBottom: 0, color: '#475569', fontSize: 14 }}>主题变化不触发连接；完成回调仍能读到最新主题。</p>
        </section>
      </div>

      <section className="panel" aria-labelledby="hook-log-title">
        <h3 id="hook-log-title" style={{ marginTop: 0, fontSize: 17 }}>连接日志</h3>
        <div role="log" aria-live="polite" aria-relevant="additions">
          {logs.length === 0 ? (
            <p style={{ marginBottom: 0 }}>等待首次连接完成…</p>
          ) : (
            <ul style={{ display: 'grid', gap: 8, margin: 0, paddingLeft: 20 }}>
              {logs.map((entry) => (
                <li key={entry.id}><strong>{entry.source}：</strong>{entry.message}</li>
              ))}
            </ul>
          )}
        </div>
        <p style={{ marginBottom: 0, color: '#64748b', fontSize: 13 }}>
          Effect Event 只应在 Effect 或事件回调中调用，不能用来隐藏真正的响应式依赖。开发 StrictMode 会额外检查首次 Effect 挂载。
        </p>
      </section>
    </div>
  );
}
