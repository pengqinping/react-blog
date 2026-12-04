import { useRef, useState } from 'react';

type Update = { id: number; label: 'A' | 'B' | 'C'; amount: number };
const CAPACITY = 6;

export function StateQueueDemo() {
  const [baseState, setBaseState] = useState(0);
  const [queue, setQueue] = useState<Update[]>([]);
  const [processed, setProcessed] = useState<Update[]>([]);
  const nextId = useRef(1);

  const enqueue = (label: Update['label']) => {
    if (queue.length >= CAPACITY) return;
    const update = { id: nextId.current++, label, amount: 1 };
    setQueue((current) => [...current, update]);
  };

  const replayOne = () => {
    if (queue.length === 0) return;
    const [next, ...rest] = queue;
    setBaseState((current) => current + next.amount);
    setProcessed((current) => [...current, next]);
    setQueue(rest);
  };

  const replayAll = () => {
    if (queue.length === 0) return;
    setBaseState((current) => current + queue.reduce((sum, update) => sum + update.amount, 0));
    setProcessed((current) => [...current, ...queue]);
    setQueue([]);
  };

  const reset = () => {
    nextId.current = 1;
    setBaseState(0);
    setQueue([]);
    setProcessed([]);
  };

  const head = processed.length % CAPACITY;
  const tail = (processed.length + queue.length) % CAPACITY;

  return (
    <div className="source-demo" style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <strong>简化模型</strong>
        <span>每个更新使状态 +1。按入队顺序重放，不按 A/B/C 排序。</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(['A', 'B', 'C'] as const).map((label) => (
          <button key={label} type="button" disabled={queue.length >= CAPACITY} onClick={() => enqueue(label)}>
            提交 {label}
          </button>
        ))}
        <button type="button" disabled={queue.length === 0} onClick={replayOne}>逐步重放</button>
        <button type="button" disabled={queue.length === 0} onClick={replayAll}>全部重放</button>
        <button type="button" onClick={reset}>重置</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <section className="panel" style={{ padding: 14 }} aria-labelledby="queue-base-state">
          <h3 id="queue-base-state" style={{ marginTop: 0, fontSize: 15 }}>baseState</h3>
          <output aria-label="baseState" aria-live="polite" style={{ display: 'block', fontSize: 32, fontWeight: 700 }}>{baseState}</output>
          <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>已经处理完的更新共同形成下一次渲染的起点。</p>
        </section>
        <section className="panel" style={{ padding: 14 }} aria-labelledby="queue-base-queue">
          <h3 id="queue-base-queue" style={{ marginTop: 0, fontSize: 15 }}>baseQueue</h3>
          <output aria-label="baseQueue" aria-live="polite" style={{ display: 'block', fontSize: 32, fontWeight: 700 }}>{queue.length}</output>
          <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>待处理环形队列；head 向前移动，空出的槽位可再次写入。</p>
        </section>
        <section className="panel" style={{ padding: 14 }} aria-labelledby="queue-processed">
          <h3 id="queue-processed" style={{ marginTop: 0, fontSize: 15 }}>processed</h3>
          <output aria-label="processed" aria-live="polite" style={{ display: 'block', fontSize: 32, fontWeight: 700 }}>{processed.length}</output>
          <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>本实验额外展示的重放记录，不是 Fiber 上的同名字段。</p>
        </section>
      </div>

      <section className="panel" style={{ padding: 16 }} aria-labelledby="queue-ring-title">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
          <h3 id="queue-ring-title" style={{ margin: 0 }}>环形队列（容量 {CAPACITY}）</h3>
          <span style={{ color: '#475569', fontSize: 13 }}>head → {head} · tail → {tail}</span>
        </div>
        <ol style={{ display: 'grid', gridTemplateColumns: `repeat(${CAPACITY}, minmax(54px, 1fr))`, gap: 8, listStyle: 'none', padding: 0, margin: '16px 0 0' }}>
          {Array.from({ length: CAPACITY }, (_, slot) => {
            const pendingIndex = (slot - head + CAPACITY) % CAPACITY;
            const update = pendingIndex < queue.length ? queue[pendingIndex] : null;
            const isHead = slot === head;
            const isTail = slot === tail;
            return (
              <li key={slot} style={{ position: 'relative', minHeight: 76, padding: 8, textAlign: 'center', border: `2px solid ${isHead ? '#2563eb' : '#cbd5e1'}`, borderRadius: 8, background: update ? '#eff6ff' : '#f8fafc' }}>
                <span style={{ display: 'block', color: '#64748b', fontSize: 11 }}>槽 {slot}</span>
                <strong style={{ display: 'block', margin: '5px 0', fontSize: 20 }}>{update ? update.label : '·'}</strong>
                <span style={{ fontSize: 11, color: '#475569' }}>{isHead ? 'head' : ''}{isHead && isTail ? ' / ' : ''}{isTail ? 'tail' : ''}</span>
              </li>
            );
          })}
        </ol>
        <p style={{ margin: '12px 0 0', color: '#64748b', fontSize: 13 }}>
          当 tail 绕回开头，会覆盖已处理槽位。这里用平移视图展示逻辑顺序，而非复制 React 源码。
        </p>
      </section>

      <section className="panel" style={{ padding: 16 }} aria-labelledby="queue-log-title">
        <h3 id="queue-log-title" style={{ marginTop: 0 }}>重放记录</h3>
        {processed.length === 0 ? (
          <p style={{ margin: 0, color: '#64748b' }}>尚未处理更新。先提交，再逐步重放。</p>
        ) : (
          <ol style={{ margin: 0, paddingLeft: 22 }}>
            {processed.slice(-8).map((update, index) => (
              <li key={update.id}>#{processed.length - Math.min(processed.length, 8) + index + 1}：应用 {update.label}，baseState +{update.amount}</li>
            ))}
          </ol>
        )}
        <p role="status" aria-live="polite" style={{ margin: '12px 0 0', fontWeight: 600 }}>
          {queue.length > 0 ? `还有 ${queue.length} 个更新等待重放。` : processed.length > 0 ? '队列已清空，baseState 已包含全部更新。' : '队列为空。'}
        </p>
      </section>
    </div>
  );
}
