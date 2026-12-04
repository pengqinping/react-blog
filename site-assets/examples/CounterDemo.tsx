import { useRef, useState } from 'react';

type Snapshot = {
  id: number;
  action: string;
  before: number;
  after: number;
};

export function CounterDemo() {
  const [count, setCount] = useState(0);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const nextId = useRef(0);

  function changeBy(amount: number, action: string) {
    // before 来自本次渲染的快照；函数式更新拿到的是队列中的最新值。
    setCount((current) => current + amount);
    setSnapshots((current) => [
      { id: ++nextId.current, action, before: count, after: count + amount },
      ...current,
    ].slice(0, 8));
  }

  function addThreeTimes() {
    // 三次函数式更新都会生效，但当前函数里的 count 始终不变。
    setCount((current) => current + 1);
    setCount((current) => current + 1);
    setCount((current) => current + 1);
    setSnapshots((current) => [
      { id: ++nextId.current, action: '连续提交 3 次 +1', before: count, after: count + 3 },
      ...current,
    ].slice(0, 8));
  }

  function reset() {
    setCount(0);
    setSnapshots((current) => [
      { id: ++nextId.current, action: '重置', before: count, after: 0 },
      ...current,
    ].slice(0, 8));
  }

  return (
    <div className="counter-demo" style={{ display: 'grid', gap: 16 }}>
      <section className="panel" aria-label="计数器">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <output aria-live="polite" aria-label="当前计数" style={{ fontSize: 44, fontWeight: 750, minWidth: 72 }}>
            {count}
          </output>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="button" type="button" onClick={() => changeBy(-1, '-1')}>−1</button>
            <button className="button" type="button" onClick={() => changeBy(1, '+1')}>+1</button>
            <button className="button" type="button" onClick={addThreeTimes}>连续 +3</button>
            <button className="button button-secondary" type="button" onClick={reset}>重置</button>
          </div>
        </div>
        <p style={{ marginBottom: 0, lineHeight: 1.7 }}>
          当前渲染快照：<code>count = {count}</code>。事件结束后 React 才会用新快照重新渲染。
        </p>
      </section>

      <section className="panel" aria-labelledby="counter-log-title">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h3 id="counter-log-title" style={{ margin: 0, fontSize: 17 }}>快照日志</h3>
          <button className="button button-secondary" type="button" onClick={() => setSnapshots([])} disabled={snapshots.length === 0}>
            清空日志
          </button>
        </div>
        <div aria-live="polite" aria-relevant="additions" style={{ marginTop: 12 }}>
          {snapshots.length === 0 ? (
            <p style={{ margin: 0, color: '#475569' }}>还没有操作。点击计数按钮，观察事件读取的旧快照。</p>
          ) : (
            <ol style={{ display: 'grid', gap: 8, margin: 0, paddingLeft: 24 }}>
              {snapshots.map((snapshot) => (
                <li key={snapshot.id}>
                  <strong>{snapshot.action}</strong>
                  <span style={{ marginLeft: 8, color: '#475569' }}>
                    事件读到 {snapshot.before} → 更新后 {snapshot.after}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
