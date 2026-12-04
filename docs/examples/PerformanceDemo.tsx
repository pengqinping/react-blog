import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

type PerformanceMode = 'plain' | 'memo';
type Row = { id: number; label: string; value: number };
type RowProps = { row: Row; onRender: () => void };

const ROWS: Row[] = Array.from({ length: 1500 }, (_, index) => ({
  id: index,
  label: `本地数据项 ${String(index + 1).padStart(4, '0')}`,
  value: (index * 37) % 1000,
}));

function PlainRow({ row, onRender }: RowProps) {
  useLayoutEffect(() => {
    onRender();
  });

  return (
    <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 10px', borderBottom: '1px solid #e2e8f0' }}>
      <span>{row.label}</span>
      <span style={{ color: '#475569' }}>{row.value}</span>
    </li>
  );
}

const MemoRow = memo(function MemoRow({ row, onRender }: RowProps) {
  useLayoutEffect(() => {
    onRender();
  });

  return (
    <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 10px', borderBottom: '1px solid #e2e8f0' }}>
      <span>{row.label}</span>
      <span style={{ color: '#475569' }}>{row.value}</span>
    </li>
  );
});

function PlainList({ onRender }: { onRender: () => void }) {
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      {ROWS.map((row) => <PlainRow key={row.id} row={row} onRender={onRender} />)}
    </ul>
  );
}

function MemoList({ onRender }: { onRender: () => void }) {
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      {ROWS.map((row) => <MemoRow key={row.id} row={row} onRender={onRender} />)}
    </ul>
  );
}

function PerformanceRunner({ mode, version }: { mode: PerformanceMode; version: number }) {
  const listRenderCount = useRef(0);
  const rowRenderCount = useRef(0);
  const listCountOutput = useRef<HTMLOutputElement>(null);
  const rowCountOutput = useRef<HTMLOutputElement>(null);

  const countRowRender = useCallback(() => {
    rowRenderCount.current += 1;
  }, []);

  // 每次已提交渲染后记录一次；写入 DOM 避免计数状态又触发一轮列表渲染。
  useLayoutEffect(() => {
    listRenderCount.current += 1;
    if (listCountOutput.current) listCountOutput.current.textContent = String(listRenderCount.current);
    if (rowCountOutput.current) rowCountOutput.current.textContent = String(rowRenderCount.current);
  });

  const List = mode === 'memo' ? MemoList : PlainList;

  return (
    <section className="panel" aria-labelledby="performance-list-title">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', marginBottom: 10 }}>
        <h3 id="performance-list-title" style={{ margin: 0, fontSize: 17 }}>
          {mode === 'memo' ? 'memo 行组件' : '未 memo 行组件'} · 更新 #{version}
        </h3>
        <div role="status" aria-live="polite" style={{ fontSize: 14 }}>
          列表渲染 <output ref={listCountOutput}>0</output> 次 ·
          行渲染 <output ref={rowCountOutput}>0</output> 次
        </div>
      </div>
      <div style={{ maxHeight: 360, overflow: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }} aria-label="1500 行性能列表">
        <List onRender={countRowRender} />
      </div>
    </section>
  );
}

// 指标更新只改变外层 state；相同 props 的 Runner 不会因此再次渲染。
const MemoizedRunner = memo(PerformanceRunner);

export function PerformanceDemo() {
  const [mode, setMode] = useState<PerformanceMode>('plain');
  const [version, setVersion] = useState(0);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);

  function switchMode(nextMode: PerformanceMode) {
    setMode(nextMode);
    setVersion(0);
    setElapsedMs(null);
  }

  function runUpdate() {
    const startedAt = performance.now();
    // 同步提交，才能测量从点击到本次列表 DOM 更新完成的真实耗时。
    flushSync(() => setVersion((current) => current + 1));
    setElapsedMs(performance.now() - startedAt);
  }

  return (
    <div className="performance-demo" style={{ display: 'grid', gap: 16 }}>
      <section className="panel" aria-label="性能实验控制">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button className="button button-secondary" type="button" aria-pressed={mode === 'plain'} onClick={() => switchMode('plain')}>未 memo</button>
          <button className="button button-secondary" type="button" aria-pressed={mode === 'memo'} onClick={() => switchMode('memo')}>memo</button>
          <button className="button" type="button" onClick={runUpdate}>运行一次列表更新</button>
        </div>
        <p role="status" aria-live="polite" style={{ margin: '14px 0 0', minHeight: 24 }}>
          {elapsedMs === null ? '尚未测量。请运行一次列表更新。' : `本次点击到列表提交完成：${elapsedMs.toFixed(2)} ms`}
        </p>
        <p style={{ margin: 0, color: '#475569', fontSize: 14, lineHeight: 1.7 }}>
          耗时通过 <code>performance.now()</code> 测量实际 React 提交，不包含随后指标文本的更新。
          这是当前设备上的单次观察，不是基准测试；请打开 React DevTools Profiler 复核。
          开发 StrictMode 可能使首次挂载的计数重复。
        </p>
      </section>

      <MemoizedRunner key={mode} mode={mode} version={version} />
    </div>
  );
}
