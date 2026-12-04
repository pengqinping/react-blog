import { useState } from 'react';

type Item = { id: string; name: string };
type Strategy = 'key' | 'index';
type Match = { status: 'reused' | 'new'; from: Item; note: string };
type Comparison = { rows: Map<string, Match>; deleted: { item: Item; note: string }[] };
type Operation = 'initial' | 'insert' | 'delete' | 'reorder';

const initialItems: Item[] = [
  { id: 'A', name: '苹果' },
  { id: 'B', name: '香蕉' },
  { id: 'C', name: '樱桃' },
];
const colors = {
  reused: { background: '#dcfce7', border: '#22c55e', label: '复用', color: '#166534' },
  new: { background: '#dbeafe', border: '#3b82f6', label: '新建', color: '#1e40af' },
  deleted: { background: '#fee2e2', border: '#ef4444', label: '删除', color: '#991b1b' },
};

function compare(previous: Item[], next: Item[], strategy: Strategy): Comparison {
  const rows = new Map<string, Match>();
  const matched = new Set<string>();
  next.forEach((item, index) => {
    const old = strategy === 'key'
      ? previous.find((candidate) => candidate.id === item.id)
      : previous[index];
    if (old) {
      matched.add(strategy === 'key' ? old.id : `index:${index}`);
      rows.set(item.id, {
        status: 'reused',
        from: old,
        note: strategy === 'key' ? `沿用 key=${old.id} 的 Fiber` : `沿用旧位置 #${index} 的 Fiber`,
      });
    } else {
      rows.set(item.id, { status: 'new', from: item, note: '没有可匹配的旧节点，创建新 Fiber' });
    }
  });
  const deleted = previous.flatMap((item, index) => {
    const wasMatched = strategy === 'key' ? matched.has(item.id) : matched.has(`index:${index}`);
    return wasMatched ? [] : [{ item, note: strategy === 'key' ? `旧 key=${item.id} 未匹配` : `旧位置 #${index} 没有新节点` }];
  });
  return { rows, deleted };
}

function ItemList({ title, items, previous, strategy }: {
  title: string;
  items: Item[];
  previous: Item[];
  strategy: Strategy;
}) {
  const comparison = compare(previous, items, strategy);
  return (
    <section className="panel" style={{ padding: 16 }} aria-labelledby={`reconcile-${strategy}`}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
        <h3 id={`reconcile-${strategy}`} style={{ margin: 0 }}>{title}</h3>
        <span style={{ color: '#64748b', fontSize: 13 }}>身份依据：{strategy === 'key' ? '稳定 key' : '数组 index'}</span>
      </div>
      <ol style={{ display: 'grid', gap: 10, listStyle: 'none', padding: 0, margin: '16px 0' }}>
        {items.map((item) => {
          const match = comparison.rows.get(item.id)!;
          const palette = colors[match.status];
          const changedContent = match.status === 'reused' && match.from.id !== item.id;
          return (
            <li key={item.id} style={{ padding: 12, border: `2px solid ${palette.border}`, borderRadius: 8, background: palette.background }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <strong>{item.name}</strong>
                <span>key={item.id}</span>
                <span style={{ marginLeft: 'auto', color: palette.color, fontWeight: 700 }}>{palette.label}</span>
              </div>
              <p style={{ margin: '6px 0 0', color: '#475569', fontSize: 13 }}>{match.note}</p>
              {changedContent && <p style={{ margin: '4px 0 0', color: '#b45309', fontSize: 13, fontWeight: 600 }}>身份未变，内容却从“{match.from.name}”变成了“{item.name}”。</p>}
            </li>
          );
        })}
      </ol>
      <div style={{ paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
        <strong style={{ color: colors.deleted.color }}>删除节点</strong>
        {comparison.deleted.length === 0 ? (
          <p style={{ margin: '6px 0 0', color: '#64748b', fontSize: 13 }}>本次没有删除。</p>
        ) : (
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {comparison.deleted.map((entry) => <li key={`${strategy}-${entry.item.id}-${entry.note}`}>{entry.item.name}（{entry.note}）</li>)}
          </ul>
        )}
      </div>
    </section>
  );
}

export function ReconcileKeysDemo() {
  const [previous, setPrevious] = useState<Item[]>(initialItems);
  const [items, setItems] = useState<Item[]>(initialItems);
  const [operation, setOperation] = useState<Operation>('initial');

  const apply = (next: Item[], label: Operation) => {
    setPrevious(items);
    setItems(next);
    setOperation(label);
  };

  const insert = () => {
    if (items.some((item) => item.id === 'D')) return;
    const next = [...items];
    next.splice(1, 0, { id: 'D', name: '榴莲' });
    apply(next, 'insert');
  };
  const remove = () => {
    if (!items.some((item) => item.id === 'B')) return;
    apply(items.filter((item) => item.id !== 'B'), 'delete');
  };
  const reorder = () => {
    if (items.length < 2) return;
    apply([items[items.length - 1], ...items.slice(0, -1)], 'reorder');
  };
  const reset = () => {
    setPrevious(initialItems);
    setItems(initialItems);
    setOperation('initial');
  };
  const operationText: Record<Operation, string> = {
    initial: '初始列表，尚未发生变更。',
    insert: '在列表开头插入榴莲（D）。',
    delete: '删除香蕉（B）。',
    reorder: '把最后一项移动到最前面。',
  };

  return (
    <div className="source-demo" style={{ display: 'grid', gap: 16 }}>
      <div><strong>简化模型</strong><span> 并列比较两种身份策略；不是 React 完整协调算法的复刻。</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" disabled={items.some((item) => item.id === 'D')} onClick={insert}>插入 D</button>
        <button type="button" disabled={!items.some((item) => item.id === 'B')} onClick={remove}>删除 B</button>
        <button type="button" disabled={items.length < 2} onClick={reorder}>重排列表</button>
        <button type="button" onClick={reset}>重置</button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, color: '#475569', fontSize: 13 }} aria-label="颜色图例">
        {(Object.keys(colors) as (keyof typeof colors)[]).map((status) => (
          <span key={status} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: colors[status].border }} />
            {colors[status].label}（同时标注文字）
          </span>
        ))}
      </div>
      <p role="status" aria-live="polite" style={{ margin: 0, padding: 12, background: '#f1f5f9', borderRadius: 8 }}>
        {operationText[operation]} 旧顺序：{previous.map((item) => item.id).join(' → ')}；新顺序：{items.map((item) => item.id).join(' → ')}。
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16, alignItems: 'start' }}>
        <ItemList title="稳定 key 对照" items={items} previous={previous} strategy="key" />
        <ItemList title="index 对照" items={items} previous={previous} strategy="index" />
      </div>
      <section className="panel" style={{ padding: 16 }} aria-labelledby="reconcile-summary">
        <h3 id="reconcile-summary" style={{ marginTop: 0 }}>如何阅读结果</h3>
        <p style={{ margin: 0, lineHeight: 1.8 }}>
          稳定 key 跟随数据身份移动；index 只跟随位置。插入或删除后，index 可能把旧节点的状态、输入内容或副作用错误地留给另一条数据。真实 React 还包含单节点优化、map 与 lastPlacedIndex 等更复杂的处理。
        </p>
      </section>
    </div>
  );
}
