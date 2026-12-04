import { useEffect, useState } from 'react';

type Job = { id: string; label: string; cost: number; urgent?: boolean };
type LogEntry = { id: number; text: string; kind: 'work' | 'yield' | 'urgent' | 'info' };
type Engine = {
  status: 'idle' | 'running' | 'paused' | 'done';
  queue: Job[];
  completed: Job[];
  elapsed: number;
  sliceUsed: number;
  current: string | null;
  urgentPending: boolean;
  urgentSeen: boolean;
  logs: LogEntry[];
};
const SLICE_BUDGET = 80;
const TICK_MS = 140;
const urgentJob: Job = { id: 'input', label: '紧急输入', cost: 20, urgent: true };
const lowJobs: Job[] = Array.from({ length: 9 }, (_, index) => ({
  id: `L${index + 1}`,
  label: `低优先级任务 ${index + 1}`,
  cost: 20,
}));
const initialEngine: Engine = {
  status: 'idle',
  queue: lowJobs,
  completed: [],
  elapsed: 0,
  sliceUsed: 0,
  current: null,
  urgentPending: false,
  urgentSeen: false,
  logs: [{ id: 0, text: '准备 9 个低优先级任务，每个成本 20ms。', kind: 'info' }],
};

function appendLogs(logs: LogEntry[], entries: Omit<LogEntry, 'id'>[]): LogEntry[] {
  let nextId = logs.length > 0 ? logs[logs.length - 1].id + 1 : 0;
  const added = entries.map((entry) => ({ ...entry, id: nextId++ }));
  return [...logs, ...added].slice(-40);
}

function advance(state: Engine): Engine {
  if (state.status !== 'running') return state;

  if (state.urgentPending) {
    const urgent = state.queue.find((job) => job.urgent);
    const queue = state.queue.filter((job) => !job.urgent);
    const done = queue.length === 0;
    return {
      ...state,
      status: done ? 'done' : 'running',
      queue,
      current: urgent?.id ?? null,
      urgentPending: false,
      elapsed: state.elapsed + (urgent?.cost ?? 0),
      completed: urgent ? [...state.completed, urgent] : state.completed,
      sliceUsed: 0,
      logs: appendLogs(state.logs, [
        { text: '抢占：紧急输入入队，放弃当前低优先级切片。', kind: 'urgent' },
        { text: `执行紧急输入（${urgent?.cost ?? 0}ms）。`, kind: 'urgent' },
        { text: done ? '全部工作完成。' : '恢复：从第一个未完成的低优先级任务继续。', kind: done ? 'info' : 'yield' },
      ]),
    };
  }

  let sliceUsed = state.sliceUsed;
  let logs = state.logs;
  if (sliceUsed >= SLICE_BUDGET) {
    sliceUsed = 0;
    logs = appendLogs(logs, [{ text: 'yield：80ms 预算用完，让出主线程，下一拍继续。', kind: 'yield' }]);
  }
  if (state.queue.length === 0) {
    return { ...state, status: 'done', current: null, logs: appendLogs(logs, [{ text: '全部工作完成。', kind: 'info' }]) };
  }

  const [job, ...queue] = state.queue;
  sliceUsed += job.cost;
  const done = queue.length === 0;
  const completed = [...state.completed, job];
  if (done) logs = appendLogs(logs, [{ text: '最后一个低优先级任务完成，本轮调度结束。', kind: 'info' }]);
  return {
    ...state,
    status: done ? 'done' : 'running',
    queue,
    completed,
    current: job.id,
    elapsed: state.elapsed + job.cost,
    sliceUsed,
    logs: appendLogs(logs, [{ text: `执行 ${job.label}（${job.cost}ms），切片累计 ${sliceUsed}ms。`, kind: 'work' }]),
  };
}

export function SchedulerDemo() {
  const [engine, setEngine] = useState<Engine>(initialEngine);

  useEffect(() => {
    if (engine.status !== 'running') return;
    const timer = window.setInterval(() => setEngine((current) => advance(current)), TICK_MS);
    return () => window.clearInterval(timer);
  }, [engine.status]);

  const start = () => setEngine((current) => ({
    ...current,
    status: 'running',
    logs: appendLogs(current.logs, [{ text: '开始低优先级工作；每拍推进 20ms 虚拟时间。', kind: 'info' }]),
  }));
  const pause = () => setEngine((current) => ({ ...current, status: 'paused' }));
  const resume = () => setEngine((current) => ({ ...current, status: 'running' }));
  const insertUrgent = () => {
    if (engine.status !== 'running' || engine.urgentPending || engine.urgentSeen) return;
    setEngine((current) => ({
      ...current,
      queue: [urgentJob, ...current.queue],
      urgentPending: true,
      urgentSeen: true,
      current: null,
      logs: appendLogs(current.logs, [{ text: '收到紧急输入，标记为可抢占任务，等待下一拍处理。', kind: 'urgent' }]),
    }));
  };
  const reset = () => setEngine(initialEngine);
  const lowCompleted = engine.completed.filter((job) => !job.urgent).length;
  const statusText: Record<Engine['status'], string> = {
    idle: '等待开始',
    running: engine.urgentPending ? '紧急输入等待处理' : '低优先级任务运行中',
    paused: '已暂停，定时器已清理',
    done: '本轮任务完成',
  };

  return (
    <div className="source-demo" style={{ display: 'grid', gap: 16 }}>
      <div><strong>简化模型</strong><span> 80ms 切片，每 {TICK_MS}ms 现实时间推进一个 20ms 虚拟工作单元，便于观察。</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" disabled={engine.status === 'running' || engine.status === 'paused' || engine.status === 'done'} onClick={start}>开始低优先级任务</button>
        <button type="button" disabled={engine.status !== 'running'} onClick={pause}>暂停</button>
        <button type="button" disabled={engine.status !== 'paused'} onClick={resume}>继续</button>
        <button type="button" disabled={engine.status !== 'running' || engine.urgentSeen} onClick={insertUrgent}>插入紧急输入</button>
        <button type="button" onClick={reset}>重置</button>
        <span role="status" aria-live="polite" style={{ fontWeight: 600 }}>{statusText[engine.status]}</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <section className="panel" style={{ padding: 14 }} aria-labelledby="scheduler-time-title">
          <h3 id="scheduler-time-title" style={{ marginTop: 0, fontSize: 15 }}>虚拟累计时间</h3>
          <output style={{ display: 'block', fontSize: 30, fontWeight: 700 }}>{engine.elapsed}ms</output>
        </section>
        <section className="panel" style={{ padding: 14 }} aria-labelledby="scheduler-slice-title">
          <h3 id="scheduler-slice-title" style={{ marginTop: 0, fontSize: 15 }}>当前切片</h3>
          <div role="progressbar" aria-label="当前切片预算" aria-valuemin={0} aria-valuemax={SLICE_BUDGET} aria-valuenow={engine.sliceUsed} style={{ height: 16, margin: '8px 0', overflow: 'hidden', borderRadius: 8, background: '#e2e8f0' }}>
            <div style={{ width: `${engine.sliceUsed / SLICE_BUDGET * 100}%`, height: '100%', background: engine.sliceUsed >= SLICE_BUDGET ? '#f59e0b' : '#3b82f6', transition: 'width 120ms linear' }} />
          </div>
          <span>{engine.sliceUsed}ms / {SLICE_BUDGET}ms</span>
        </section>
        <section className="panel" style={{ padding: 14 }} aria-labelledby="scheduler-progress-title">
          <h3 id="scheduler-progress-title" style={{ marginTop: 0, fontSize: 15 }}>低优先级进度</h3>
          <output style={{ display: 'block', fontSize: 30, fontWeight: 700 }}>{lowCompleted} / {lowJobs.length}</output>
        </section>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, alignItems: 'start' }}>
        <section className="panel" style={{ padding: 16 }} aria-labelledby="scheduler-queue-title">
          <h3 id="scheduler-queue-title" style={{ marginTop: 0 }}>任务队列</h3>
          <p style={{ margin: '0 0 10px', color: '#475569', fontSize: 13 }}>当前：{engine.current === 'input' ? '紧急输入' : engine.current ?? '无'} · 待处理：{engine.queue.length}</p>
          {engine.queue.length === 0 ? <p style={{ margin: 0, color: '#64748b' }}>队列已清空。</p> : (
            <ol style={{ display: 'flex', flexWrap: 'wrap', gap: 8, listStyle: 'none', padding: 0, margin: 0 }}>
              {engine.queue.map((job) => (
                <li key={job.id} style={{ padding: '8px 10px', borderRadius: 6, border: `1px solid ${job.urgent ? '#dc2626' : '#94a3b8'}`, background: job.urgent ? '#fee2e2' : '#f8fafc', color: job.urgent ? '#991b1b' : '#334155', fontWeight: job.urgent ? 700 : 400 }}>
                  {job.urgent ? '紧急输入' : job.id}
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="panel" style={{ padding: 16 }} aria-labelledby="scheduler-log-title">
          <h3 id="scheduler-log-title" style={{ marginTop: 0 }}>调度日志（最新在前）</h3>
          <ol style={{ display: 'grid', gap: 8, margin: 0, paddingLeft: 22 }}>
            {[...engine.logs].reverse().slice(0, 9).map((entry) => (
              <li key={entry.id} style={{ color: entry.kind === 'urgent' ? '#991b1b' : entry.kind === 'yield' ? '#92400e' : '#334155' }}>{entry.text}</li>
            ))}
          </ol>
        </section>
      </div>
      <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
        80ms 不是 React 的固定常量。真实 Scheduler 会结合环境、任务成本与剩余时间动态判断是否让出；本实验不模拟 lanes 或 MessageChannel。
      </p>
    </div>
  );
}
