import { useEffect, useState } from 'react';

type User = { id: string; name: string; role: string };
type RequestState =
  | { status: 'loading'; userId: string }
  | { status: 'success'; user: User }
  | { status: 'error'; message: string };

const USERS: User[] = [
  { id: 'u1', name: '林小满', role: '前端工程师' },
  { id: 'u2', name: '周予安', role: '设计工程师' },
  { id: 'u3', name: '陈星野', role: '全栈工程师' },
  { id: 'u4', name: '许知遥', role: '技术负责人' },
];

function loadLocalUser(userId: string, signal: AbortSignal, shouldFail: boolean): Promise<User> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('请求已取消', 'AbortError'));
      return;
    }

    function handleAbort() {
      window.clearTimeout(timer);
      reject(new DOMException('请求已取消', 'AbortError'));
    }
    signal.addEventListener('abort', handleAbort, { once: true });

    const index = USERS.findIndex((user) => user.id === userId);
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', handleAbort);
      const user = USERS[index];
      if (shouldFail || !user) {
        reject(new Error(shouldFail ? '本地服务暂时不可用，请稍后重试。' : '没有找到该用户。'));
        return;
      }
      resolve(user);
    }, 700 + Math.max(index, 0) * 180);
  });
}

function UserRequest({ userId, shouldFail }: { userId: string; shouldFail: boolean }) {
  const [state, setState] = useState<RequestState>({ status: 'loading', userId });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    loadLocalUser(userId, controller.signal, shouldFail)
      .then((user) => {
        // active 是额外的 stale 检查，避免已卸载请求回写状态。
        if (active) setState({ status: 'success', user });
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : '发生未知错误。',
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, shouldFail]);

  return (
    <section className="panel" aria-labelledby="async-result-title" aria-busy={state.status === 'loading'}>
      <h3 id="async-result-title" style={{ marginTop: 0, fontSize: 17 }}>请求结果</h3>
      <div role="status" aria-live="polite" style={{ minHeight: 76 }}>
        {state.status === 'loading' && <p>正在加载 {userId.toUpperCase()} 的数据…</p>}
        {state.status === 'success' && (
          <div>
            <strong style={{ fontSize: 20 }}>{state.user.name}</strong>
            <p style={{ margin: '6px 0 0', color: '#475569' }}>{state.user.role} · 请求已完成</p>
          </div>
        )}
        {state.status === 'error' && (
          <div role="alert" style={{ color: '#b91c1c' }}>
            <strong>加载失败</strong>
            <p style={{ margin: '6px 0 0' }}>{state.message}</p>
          </div>
        )}
      </div>
    </section>
  );
}

export function AsyncUsersDemo() {
  const [selectedId, setSelectedId] = useState(USERS[0].id);
  const [shouldFail, setShouldFail] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const selectedUser = USERS.find((user) => user.id === selectedId) ?? USERS[0];

  return (
    <div className="async-users-demo" style={{ display: 'grid', gap: 16 }}>
      <section className="panel" aria-labelledby="async-users-title">
        <h3 id="async-users-title" style={{ marginTop: 0, fontSize: 17 }}>选择用户，快速切换制造竞态</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {USERS.map((user) => (
            <button
              className="button button-secondary"
              type="button"
              key={user.id}
              aria-pressed={selectedId === user.id}
              onClick={() => setSelectedId(user.id)}
            >
              {user.name}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginTop: 16 }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={shouldFail} onChange={(event) => setShouldFail(event.target.checked)} />
            模拟服务错误
          </label>
          <button className="button" type="button" onClick={() => setRetryToken((current) => current + 1)}>
            {shouldFail ? '重试请求' : '重新加载'}
          </button>
          <span style={{ color: '#475569', fontSize: 14 }}>当前目标：{selectedUser.name}</span>
        </div>
      </section>

      {/* key 切换会卸载旧请求组件；cleanup 中的 AbortController 取消旧 Promise。 */}
      <UserRequest key={`${selectedId}-${shouldFail}-${retryToken}`} userId={selectedId} shouldFail={shouldFail} />

      <section className="panel" aria-label="竞态处理说明">
        <p style={{ margin: 0, lineHeight: 1.75 }}>
          每个请求都有独立生命周期。快速切换时，旧定时器会被清除、AbortSignal 会触发取消，
          回调还会检查 <code>active</code>，因此先发出的慢请求不会覆盖后发出的新结果。
          关闭“模拟服务错误”或点击重试即可从错误中恢复。
        </p>
      </section>
    </div>
  );
}
