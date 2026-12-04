---
title: "性能优化：先测量，再减少工作"
slug: "09-performance"
order: 9
level: 高级
summary: "怎样建立可复现的性能基线，并读懂 Profiler 与 Chrome Performance"
demo: demos/demo-performance.html
demoTitle: "性能对照实验室"
---

你会学到：

- 怎样建立可复现的性能基线，并读懂 Profiler 与 Chrome Performance
- `memo` 什么时候真的有效，为什么 Context 会绕过它
- 长列表为什么要先减少 DOM，再谈缓存
- `useDeferredValue` 与 `startTransition` 各自适合什么入口

## 先看看你要做出来的东西

目标不是“让所有组件都变快”，而是一个具体任务：**输入关键词时，2000 条结果保持可滚动，筛选按钮可点击**。完成后你应能拿出一张这样的对照表：

| 版本 | 输入到绘制（中位数） | Profiler `actualDuration` | 长任务次数 |
| --- | --- | --- | --- |
| 基线 | 待测 | 待测 | 待测 |
| 拆分输入状态后 | 待测 | 待测 | 待测 |
| 稳定 props + 行级 memo 后 | 待测 | 待测 | 待测 |
| 加 deferred value 后 | 待测 | 待测 | 待测 |

性能优化不是给组件贴尽可能多的缓存标签，而是回答三个问题：用户抱怨的是什么操作，这段时间里谁在工作，怎样用同一组数据证明工作变少了。本文以 React 19.2.0 为基准。

先区分几个时间：输入到下一次绘制体现交互响应；渲染是 React 调用组件并生成元素；提交是更新 DOM，随后还有布局、绘制和 Effect。React Profiler 主要测量提交的渲染成本，不包含全部浏览器工作。用户感知快慢也不只由 React 决定：昂贵布局、大图或同步 JSON 解析都能让页面卡顿。

## 第 1 步：建立基线

固定设备、浏览器版本、数据量、网络节流和构建模式。记录五轮操作的关键延迟、长任务次数、绘制帧和 React 提交耗时。样本少时看中位数，同时保留最慢一次；不要把开发模式下的绝对数值当成上线成绩。

`<Profiler>` 可以包住整个应用，也可以局部包住搜索区。`onRender` 在相关子树提交后收到 `id`、`phase`、`actualDuration`、`baseDuration`、`startTime` 和 `commitTime`。

```tsx
import { Profiler, type ReactNode } from 'react';

type RenderInfo = {
  id: string;
  phase: 'mount' | 'update' | 'nested-update';
  actualDuration: number;
  baseDuration: number;
  startTime: number;
  commitTime: number;
};

function recordRender(info: RenderInfo) {
  console.table([{
    区域: info.id,
    阶段: info.phase,
    实际毫秒: info.actualDuration.toFixed(2),
    无缓存估算: info.baseDuration.toFixed(2),
  }]);
}

export function SearchShell({ children }: { children: ReactNode }) {
  return <Profiler id="SearchShell" onRender={recordRender}>{children}</Profiler>;
}
```

`actualDuration` 是本次更新实际渲染耗时；`baseDuration` 是整棵子树不做缓存时的估算。两者差值能帮助判断缓存是否有效，但 `baseDuration` 不是硬指标，也不等于浏览器绘制时间。Profiler 本身有开销，生产构建默认关闭；需要生产级剖析时应构建专门的 profiling 版本。

打开 Chrome DevTools 的 Performance 面板录制一次完整操作：先看主线程是否有长任务，再沿调用栈找到具体函数，同时查看 Network、Rendering 和 GPU。若主线程空闲但结果迟迟不出现，问题可能在请求、图片解码或布局，不在组件 render。不要只盯着最宽的函数条——父组件包含所有子工作时间，真正热点可能是调用链末端的排序、格式化或同步计算。

React 19.2 的 Performance Tracks 把 React 事件放进同一条浏览器时间线：

- 开发构建默认启用，Chrome 录制后通常自动出现。
- Scheduler 轨道按 Blocking、Transition、Suspense、Idle 展示优先级，并显示 Update、Render、Commit 和 Remaining Effects。
- Components 轨道用火焰图展示组件渲染及 Effect 耗时；开发构建点击渲染项还能查看变化的 props。
- profiling 构建默认只启用 Scheduler；Components 需要 `<Profiler>` 子树或 React DevTools 扩展。普通生产构建默认没有这些插桩，不要把“没有轨道”误判为 React 没工作。

一次有意义的录制应包含：点击“开始录制”，执行三次相同输入，停止，圈出输入到下一次绘制，再找到对应提交。若发现 Effect 中更新状态形成 Cascade，应优先修数据流，而不是给 Cascade 的每一层加 `memo`。

## 第 2 步：让 `memo` 有命中机会

默认情况下，父组件重渲染会调用子组件。React 仍会比较真实 DOM 变化，但“生成元素、执行组件函数”的工作已经发生。`memo` 在 props 与上次浅比较相同、且组件自身状态与所读 Context 未变化时，允许跳过子组件渲染；它是性能提示，不是“绝不渲染”的语义保证。

```tsx
import { memo, useState } from 'react';

type RowProps = {
  id: string;
  title: string;
  selected: boolean;
  onSelect: (id: string) => void;
};

const Row = memo(function Row({ id, title, selected, onSelect }: RowProps) {
  return (
    <li>
      <button aria-pressed={selected} onClick={() => onSelect(id)}>{title}</button>
    </li>
  );
});

export function Rows({ items }: { items: Array<{ id: string; title: string }> }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <ul>
      {items.map(item => (
        <Row
          key={item.id}
          {...item}
          selected={item.id === selectedId}
          onSelect={setSelectedId}
        />
      ))}
    </ul>
  );
}
```

选择 ID 只改变两行的 `selected`，其他行 props 保持稳定。反过来，若写 `onSelect={id => setSelectedId(id)}`，每个函数引用都不同，所有 `memo` 行都会重新渲染。更简单的设计是直接传稳定的 `setSelectedId`；只有复杂回调确实需要稳定引用时，才考虑 `useCallback`。

`memo` 默认逐项用 `Object.is`，不会深比较对象。数组、对象和函数的新引用都会破坏命中。最小化 props 往往比堆 `useMemo` 更好：传 `id`、`title`，而不是每次重建的 `{ item }`；传布尔值，而不是整个频繁变化的对象。自定义比较函数必须覆盖所有影响输出与行为的 props，尤其不能漏掉会捕获新状态的函数；深比较还可能比重新渲染更贵，应实测。

## 第 3 步：Context 是另一条更新通道

即使组件被 `memo` 包裹，它使用的 Context 值变化时仍会渲染。把主题、通知和鼠标位置塞进同一个大 Context，会让无关订阅者一起更新。拆分 Context，并在订阅组件外层读取值，把少量结果作为 props 传给已缓存的昂贵子树：

```tsx
import { createContext, memo, useContext } from 'react';

const ThemeContext = createContext('light');
const CounterContext = createContext(0);

const Chart = memo(function Chart({ label }: { label: string }) {
  return <div role="img" aria-label={label}>昂贵图表</div>;
});

function ThemePanel() {
  const theme = useContext(ThemeContext);
  return <Chart label={`${theme} 主题图表`} />;
}

function Counter() {
  const count = useContext(CounterContext);
  return <output>计数：{count}</output>;
}

export function Panels({ theme, count }: { theme: string; count: number }) {
  return (
    <ThemeContext value={theme}>
      <CounterContext value={count}>
        <ThemePanel />
        <Counter />
      </CounterContext>
    </ThemeContext>
  );
}
```

计数变化不再经过主题消费者，主题变化也不必重渲染计数器。Provider 的 `value` 也应按需稳定化，但不要为了一个廉价子组件引入复杂缓存。组件不纯、渲染时修改共享数组、Effect 无清理才是 bug；`memo` 不能修复它们。

## 第 4 步：长列表先少做工作

第一道优化不是“全列表 memo”，而是少做工作：

1. 服务端分页、游标分页或“加载更多”，用真实数据量限制 DOM 规模。
2. 可见区域虚拟化，只挂载视口及少量 overscan。固定行高容易实现；可变行高需要测量与缓存。键盘全量导航、查找和打印需要额外设计。
3. 延迟非关键图片，给图片容器稳定尺寸，避免加载后布局抖动。
4. 把筛选、排序和派生统计移出无意义的重复计算，并确认计算复杂度。

虚拟列表不是 React 内置 API。可以引入成熟库，也可以在行高固定时实现一个小窗口；但必须保留可访问语义。不能只渲染可见项，却让屏幕阅读器以为全量数据消失。可提供完整数量的摘要、当前区间和明确的键盘操作说明。

`key` 是列表项的身份，不是性能开关。用数据 ID，不用数组下标，除非列表永不重排、插入或删除。错误 key 会让 React 把旧状态挂到另一项，例如删除第一行后输入框内容串行。key 只需在兄弟节点间唯一，不必全局唯一。

拆分组件则改变工作边界。把输入框放在包含巨型统计图的父组件里，状态仍会共享；把输入框自己的状态留在小组件，或让昂贵图表接收更少、更稳定的 props，才能跳过工作。`children` 组合也很有用：父组件重渲染时，作为 children 传入且未变化的元素可以被复用。先画状态归属和更新方向，再决定拆哪里。

## 第 5 步：让输入优先

如果输入必须立即显示，而结果列表可以短暂落后，`useDeferredValue` 适合“我只有一个值，无法直接控制 setter”的场景。它先以旧 deferred 值渲染，再在后台尝试新值；后台工作可被下一次输入打断。为了让第一次紧急更新跳过昂贵子树，结果组件通常要用 `memo` 包裹。

```tsx
import { memo, useDeferredValue, useState } from 'react';

const Results = memo(function Results({ query }: { query: string }) {
  return <p>正在展示“{query}”的延迟结果</p>;
});

export function SearchBox() {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const stale = query !== deferredQuery;
  return (
    <>
      <label>搜索<input value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div aria-busy={stale} style={{ opacity: stale ? 0.6 : 1 }}>
        <Results query={deferredQuery} />
      </div>
    </>
  );
}
```

`useDeferredValue` 没有固定 debounce 延迟，也不会自动减少请求；它优化的是渲染调度。要少发请求，仍需请求层去重、取消或防抖。传入渲染中新建的对象会造成额外后台渲染，优先传字符串等原始值。

`startTransition` 适合能直接调用 setter 的非紧急更新，例如切换筛选后重建看板视图；`useTransition` 还能提供 `isPending`。不要把受控输入本身的更新放进 Transition，否则打字会滞后。把昂贵工作塞进 `setTimeout` 并不会获得 Transition 语义。

```tsx
import { useState, useTransition } from 'react';

const tasks = Array.from({ length: 300 }, (_, i) => ({ id: i, done: i % 2 === 0 }));

export function FilterBoard() {
  const [filter, setFilter] = useState('全部');
  const [isPending, startTransition] = useTransition();

  function changeFilter(next: string) {
    startTransition(() => setFilter(next));
  }

  return (
    <>
      <div role="group" aria-label="筛选任务">
        {['全部', '未完成'].map(value => (
          <button key={value} aria-pressed={filter === value} onClick={() => changeFilter(value)}>
            {value}
          </button>
        ))}
      </div>
      <p role="status">{isPending ? '正在更新视图…' : `当前：${filter}`}</p>
      <View tasks={tasks} filter={filter} />
    </>
  );
}

function View({ tasks, filter }: {
  tasks: Array<{ id: number; done: boolean }>;
  filter: string;
}) {
  const cards = filter === '未完成' ? tasks.filter(c => !c.done) : tasks;
  return <ul>{cards.map(card => <li key={card.id}>任务 {card.id}</li>)}</ul>;
}
```

这只是调度示例，真实项目仍应虚拟化 300 行。筛选计算放在渲染阶段，而不是塞进 `startTransition` action；action 中的同步函数不会因为外层被标记就自动可中断。Transition 不会让算法本身更快，也不会承诺固定完成时间；它让非紧急渲染不阻塞更重要的输入，并允许连续切换筛选来重启过期工作。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 给所有组件加 `memo` | 廉价组件比较 props 的成本可能高于直接渲染 |
| 重渲染一定慢 | React 生成元素不等于 DOM 全部重排；用 Performance 看实际工作 |
| `useMemo` 能缓存异步请求 | 它只缓存计算结果，不能替代请求缓存 |
| `key` 用 index 更方便 | 动态列表会串状态，应使用稳定业务 ID |
| 后台更新越多越好 | deferred 值会造成短暂旧内容，要标记 `aria-busy` 或降低视觉强调 |

## 配套实验：四个版本对照

在演示中生成 1000 行并连续输入；分别录制原始版本、仅拆分输入状态、稳定 props 加行级 `memo`、再加 deferred value 四个版本。保持数据与输入脚本相同，对比输入到绘制、Profiler 的 `actualDuration` 和 Components 轨道中可见行数。最后只保留收益明确、代码复杂度可接受的改动，写进项目性能笔记。

## 小挑战

### 挑战 1：记录五次提交

给演示增加 Profiler，包住输入框和结果区，记录 `actualDuration / baseDuration` 的五次提交。验收标准：能说明差值代表什么、为什么它不是浏览器绘制时间。

<details>
<summary>参考思路</summary>

用固定输入脚本连续触发五次更新，取中位数；`actualDuration` 主要反映本次提交中 React 渲染子树的工作，`baseDuration` 是无缓存估算，两者都不包含布局、绘制和网络。

</details>

### 挑战 2：故意让 memo 失效

用内联对象和内联函数制造 `memo` 失效，再分别改成原始值 props 和稳定 setter。验收标准：能从 Profiler 中看到命中前后差异。

<details>
<summary>参考答案</summary>

`onSelect={id => setSelectedId(id)}` 每次渲染都是新函数，行组件 props 浅比较失败；直接传 `setSelectedId` 可稳定引用。把 `{ item }` 改为 `id`、`title` 等原始值，避免每次新建对象。

</details>

### 挑战 3：找出非 React 长任务

用 Chrome Performance 找一次不是 React 渲染造成的长任务，写下调用栈与修复方案。

<details>
<summary>参考思路</summary>

常见来源包括同步 JSON 解析、大图解码、昂贵布局或第三方脚本。React Profiler 不会显示这些工作；应在主线程火焰图中定位具体函数，再决定分块、延迟或换实现。

</details>

## 自测题

1. Profiler 的 `actualDuration` 等于用户看到更新所需的总时间吗？
2. 为什么 `memo` 包不住 Context 更新？
3. `useDeferredValue` 会自动防抖网络请求吗？
4. 为什么动态有序列表不能用数组下标作 key？
5. 生产构建中看不到 React Performance Tracks，第一步应检查什么？

<details>
<summary>查看答案</summary>

1. 不等于，它主要测提交时的 React 渲染耗时，不覆盖布局、绘制、网络等全部时间。
2. Context 是独立更新来源，订阅值变化时该消费者仍需渲染。
3. 不会，它只延迟 UI 更新，请求控制要在数据层实现。
4. 重排后索引与实体身份脱节，会造成错误 DOM/状态复用。
5. 当前是否为普通生产构建；需要开发构建或专门的 profiling 构建，再检查 Chrome 是否支持并显示自定义轨道。

</details>

## 官方参考

- [Profiler](https://react.dev/reference/react/Profiler)
- [memo](https://react.dev/reference/react/memo)
- [useDeferredValue](https://react.dev/reference/react/useDeferredValue)
- [startTransition](https://react.dev/reference/react/startTransition)
- [React Performance Tracks](https://react.dev/reference/dev-tools/react-performance-tracks)
- [React 19.2 发布说明](https://react.dev/blog/2025/10/01/react-19-2)

## 小结

先定义具体任务和基线，再用 Profiler 与 Chrome Performance 找到真正的工作来源。`memo` 需要稳定 props，Context 会绕过它；长列表先减少 DOM 再谈缓存。Transition 与 deferred value 管理的是调度优先级，不会让算法本身更快。

上一篇 [路由与项目组织](08-routing-project.html) 把功能接进多页面应用。下一篇 [并发 React](10-concurrent-react.html) 解释“哪些工作可以等”，以及并发边界为什么不能替代减少计算量。
