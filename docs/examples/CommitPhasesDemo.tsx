import { useState } from 'react';

const phases = [
  { name: 'before mutation', short: '变更前', description: '读取旧 DOM；为需要快照的 layout effect 保存旧值。' },
  { name: 'mutation', short: 'DOM 变更', description: '写入、删除、插入 host 节点；此时新 DOM 尚未经过 layout effect。' },
  { name: 'layout', short: '布局副作用', description: 'DOM 已更新，同步执行 layout effect，可读取新布局。' },
  { name: 'passive', short: '被动副作用', description: 'layout 阶段之后调度 passive effect；通常不阻塞本次绘制。' },
];
const logs = [
  { phase: 1, kind: 'getSnapshotBeforeUpdate', text: '保存旧值 count = 0。' },
  { phase: 2, kind: 'host mutation', text: '文本 0 → 1，并移除旧列表项。' },
  { phase: 3, kind: 'useLayoutEffect', text: '读取新 DOM，count = 1。' },
  { phase: 4, kind: 'useEffect', text: '记录 count = 1；在绘制后执行。' },
];

export function CommitPhasesDemo() {
  const [triggered, setTriggered] = useState(false);
  const [phase, setPhase] = useState(0);
  const committed = triggered && phase >= 2;
  const finished = triggered && phase === phases.length;

  const reset = () => {
    setTriggered(false);
    setPhase(0);
  };

  return (
    <div className="source-demo" style={{ display: 'grid', gap: 16 }}>
      <div><strong>简化模型</strong><span> 这些 DOM 与 effect 日志由状态驱动，实验本身不执行真实 effect。</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" disabled={triggered} onClick={() => setTriggered(true)}>触发更新（0 → 1）</button>
        <button type="button" disabled={!triggered || finished} onClick={() => setPhase((value) => Math.min(value + 1, phases.length))}>下一阶段</button>
        <button type="button" onClick={reset}>重置</button>
        <span role="status" aria-live="polite" style={{ fontWeight: 600 }}>
          {!triggered ? '尚未触发。' : finished ? '四个阶段已完成。' : phase === 0 ? '更新已入队，等待 before mutation。' : `当前：${phases[phase - 1].name}`}
        </span>
      </div>

      <ol style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, listStyle: 'none', padding: 0, margin: 0 }}>
        {phases.map((item, index) => {
          const step = index + 1;
          const active = triggered && phase === step;
          const done = triggered && phase > step;
          return (
            <li key={item.name} aria-current={active ? 'step' : undefined} style={{ padding: 12, border: `2px solid ${active ? '#2563eb' : done ? '#22c55e' : '#cbd5e1'}`, borderRadius: 8, background: active ? '#dbeafe' : done ? '#f0fdf4' : '#f8fafc' }}>
              <strong>{step}. {item.name}</strong>
              <p style={{ margin: '6px 0 0', color: '#475569', fontSize: 13 }}>{done ? '已完成' : active ? '正在展示' : item.short}</p>
            </li>
          );
        })}
      </ol>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, alignItems: 'start' }}>
        <section className="panel" style={{ padding: 16 }} aria-labelledby="commit-dom-title">
          <h3 id="commit-dom-title" style={{ marginTop: 0 }}>DOM 快照（模拟）</h3>
          <div style={{ padding: 16, border: '1px solid #94a3b8', borderRadius: 8, background: '#fff' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <span>计数：</span>
              <output aria-label="模拟 DOM 计数" aria-live="polite" style={{ fontSize: 28, fontWeight: 700 }}>{committed ? 1 : 0}</output>
            </div>
            <ul style={{ margin: '12px 0 0', paddingLeft: 22 }}>
              {!committed && <li style={{ color: '#991b1b' }}>旧列表项（将在 mutation 删除）</li>}
              <li style={{ color: committed ? '#166534' : '#475569' }}>{committed ? '新列表项（已插入）' : '列表尚未变更'}</li>
            </ul>
          </div>
          <p style={{ margin: '12px 0 0', color: '#475569', fontSize: 13 }}>
            {phase < 2 || !triggered ? '浏览器中仍是旧 DOM。' : phase === 2 ? 'DOM 已改变，但 layout / passive effect 尚未执行。' : 'DOM 保持新快照，继续执行后续 effect。'}
          </p>
        </section>

        <section className="panel" style={{ padding: 16 }} aria-labelledby="commit-log-title">
          <h3 id="commit-log-title" style={{ marginTop: 0 }}>阶段日志</h3>
          {logs.filter((entry) => triggered && phase >= entry.phase).length === 0 ? (
            <p style={{ margin: 0, color: '#64748b' }}>触发更新并逐步前进，日志会按阶段出现。</p>
          ) : (
            <ol style={{ display: 'grid', gap: 10, margin: 0, paddingLeft: 22 }}>
              {logs.filter((entry) => triggered && phase >= entry.phase).map((entry) => (
                <li key={entry.phase}><strong>[{phases[entry.phase - 1].name}]</strong> <code>{entry.kind}</code>：{entry.text}</li>
              ))}
            </ol>
          )}
          {triggered && phase > 0 && <p style={{ margin: '14px 0 0', padding: 10, background: '#f8fafc', borderRadius: 6 }}>{phases[phase - 1].description}</p>}
        </section>
      </div>

      <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
        阶段名称借用 React 术语，但顺序与内容是本教学模型。真实 commit 还包含 effect 清理、错误处理、不同节点类型和并发调度。
      </p>
    </div>
  );
}
