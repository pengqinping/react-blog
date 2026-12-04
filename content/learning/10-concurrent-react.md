---
title: "并发 React：Transition、Deferred 与 Activity"
slug: "10-concurrent-react"
order: 10
level: 高级
summary: "紧急更新与非紧急更新怎么划分，startTransition 标记的是什么"
demo: demos/demo-concurrent-search.html
demoTitle: "并发搜索与 Activity"
---

你会学到：

- 紧急更新与非紧急更新怎么划分，`startTransition` 标记的是什么
- `useDeferredValue` 为什么不是 debounce，也不是请求缓存
- 并发时间线里 render 可以被放弃，commit 为什么必须一致
- `Activity` 如何保留本地状态与 DOM，又清理副作用

## 先看看你要做出来的东西

一个文档搜索页加一个带草稿的标签页：

| 操作 | 界面表现 |
| --- | --- |
| 快速输入 `r` → `re` → `react` | 输入框始终跟手 |
| 新结果尚未准备好 | 旧结果保留，并标记 `aria-busy` |
| 切到“概览”再切回“联系草稿” | 草稿文字和 DOM 仍在，Effect 断开又重连 |
| 关闭标签页所在的路由 | 组件真正卸载，状态释放 |

“并发”不意味着组件同时运行，也不意味着更新自动变成多线程任务。React 19.2.0 的并发能力主要指：**渲染阶段的工作可以暂停、放弃并重新开始，紧急更新可以优先于非紧急更新；提交阶段把已准备好的结果协调地写入 DOM**。

前一篇解决“怎样少工作”，本篇解决“哪些工作可以等”。并发特性不会让昂贵排序瞬间完成，也不会把同步长任务变成异步；它管理的是 React 调度的更新。若一次排序函数连续占用主线程几十毫秒，React 无法在函数执行到一半时接管它。

## 第 1 步：区分紧急与非紧急更新

输入框内容、光标位置、按钮反馈通常属于紧急更新；根据筛选条件重建大型列表、切换复杂标签页通常可以稍后完成。`useDeferredValue` 适合拥有一个值、但无法直接控制来源 setter 的情况，例如结果依赖 props。

```tsx
import { memo, useDeferredValue, useState } from 'react';

const DOCUMENTS = [
  { id: 'r', title: 'React 渲染模型', tags: ['React', '基础'] },
  { id: 'h', title: 'Hooks 与状态', tags: ['React', 'Hooks'] },
  { id: 'a', title: '可访问性实践', tags: ['A11y', '质量'] },
  { id: 't', title: '并发 Transition', tags: ['React', '性能'] },
];

const Results = memo(function Results({ query }: { query: string }) {
  const keyword = query.trim().toLocaleLowerCase();
  const matches = keyword === ''
    ? DOCUMENTS
    : DOCUMENTS.filter(item => item.title.toLocaleLowerCase().includes(keyword));

  return (
    <section aria-label="搜索结果">
      <p>{keyword ? `“${query}”的结果` : '全部文档'}：{matches.length} 条</p>
      <ul>
        {matches.map(item => <li key={item.id}>{item.title}</li>)}
      </ul>
    </section>
  );
});

export function ConcurrentSearch() {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const isStale = query !== deferredQuery;

  return (
    <>
      <label>
        搜索文档
        <input value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <div aria-busy={isStale} style={{ opacity: isStale ? 0.65 : 1 }}>
        <Results query={deferredQuery} />
      </div>
    </>
  );
}
```

输入框使用 `query`，结果区使用 `deferredQuery`。新输入到来时，React 先用旧 deferred 值完成紧急渲染；因为 `Results` 被 `memo` 包裹且 props 没变，它可以跳过。随后 React 在后台尝试新结果，下一次输入能够中断这次尝试。旧内容可能短暂保留，因此用 `aria-busy` 和视觉差异表达“它还不是最新结果”。

`useDeferredValue` 不是 debounce：没有固定毫秒数，而是根据设备与 React 空闲情况尽快追赶。它也不自动减少网络请求；请求防抖、取消和缓存必须独立设计。传渲染中临时创建的对象会不断制造新引用，反而引发额外后台更新。

## 第 2 步：用 Transition 表达“可以等待”

如果可以直接控制状态，`startTransition` 或 `useTransition` 更直观。下面把筛选选择标记为非紧急更新，昂贵的分组与列表映射留给渲染阶段，使它们能够被后续输入打断。`isPending` 只负责提示，不应让整个页面失去操作能力。

```tsx
import { useState, useTransition } from 'react';

type Filter = '全部' | '未完成';
type Task = { id: string; title: string; done: boolean };

const initialTasks: Task[] = Array.from({ length: 800 }, (_, index) => ({
  id: `task-${index}`,
  title: `任务 ${index + 1}`,
  done: index % 3 === 0,
}));

export function TaskBoard() {
  const [tasks] = useState(initialTasks);
  const [filter, setFilter] = useState<Filter>('全部');
  const [isPending, startTransition] = useTransition();

  function selectFilter(next: Filter) {
    startTransition(() => setFilter(next));
  }

  return (
    <>
      <div role="group" aria-label="筛选任务">
        {(['全部', '未完成'] as const).map(value => (
          <button key={value} aria-pressed={filter === value} onClick={() => selectFilter(value)}>
            {value}
          </button>
        ))}
      </div>
      <View tasks={tasks} filter={filter} isPending={isPending} />
    </>
  );
}

function View({ tasks, filter, isPending }: {
  tasks: Task[];
  filter: Filter;
  isPending: boolean;
}) {
  const visible = tasks.filter(task => filter === '全部' || !task.done);
  return (
    <>
      <p role="status">{isPending ? '正在更新列表…' : `共 ${visible.length} 项`}</p>
      <ul>{visible.map(task => <li key={task.id}>{task.title}</li>)}</ul>
    </>
  );
}
```

`startTransition` 只标记该 action 同步安排的状态更新；action 本身立即执行，不是定时器。Transition 保持当前 UI 可交互，并在后台提交新视图；它不会冻结所有后续状态。输入框的受控值更新不应放进 Transition，否则字符可能滞后。若 action 中 `await` 后才设置状态，需要再次用 `startTransition` 包裹 await 之后的更新；不要误以为 async 函数曾进入 Transition，后续所有异步回调就自动获得同样优先级。

Transition 与 `useDeferredValue` 有重叠，但选择依据不同：**能控制 setter，用 Transition；只有外部值，用 deferred value**。两者都不替代 Suspense。对于通过 `use` 读取 Promise 的数据源，deferred 更新 suspend 时可以继续显示旧内容，而不是立刻用 fallback 替换它；普通 Effect 中的请求不会自动获得这种呈现行为。

## 第 3 步：从一次点击看懂并发时间线

可以把一次并发更新理解为“准备两套界面，但只提交一套”。假设用户点击“未完成”，React 开始用旧列表渲染新筛选结果；渲染到一半，用户又在搜索框输入字母，紧急输入先完成。React 会放弃尚未提交的筛选工作，处理输入，再根据最新状态重新准备筛选结果。用户不会看到半列新卡片配半列旧卡片，因为未提交的渲染结果不会直接写进 DOM。

这也解释了为什么 render 必须保持纯净。被放弃的 render 不会产生对应的 commit，却可能已经执行过组件函数。若在 render 中发请求、修改全局变量或写 localStorage，那些副作用无法靠“放弃 Fiber”撤回。请求、日志和持久化应放在事件、Effect 或明确的数据层，并能够处理重复与取消。

Transition 保留旧界面并不是把旧 DOM 复制了一份永久快照，而是新结果准备好前继续呈现已提交内容。已有 Suspense 边界决定哪一块能独立等待，局部 pending 提示决定用户如何理解这段过渡。边界太大，一次等待会遮住无关区域；边界太碎，又会频繁闪烁。应根据功能独立性设置边界，而不是按组件数量机械切分。

验证并发行为时，只看最终列表会漏掉问题。录制整个操作，观察输入事件之后是否立刻出现紧急提交、Transition 是否被后续输入重启、Components 轨道是否有重复工作。再故意让昂贵组件运行更久，确认旧界面仍能响应。实验结束后应移除人为负载，并把关键路径固化成测试。

## 第 4 步：Activity 隐藏界面，不丢弃状态

React 19.2 正式提供 `<Activity>`，支持 `visible` 与 `hidden` 两种模式。条件渲染会在隐藏时卸载组件，本地 state、DOM 内部状态随之消失。Activity 则通过 `display: none` 隐藏 DOM，保存组件状态和 DOM，同时销毁子树的 Effects；重新可见时恢复状态并重建 Effects。

```tsx
import { Activity, useEffect, useState } from 'react';

type Tab = 'overview' | 'contact';

function DraftPanel() {
  const [draft, setDraft] = useState('');

  useEffect(() => {
    console.log('草稿面板的 Effect 已连接');
    return () => console.log('草稿面板的 Effect 已断开');
  }, []);

  return (
    <section aria-label="联系草稿">
      <label>留言<textarea value={draft} onChange={e => setDraft(e.target.value)} /></label>
      <p>已输入 {draft.length} 个字符</p>
    </section>
  );
}

export function WorkspaceTabs() {
  const [active, setActive] = useState<Tab>('overview');

  return (
    <>
      <div role="tablist" aria-label="工作区页面">
        <button role="tab" aria-selected={active === 'overview'} onClick={() => setActive('overview')}>概览</button>
        <button role="tab" aria-selected={active === 'contact'} onClick={() => setActive('contact')}>联系草稿</button>
      </div>
      <Activity mode={active === 'overview' ? 'visible' : 'hidden'}>
        <section aria-label="概览"><h2>项目概览</h2></section>
      </Activity>
      <Activity mode={active === 'contact' ? 'visible' : 'hidden'}>
        <DraftPanel />
      </Activity>
    </>
  );
}
```

在草稿框输入后切到概览，再切回来：文字仍在，DOM 节点也被保留；切换期间 Effect 的 setup/cleanup 日志会成对出现。示例用 `tablist` 只是说明可见状态，完整的可访问标签页还应补键盘方向键、`aria-controls` 与 `id` 关联，不能只靠鼠标测试。

> **注意**
> 从 Effect 角度看，hidden 应被当作 unmounted：订阅、计时器、媒体播放、第三方实例都应清理。DOM 本身没有销毁，浏览器原生行为可能继续，例如视频会继续播放。Activity 也不提供持久化，刷新后本地状态不会恢复。预渲染时，只有通过 Suspense 数据源读取的数据（例如用 `use` 读 Promise）才会随预渲染启动；Activity 不会发现 Effect 里发出的请求。

隐藏一棵巨大组件树会保存 Fiber、state 和 DOM，占用内存；如果用户几乎不会回来，条件卸载更合适。Activity 隐藏的子树并非完全停止：props 变化时仍可能以低优先级重新渲染，因此 hidden 不等于零成本。

## 第 5 步：并发不改变请求的所有权

输入更新可以被打断，但已经发出的 Promise 不会因 React 放弃某次渲染而自动取消。数据层必须支持 `AbortSignal` 或等价机制，并忽略过期响应。建议把“当前请求序号”放在请求 Hook 中，每次查询递增；清理时中止请求并递增序号，响应落地时只有序号仍等于当前值才写入 state。不要依赖“最后一次 Promise 通常最后完成”的偶然顺序。这与 Effect 清理、路由切换、快速 tab 切换都有关。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| Transition 能让同步长循环可中断 | React 只能中断组件渲染之间的工作，不能拆开正在执行的原生函数 |
| deferred value 会固定延迟 300ms | 没有固定延迟；它按调度尽快追赶 |
| Activity hidden 后请求和视频一定停止 | Effects 会清理，请求要响应取消；原生 DOM 行为不保证自动停止 |
| 把所有 tab 永久 hidden 最省内存 | 它保留 DOM 和状态，只有频繁返回的页面才值得 |
| 并发就是竞态保护 | 过期响应仍要由数据层识别和丢弃 |

## 配套实验：搜索与 Activity 对照

打开 [并发搜索 Demo](../examples/ConcurrentSearchDemo.tsx)，输入 `r`，等待结果后快速改成 `re`，再改成 `react`。观察输入框是否持续跟手、旧结果是否保留、`isStale` 提示何时结束。再用 Chrome Performance 录制，比较普通更新与 deferred 更新的 Scheduler Blocking/Transition 轨道。把示例中的同步过滤暂时替换成较大的内存数据，验证打断行为；完成后恢复小数据，避免把实验负载写进正式页面。

另做 Activity 对照实验：同一个草稿组件分别用条件渲染和 Activity，切换三次，记录文本是否保留、Effect 日志、DOM 节点身份。最后删除 Effect 清理，在 StrictMode 下观察资源重复连接，再补回清理。

## 小挑战

### 挑战 1：改成 startTransition 版本

把搜索示例改成 `startTransition` 版本，比较它与 deferred value 的代码入口和状态归属。

<details>
<summary>参考思路</summary>

能直接控制 `setQuery` 时用 `startTransition(() => setQuery(next))` 标记结果更新；但要保证输入框的紧急显示不被标记，否则打字会滞后。deferred value 更适合结果值来自 props 的场景。

</details>

### 挑战 2：证明旧响应不覆盖新结果

给搜索数据层加入请求序号与 `AbortController`，模拟先发后到的旧响应。

<details>
<summary>参考思路</summary>

每次查询递增序号，Effect 清理时 abort 并记录当前序号失效；Promise resolve 后只有序号仍有效才 setState。即使 mock 不响应 signal，序号检查仍能挡住旧结果。

</details>

### 挑战 3：写下三条选择规则

分别给出“条件卸载、Activity、deferred value”的选择规则和项目实例。

<details>
<summary>参考思路</summary>

几乎不会返回、或含敏感数据的页面用条件卸载；高频切换且草稿昂贵的编辑页用 Activity；输入必须跟手而结果可以稍后时用 deferred value。三条规则可以叠加，但各自解决不同问题。

</details>

## 自测题

1. React 可以在一个组件函数执行期间随时打断它吗？
2. 为什么 deferred 搜索常把昂贵结果组件包在 `memo` 中？
3. Transition action 的 `await` 之后 `setState` 会始终保持 Transition 吗？
4. Activity hidden 时，本地 state、Effects 和 DOM 分别怎样？
5. 为什么 Activity 预渲染不会自动触发 Effect 中的请求？

<details>
<summary>查看答案</summary>

1. 不可以；React 在可中断的渲染工作中让出，但不能拆分已经占用主线程的单次 JavaScript 调用。
2. 紧急更新时 deferred 值仍是旧值，`memo` 让结果树跳过，后台更新再处理新值。
3. 不会；await 之后的 `setState` 目前需要再次放进 `startTransition`。
4. state 与 DOM 保留，Effects 被清理，重新可见时 Effects 重建。
5. hidden 不挂载 Effects，Activity 只识别会触发 Suspense 的数据读取，不分析 Effect 中的请求。

</details>

## 官方参考

- [startTransition](https://react.dev/reference/react/startTransition)
- [useDeferredValue](https://react.dev/reference/react/useDeferredValue)
- [Activity](https://react.dev/reference/react/Activity)
- [useTransition](https://react.dev/reference/react/useTransition)
- [React 19.2 发布说明](https://react.dev/blog/2025/10/01/react-19-2)

## 小结

并发管理的是 React 调度的更新，不是让同步算法变快。紧急输入先提交，非紧急结果可被打断重做；未提交的 render 副作用无法撤回，所以 render 必须纯净。Activity 保留状态与 DOM 但清理 Effects，请求竞态仍需数据层负责。

上一篇 [性能优化](09-performance.html) 讲怎样少工作。下一篇 [测试与质量](11-testing-quality.html) 把这些行为变成可重复验证的测试。
