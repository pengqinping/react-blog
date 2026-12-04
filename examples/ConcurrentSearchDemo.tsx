import { Activity, startTransition, useDeferredValue, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';

type TabId = 'products' | 'users';
type SearchItem = { id: string; name: string; meta: string };

const PRODUCTS: SearchItem[] = Array.from({ length: 1800 }, (_, index) => ({
  id: `product-${index}`,
  name: `${['机械键盘', '显示器', '台灯', '耳机', '笔记本'][index % 5]} ${String(index + 1).padStart(4, '0')}`,
  meta: `数码分类 · 本地商品 #${index + 1}`,
}));

const USERS: SearchItem[] = Array.from({ length: 1800 }, (_, index) => ({
  id: `user-${index}`,
  name: `${['林', '周', '陈', '许', '沈'][index % 5]}${['小满', '予安', '星野', '知遥'][index % 4]} ${index + 1}`,
  meta: `${['前端', '设计', '全栈', '数据'][index % 4]}团队 · 本地用户 #${index + 1}`,
}));

function SearchPanel({ kind, items }: { kind: string; items: SearchItem[] }) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const isStale = query !== deferredQuery;

  const filtered = useMemo(() => {
    const keyword = deferredQuery.trim().toLocaleLowerCase();
    if (!keyword) return items;
    return items.filter((item) => `${item.name} ${item.meta}`.toLocaleLowerCase().includes(keyword));
  }, [deferredQuery, items]);

  const visibleItems = filtered.slice(0, 40);

  return (
    <section style={{ display: 'grid', gap: 14 }}>
      <div>
        <label htmlFor={`search-${kind}`} style={{ display: 'block', marginBottom: 6, fontWeight: 650 }}>搜索{kind}</label>
        <input
          id={`search-${kind}`}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={kind === '商品' ? '试试“键盘”或“数码”' : '试试“林小满”或“前端”'}
          style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', border: '1px solid #94a3b8', borderRadius: 8 }}
        />
      </div>
      <div role="status" aria-live="polite" style={{ color: '#475569', fontSize: 14 }}>
        {isStale ? '输入已更新，正在准备新的筛选结果…' : `找到 ${filtered.length} 条，当前显示前 ${visibleItems.length} 条。`}
      </div>
      <div aria-busy={isStale} style={{ opacity: isStale ? 0.65 : 1 }}>
        {visibleItems.length === 0 ? (
          <p style={{ margin: 0, padding: 16, border: '1px dashed #94a3b8', borderRadius: 10 }}>没有匹配结果，请换个关键词。</p>
        ) : (
          <ul style={{ display: 'grid', gap: 8, margin: 0, padding: 0, listStyle: 'none', maxHeight: 330, overflow: 'auto' }}>
            {visibleItems.map((item) => (
              <li key={item.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px' }}>
                <strong>{item.name}</strong>
                <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 13 }}>{item.meta}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const TABS: { id: TabId; label: string; panelId: string }[] = [
  { id: 'products', label: '商品搜索', panelId: 'search-panel-products' },
  { id: 'users', label: '用户搜索', panelId: 'search-panel-users' },
];

export function ConcurrentSearchDemo() {
  const [activeTab, setActiveTab] = useState<TabId>('products');

  function selectTab(nextTab: TabId) {
    startTransition(() => setActiveTab(nextTab));
  }

  function handleTabKeys(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = TABS.findIndex((tab) => tab.id === activeTab);
    let nextIndex: number | undefined;

    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;
    if (nextIndex === undefined) return;

    event.preventDefault();
    selectTab(TABS[nextIndex].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
  }

  return (
    <div className="concurrent-search-demo" style={{ display: 'grid', gap: 16 }}>
      <section className="panel" aria-label="并发搜索说明">
        <p style={{ margin: 0, lineHeight: 1.75 }}>
          输入值使用紧急更新，立即显示；筛选使用 <code>useDeferredValue</code> 延后。
          标签切换由 <code>startTransition</code> 处理。两个搜索面板始终由 <code>Activity</code> 挂载，
          隐藏时保留输入状态，并清理隐藏面板的 Effect。
        </p>
      </section>

      <div>
        <div role="tablist" aria-label="搜索分类" onKeyDown={handleTabKeys} style={{ display: 'flex', gap: 8, borderBottom: '1px solid #cbd5e1', paddingBottom: 10 }}>
          {TABS.map((tab) => (
            <button
              className="button button-secondary"
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-controls={tab.panelId}
              aria-selected={activeTab === tab.id}
              tabIndex={activeTab === tab.id ? 0 : -1}
              key={tab.id}
              onClick={() => selectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Activity mode={activeTab === 'products' ? 'visible' : 'hidden'}>
          <div className="panel" id="search-panel-products" role="tabpanel" aria-labelledby="tab-products" style={{ marginTop: 12 }}>
            <SearchPanel kind="商品" items={PRODUCTS} />
          </div>
        </Activity>
        <Activity mode={activeTab === 'users' ? 'visible' : 'hidden'}>
          <div className="panel" id="search-panel-users" role="tabpanel" aria-labelledby="tab-users" style={{ marginTop: 12 }}>
            <SearchPanel kind="用户" items={USERS} />
          </div>
        </Activity>
      </div>
    </div>
  );
}
