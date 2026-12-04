import { useState, type ReactNode } from 'react';

type FiberNode = {
  id: string;
  tag: string;
  child: string | null;
  sibling: string | null;
  return: string | null;
  flags: string[];
};
type Step = { id: string; phase: 'beginWork' | 'completeWork' };

const fibers: Record<string, FiberNode> = {
  App: { id: 'App', tag: 'FunctionComponent', child: 'Header', sibling: null, return: 'HostRoot', flags: ['Passive · 0x10'] },
  Header: { id: 'Header', tag: 'FunctionComponent', child: 'Nav', sibling: 'List', return: 'App', flags: ['Update · 0x4'] },
  Nav: { id: 'Nav', tag: 'HostComponent', child: null, sibling: null, return: 'Header', flags: ['Update · 0x4'] },
  List: { id: 'List', tag: 'FunctionComponent', child: 'ItemA', sibling: 'Footer', return: 'App', flags: ['ChildDeletion · 0x8'] },
  ItemA: { id: 'ItemA', tag: 'HostComponent', child: null, sibling: 'ItemB', return: 'List', flags: ['Update · 0x4'] },
  ItemB: { id: 'ItemB', tag: 'HostComponent', child: null, sibling: null, return: 'List', flags: ['Placement · 0x2'] },
  Footer: { id: 'Footer', tag: 'HostComponent', child: null, sibling: null, return: 'App', flags: [] },
  HostRoot: { id: 'HostRoot', tag: 'HostRoot', child: 'App', sibling: null, return: null, flags: [] },
};
const childrenOf: Record<string, string[]> = {
  App: ['Header', 'List', 'Footer'],
  Header: ['Nav'],
  List: ['ItemA', 'ItemB'],
  HostRoot: ['App'],
};
const steps: Step[] = [];
const collectSteps = (id: string) => {
  steps.push({ id, phase: 'beginWork' });
  if (fibers[id].child) collectSteps(fibers[id].child!);
  steps.push({ id, phase: 'completeWork' });
  if (fibers[id].sibling) collectSteps(fibers[id].sibling!);
};
collectSteps('App');

function TreeBranch({ id, currentId }: { id: string; currentId: string | null }): ReactNode {
  const node = fibers[id];
  const active = currentId === id;
  return (
    <li key={id}>
      <div
        aria-current={active ? 'step' : undefined}
        style={{ display: 'inline-flex', flexDirection: 'column', gap: 4, minWidth: 150, padding: '8px 12px', border: `2px solid ${active ? '#2563eb' : '#cbd5e1'}`, borderRadius: 8, background: active ? '#dbeafe' : '#f8fafc', boxShadow: active ? '0 0 0 3px #bfdbfe' : 'none' }}
      >
        <strong>{node.id}</strong>
        <span style={{ color: '#64748b', fontSize: 11 }}>{node.tag}</span>
        <span style={{ color: '#475569', fontSize: 11 }}>child: {node.child ?? 'null'} · sibling: {node.sibling ?? 'null'}</span>
      </div>
      {childrenOf[id] && (
        <ul style={{ display: 'flex', flexWrap: 'wrap', gap: 12, margin: '12px 0 0 20px', paddingLeft: 18, borderLeft: '2px solid #cbd5e1' }}>
          {childrenOf[id].map((child) => <TreeBranch key={child} id={child} currentId={currentId} />)}
        </ul>
      )}
    </li>
  );
}

export function FiberTreeDemo() {
  const [cursor, setCursor] = useState(0);
  const current = cursor > 0 ? steps[cursor - 1] : null;
  const currentNode = current ? fibers[current.id] : null;
  const finished = cursor === steps.length;
  const completed = steps.slice(0, cursor).filter((step) => step.phase === 'completeWork');
  const recentSteps = steps.slice(Math.max(0, cursor - 5), cursor);

  return (
    <div className="source-demo" style={{ display: 'grid', gap: 16 }}>
      <div><strong>简化模型</strong><span> 用 child / sibling / return 链接演示一次深度优先遍历。</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <button type="button" disabled={finished} onClick={() => setCursor((value) => Math.min(value + 1, steps.length))}>
          {finished ? '遍历完成' : '下一步'}
        </button>
        <button type="button" onClick={() => setCursor(0)}>重置遍历</button>
        <span role="status" aria-live="polite" style={{ fontWeight: 600 }}>
          {current ? `${current.phase} → ${current.id}` : '准备就绪，从 App 开始。'}
        </span>
        <span style={{ color: '#64748b', fontSize: 13 }}>{cursor} / {steps.length}</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, alignItems: 'start' }}>
        <section className="panel" style={{ padding: 16 }} aria-labelledby="fiber-tree-title">
          <h3 id="fiber-tree-title" style={{ marginTop: 0 }}>Fiber 树</h3>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}><TreeBranch id="App" currentId={current?.id ?? null} /></ul>
          <p style={{ margin: '16px 0 0', color: '#64748b', fontSize: 13 }}>布局缩进只用于展示父子关系；真正的连接由三个指针字段保存。</p>
        </section>

        <section className="panel" style={{ padding: 16 }} aria-labelledby="fiber-current-title">
          <h3 id="fiber-current-title" style={{ marginTop: 0 }}>当前工作单元</h3>
          {current && currentNode ? (
            <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 14px', margin: 0 }}>
              <dt style={{ fontWeight: 700 }}>phase</dt><dd style={{ margin: 0 }}>{current.phase}</dd>
              <dt style={{ fontWeight: 700 }}>tag</dt><dd style={{ margin: 0 }}>{currentNode.tag}</dd>
              <dt style={{ fontWeight: 700 }}>return</dt><dd style={{ margin: 0 }}>{currentNode.return ?? 'null'}</dd>
              <dt style={{ fontWeight: 700 }}>child</dt><dd style={{ margin: 0 }}>{currentNode.child ?? 'null'}</dd>
              <dt style={{ fontWeight: 700 }}>sibling</dt><dd style={{ margin: 0 }}>{currentNode.sibling ?? 'null'}</dd>
              <dt style={{ fontWeight: 700 }}>flags</dt><dd style={{ margin: 0 }}>{currentNode.flags.length ? currentNode.flags.join(' / ') : '无标记'}</dd>
            </dl>
          ) : (
            <p style={{ margin: 0, color: '#64748b' }}>点击“下一步”后，这里会显示当前节点的指针与 flags。</p>
          )}
          <div style={{ marginTop: 16, padding: 12, background: '#f8fafc', borderRadius: 8 }}>
            <strong>current / alternate</strong>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#475569' }}>current 指向已提交树；本次遍历发生在 work-in-progress 树，两棵树可通过 alternate 互指。本图只展示一棵。</p>
          </div>
        </section>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        <section className="panel" style={{ padding: 16 }} aria-labelledby="fiber-steps-title">
          <h3 id="fiber-steps-title" style={{ marginTop: 0 }}>最近步骤</h3>
          {recentSteps.length === 0 ? <p style={{ margin: 0 }}>暂无步骤。</p> : (
            <ol style={{ margin: 0, paddingLeft: 22 }}>
              {recentSteps.map((step, index) => <li key={`${step.id}-${step.phase}-${cursor - recentSteps.length + index}`}>{step.phase}({step.id})</li>)}
            </ol>
          )}
        </section>
        <section className="panel" style={{ padding: 16 }} aria-labelledby="fiber-flags-title">
          <h3 id="fiber-flags-title" style={{ marginTop: 0 }}>已收集的 flags（模型）</h3>
          {completed.filter((step) => fibers[step.id].flags.length > 0).length === 0 ? (
            <p style={{ margin: 0, color: '#64748b' }}>节点 completeWork 后，在此列出其教学标记。</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {completed.filter((step) => fibers[step.id].flags.length > 0).map((step) => (
                <li key={`${step.id}-complete`}>{step.id}: {fibers[step.id].flags.join(' / ')}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>节点、flags 与完成顺序均为教学构造，不冒充内部实现；真实遍历还涉及 bailout、lanes 和错误处理。</p>
    </div>
  );
}
