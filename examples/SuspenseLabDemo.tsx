import { Component, Suspense, use, useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';

type RequestKind = 'delay' | 'fail' | 'retry';
type PageData = { id: number; title: string; detail: string };
type Resource = { id: number; kind: RequestKind; promise: Promise<PageData>; timer: number };
type RequestMeta = { id: number; kind: 'ready' | RequestKind; phase: 'pending' | 'ready' | 'error' };
type BoundaryProps = { children: ReactNode; onError: () => void; onRetry: () => void };

const initialData: PageData = { id: 0, title: '已缓存的页面', detail: '这是初始成功状态。点击下方按钮创建新的稳定 Promise。' };
const initialResource: Resource = { id: 0, kind: 'retry', promise: Promise.resolve(initialData), timer: 0 };

function createResource(id: number, kind: RequestKind, delay: number, onSettled: (timer: number) => void): Resource {
  let resolve!: (value: PageData) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<PageData>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  const timer = window.setTimeout(() => {
    onSettled(timer);
    if (kind === 'fail') {
      reject(new Error('模拟失败：数据服务暂时不可用'));
      return;
    }
    resolve({
      id,
      title: kind === 'retry' ? '重试成功' : '延迟数据已到达',
      detail: `请求 #${id} 的 Promise 已 resolve；React 重新渲染并提交新内容。`,
    });
  }, delay);
  return { id, kind, promise, timer };
}

class LabErrorBoundary extends Component<BoundaryProps, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error('Promise 拒绝') };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert" style={{ padding: 20, border: '2px solid #ef4444', borderRadius: 8, background: '#fef2f2', color: '#991b1b' }}>
          <strong>ErrorBoundary 已接管</strong>
          <p style={{ margin: '8px 0 14px' }}>{this.state.error.message}</p>
          <button type="button" onClick={this.props.onRetry}>在此重试</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AsyncPage({ resource, onReady }: { resource: Resource; onReady: (id: number) => void }) {
  const data = use(resource.promise);
  useEffect(() => {
    onReady(resource.id);
  }, [resource.id, onReady]);

  return (
    <article style={{ padding: 20, border: '2px solid #22c55e', borderRadius: 8, background: '#f0fdf4' }} aria-labelledby="suspense-data-title">
      <span style={{ color: '#166534', fontSize: 13, fontWeight: 700 }}>成功提交 · 请求 #{data.id}</span>
      <h3 id="suspense-data-title" style={{ margin: '8px 0' }}>{data.title}</h3>
      <p style={{ margin: 0, color: '#475569' }}>{data.detail}</p>
    </article>
  );
}

export function SuspenseLabDemo() {
  const [resource, setResource] = useState<Resource>(initialResource);
  const [meta, setMeta] = useState<RequestMeta>({ id: 0, kind: 'ready', phase: 'ready' });
  const [failed, setFailed] = useState(false);
  const [boundaryKey, setBoundaryKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const timers = useRef<Set<number>>(new Set());
  const nextId = useRef(1);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  const createTrackedResource = useCallback((kind: RequestKind, delay: number) => {
    const next = createResource(nextId.current++, kind, delay, (timer) => timers.current.delete(timer));
    timers.current.add(next.timer);
    return next;
  }, []);

  const applyResource = useCallback((next: Resource, preserveOldUI: boolean) => {
    const apply = () => {
      setResource(next);
      setMeta({ id: next.id, kind: next.kind, phase: 'pending' });
      setFailed(false);
    };
    if (preserveOldUI) startTransition(apply);
    else apply();
  }, [startTransition]);

  const markReady = useCallback((id: number) => {
    setMeta((current) => current.id === id ? { ...current, phase: 'ready' } : current);
  }, []);

  const handleBoundaryError = useCallback(() => {
    setFailed(true);
    setMeta((current) => ({ ...current, phase: 'error' }));
  }, []);

  const retry = useCallback(() => {
    setBoundaryKey((value) => value + 1);
    applyResource(createTrackedResource('retry', 900), false);
  }, [applyResource, createTrackedResource]);

  const statusText = failed
    ? '请求失败：错误边界显示 fallback；点击“重试”创建新的 Promise。'
    : isPending
      ? '真实 React：startTransition 正在等待 Promise，已提交的旧 UI 保留，不显示 Suspense fallback。'
      : meta.phase === 'pending'
        ? '真实 React：正在读取 Promise，Suspense fallback 已接管这次挂载。'
        : '真实 React：Promise 已成功，内容已提交。';

  return (
    <div className="source-demo" style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <strong>真实 React</strong>
        <span>React 19.2 · use(Promise) + Suspense + ErrorBoundary</span>
      </div>
      <p style={{ margin: 0, color: '#475569', lineHeight: 1.7 }}>
        Promise 在按钮事件中创建并缓存，不在渲染过程中新建；延迟与失败均由本地定时器模拟，无外部请求。
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" disabled={failed || meta.phase === 'pending'} onClick={() => applyResource(createTrackedResource('delay', 1400), false)}>延迟加载（显示 fallback）</button>
        <button type="button" disabled={failed || meta.phase === 'pending'} onClick={() => applyResource(createTrackedResource('delay', 1600), true)}>后台延迟（保留旧 UI）</button>
        <button type="button" disabled={failed || meta.phase === 'pending'} onClick={() => applyResource(createTrackedResource('fail', 900), false)}>模拟失败</button>
        <button type="button" disabled={!failed} onClick={retry}>重试</button>
      </div>
      <p role="status" aria-live="polite" style={{ margin: 0, padding: 12, background: isPending ? '#fffbeb' : '#eff6ff', borderRadius: 8, color: isPending ? '#92400e' : '#1e40af' }}>
        {statusText}
      </p>

      <LabErrorBoundary key={boundaryKey} onError={handleBoundaryError} onRetry={retry}>
        <Suspense fallback={
          <div role="status" style={{ padding: 24, border: '2px dashed #f59e0b', borderRadius: 8, background: '#fffbeb', color: '#92400e' }}>
            <strong>Suspense fallback</strong>
            <p style={{ margin: '8px 0 0' }}>正在读取稳定 Promise… 已提交内容不会在普通挂载中被“半提交”。</p>
          </div>
        }>
          <AsyncPage resource={resource} onReady={markReady} />
        </Suspense>
      </LabErrorBoundary>

      <section className="panel" style={{ padding: 16 }} aria-labelledby="suspense-notes-title">
        <h3 id="suspense-notes-title" style={{ marginTop: 0 }}>观察重点</h3>
        <ul style={{ margin: 0, paddingLeft: 22, lineHeight: 1.9 }}>
          <li>直接替换为 pending Promise：当前边界显示 fallback。</li>
          <li>在 startTransition 中替换：已有 UI 暂时保留，isPending 为 true。</li>
          <li>Promise reject：错误向上冒泡到 ErrorBoundary，而不是被 Suspense 捕获。</li>
          <li>重试会重置错误边界并换一个新 Promise；旧 Promise 不会被重新创建或复用。</li>
        </ul>
      </section>
    </div>
  );
}
