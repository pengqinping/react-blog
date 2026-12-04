---
title: "Hooks 深入：依赖、闭包、引用与副作用"
slug: "05-hooks-deeply"
order: 5
level: 进阶
summary: "为什么 Effect 是“同步过程”，而不是挂载/更新/卸载的生命周期别名"
demo: demos/demo-hook-lab.html
demoTitle: "Hooks 与 Effect Event"
---

你会学到：

- 为什么 Effect 是“同步过程”，而不是挂载/更新/卸载的生命周期别名
- 陈旧闭包怎么产生，函数式更新、ref 和 `useEffectEvent` 各解决哪一类问题
- `ref` 适合保存什么，为什么改 `ref.current` 不会触发渲染
- `memo`、`useMemo`、`useCallback` 的适用边界与成本

## 先看看你要做出来的东西

一个每秒自增的计数器，可以调整步长、归零、停止定时器。关键行为是：**改变步长不会重建定时器，但下一次 tick 会按新步长计算**。

| 操作 | 结果 |
| --- | --- |
| 初始步长 1，等待 2 秒 | 当前值从 0 变为 2 |
| 步长调到 5，再等 1 秒 | 当前值加 5，定时器没有重启 |
| 归零 | 当前值变 0，定时器继续 |
| 停止 | 定时器被清除，不再变化 |

完整代码在第 1 步末尾。核心观点是：**渲染负责计算界面，Effect 负责让界面与外部系统保持同步**。

![Effect 提交与清理示意图](../diagrams/effect-commit.svg)

## 第 1 步：从陈旧闭包开始

最直觉的定时器写法是：

```tsx
useEffect(() => {
  const id = window.setInterval(() => {
    setCount(count + 1);
  }, 1000);
  return () => window.clearInterval(id);
}, []);
```

界面永远停在 `1`。因为 Effect 只运行一次，回调里的 `count` 是第一次 render 的快照 `0`；每秒执行的都是 `setCount(0 + 1)`。

先换成函数式更新：

```tsx
setCount(current => current + 1);
```

这样计数能正确增长。但如果要加一个可变的 `step`，写成 `setCount(current => current + step)` 又会遇到新问题：`step` 是 Effect 创建时读到的旧值，调整步长不会生效。把 `step` 放进依赖数组会让定时器每秒重建，虽然值对了，但同步过程被无谓打断。

React 19.2 的 `useEffectEvent` 正好处理这种情况：

```tsx
import { useEffect, useEffectEvent, useRef, useState } from 'react';

export default function LatestTick() {
  const [count, setCount] = useState(0);
  const [step, setStep] = useState(1);
  const timerRef = useRef<number | null>(null);

  const onTick = useEffectEvent(() => {
    setCount(value => value + step);
  });

  useEffect(() => {
    timerRef.current = window.setInterval(onTick, 1000);
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, []);

  return (
    <section>
      <p>当前值：{count}，每秒增加：{step}</p>
      <button onClick={() => setStep(value => value + 1)}>增加步长</button>
      <button onClick={() => setCount(0)}>归零</button>
      <button onClick={() => {
        if (timerRef.current !== null) window.clearInterval(timerRef.current);
        timerRef.current = null;
      }}>停止定时器</button>
    </section>
  );
}
```

`step` 改变时，`onTick` 读取最新提交值，但 interval 不重建。`timerRef` 保存浏览器返回的计时器句柄，供按钮和清理函数 imperative 地停止它。

> **注意：`useEffectEvent` 的五条边界**
> 1. Hook 本身在组件或自定义 Hook 顶层调用，不能放进循环、条件或事件处理器。
> 2. 返回函数只能从同组件的 Effect、`useLayoutEffect`、`useInsertionEffect` 或其他 Effect Event 中调用。
> 3. 不能在渲染时调用，不能作为普通点击回调，也不能传给子组件。
> 4. **不能进入依赖数组**；它的函数身份每次渲染都会变化，列入依赖会让 Effect 每次提交都重跑。
> 5. 不能隐藏真正的依赖。`roomId` 决定连接谁，就必须让 Effect 重连；只有“连接后是否显示通知”这类不应重连的逻辑才放进 Effect Event。

判断方法：这个值改变时，我应该重新执行同步吗？“应该”就保留为依赖；“不应该，只希望回调下次读到新值”才考虑 Effect Event。它不是 `useCallback` 的替代品，也不是关闭 exhaustive-deps 的优雅写法。参见 [useEffectEvent 官方参考](https://react.dev/reference/react/useEffectEvent)。

## 第 2 步：把 Effect 看成同步过程

组件渲染并提交后，如果依赖与上次不同，React 会先用旧值执行清理，再用新值执行 setup。依赖通过 `Object.is` 比较，因此每次渲染新建的对象或函数通常都是“不同”的。省略依赖数组表示每次提交后运行；`[]` 表示不随组件内的响应式值重新运行，但开发环境 Strict Mode 仍会额外执行一次 setup → cleanup → setup。

清理不是“组件死亡时才发生”。房间号变化时，旧连接必须先断开；搜索词变化时，旧请求必须先标记为过期。一个可靠的 Effect 应能承受任意次数的 setup/cleanup，而不是只按挂载、更新、卸载三个生命周期名称思考。

setup 添加监听，cleanup 就移除同一个监听；setup 创建请求，cleanup 就取消该请求；只清空局部变量而不停止外部过程，Strict Mode 下会出现两个定时器或两个连接。清理中通常不应再 setState，因为组件可能正在卸载，而且旧资源的收尾不应触发新界面工作。

依赖数组不是性能开关，而是同步协议。setup 与 cleanup 读取的 props、state，以及组件内声明的函数，都是响应式值，必须按规则列入依赖。常量、模块级函数和 ref 对象本身不需要列入；通过 ref 读取的可变内容也不能靠 `[ref]` 获得更新通知。

## 第 3 步：ref 是可变的非渲染盒子

`useRef` 保存跨渲染的可变值，但修改 `ref.current` 不会触发界面更新。它适合 DOM 节点、计时器句柄、订阅实例、请求序号等 imperative 数据。表单输入值、是否展开、当前选中项只要影响 JSX，就应使用 state 或从 props 派生。

```tsx
import { useEffect, useRef, useState } from 'react';

export default function FocusSearch() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <form onSubmit={event => event.preventDefault()}>
      <label>
        搜索课程：
        <input
          ref={inputRef}
          value={query}
          onChange={event => setQuery(event.currentTarget.value)}
        />
      </label>
      <button type="submit">搜索</button>
    </form>
  );
}
```

焦点是 DOM 命令，不需要进入 React 状态；输入文本是受控状态，需要触发渲染。不要为了“拿到上一次值”随意增加 ref，那常常是在复制状态并制造第二个事实来源。

## 第 4 步：缓存钩子不是性能咒语

`memo` 让组件在 props 浅比较未变时跳过渲染；`useCallback` 缓存函数身份；`useMemo` 缓存计算结果。它们优化的是“重复工作”和“子组件是否因引用变化重渲染”，不会让业务代码自动变快。

```tsx
import { memo, useCallback, useMemo, useState } from 'react';

type Course = { id: string; title: string; score: number };
type RowProps = { course: Course; selected: boolean; onSelect: (id: string) => void };

const Row = memo(function Row({ course, selected, onSelect }: RowProps) {
  return (
    <button onClick={() => onSelect(course.id)}>
      {course.title}：{course.score}{selected ? '（已选）' : ''}
    </button>
  );
});

function rank(items: Course[]) {
  return [...items].sort((a, b) => b.score - a.score);
}

export default function RankedCourses({ items }: { items: Course[] }) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visible = useMemo(
    () => rank(items.filter(item => item.title.includes(query))),
    [items, query],
  );
  const handleSelect = useCallback((id: string) => setSelectedId(id), []);

  return (
    <section>
      <input value={query} onChange={event => setQuery(event.target.value)} />
      {visible.map(course => (
        <Row
          key={course.id}
          course={course}
          selected={course.id === selectedId}
          onSelect={handleSelect}
        />
      ))}
    </section>
  );
}
```

这个组合成立，是因为排序确实昂贵、`items` 引用稳定、行组件被 `memo` 包裹，且选择函数需要稳定身份。若 `items` 每次都由父组件新建，`useMemo` 仍会重算；小列表直接 `sort` 通常更清晰。先用 React DevTools Profiler 找到昂贵渲染，再决定优化，不要把“所有计算都 `useMemo`”当作规范。

## 按提交时序排错

遇到“Effect 执行两次”或“订阅频繁重建”，先不要调整依赖碰运气。给 setup 与 cleanup 添加带关键字的临时日志，记录本次读取的房间号、查询词或配置版本，再依次触发无关 state、真实依赖变化和卸载。确认清理是否真的释放了旧资源后，删除诊断日志。

接着区分两类问题：

- **Effect 每次提交都运行**：常见原因是对象、数组或函数在渲染中重新创建，依赖身份不断变化。把只用于 Effect 的配置移到 setup 内，或拆成字符串、数字等原始字段，通常比一律 `useMemo` 更清楚。
- **Effect 不再运行**：常见原因是把响应式值藏进 ref，或漏掉真正决定同步对象的字段。ref 可以让回调读取新值，却不会主动通知 React 重新同步。

最后检查执行时机。`useEffect` 通常在浏览器绘制后运行，适合大多数外部同步；若测量、定位或动画初始化会造成可见闪烁，再评估 `useLayoutEffect`。`useEffectEvent` 不改变绘制时机，也不能替代 `useLayoutEffect`。参见 [useEffect 官方参考](https://react.dev/reference/react/useEffect)。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| `[]` 保证 setup 只执行一次 | 开发 Strict Mode 仍会额外执行 setup → cleanup → setup |
| 修改 `ref.current` 会刷新界面 | 不会；需要更新界面时用 state |
| 把函数放进依赖就能解决陈旧闭包 | 可能让定时器/订阅反复重建；先用函数式更新，再考虑 ref 或 Effect Event |
| `useEffectEvent` 可以替代 `useCallback` | 不能；它只用于 Effect 内的非响应式逻辑，且不能进入依赖 |
| 所有回调都应该 `useCallback` | 只有被 memo 化子组件使用、作为 Hook 依赖或确有身份语义时才有价值 |

## 配套实验：Hook 实验台

打开 [Hook 实验台](../examples/HookLabDemo.tsx)，按下面顺序操作：

1. 把步长从 1 调到 5，观察定时器没有重置，但下一次 tick 按新步长计算。
2. 切换 Strict Mode，记录开发环境额外的清理与 setup。
3. 点击“停止”后改变步长，确认没有残留回调。
4. 在搜索框输入，比较 ref 焦点与受控输入的不同职责。

## 小挑战

### 挑战 1：窗口尺寸订阅

编写一个订阅窗口尺寸 Effect：窗口变化时重建订阅，主题变化时只让回调读取新主题。验收标准：调整窗口触发更新，切换主题不重建订阅。

<details>
<summary>参考思路</summary>

`resize` 监听器的创建与移除放在同一个 Effect 中，依赖数组不响应主题；读取主题的回调用 `useEffectEvent` 包起来，在事件里读取最新值。

</details>

### 挑战 2：让陈旧闭包重现

把 `LatestTick` 的 `onTick` 改为直接读取 `step` 的普通闭包并加入依赖。验收标准：能解释为什么定时器节奏和计数结果都受影响。

<details>
<summary>参考答案</summary>

`step` 进入依赖后，每次调整步长都会清理旧 interval 并创建新 interval，计时节奏被重置；若只用旧闭包而不进依赖，`step` 会永远停在初始值。Effect Event 让回调读取最新值，同时保持同步过程稳定。

</details>

### 挑战 3：用 Profiler 对照缓存

用 20 项数据的列表比较“直接排序”和“`useMemo` + `memo`”。验收标准：记录 Profiler 中真正的耗时来源，而不是凭渲染次数下结论。

<details>
<summary>参考思路</summary>

先在小列表上确认缓存通常没有可见收益；再把排序制造为昂贵计算、让 `items` 引用稳定，观察 `useMemo` 避免的重复工作。若父组件每次新建 `items`，先稳定数据来源。

</details>

## 自测题

1. `[]` 能保证 setup 只执行一次吗？
2. `ref.current` 变化会触发渲染吗？
3. `useEffectEvent` 可以接收最新值，为什么不能放进依赖？
4. 所有回调都应该 `useCallback` 吗？
5. 对象每次渲染都新建，`useMemo` 能拯救性能吗？

<details>
<summary>查看答案</summary>

1. 不能。它只表示不随组件响应式值重跑；开发 Strict Mode 会额外执行一次 setup/cleanup。
2. 不会。需要更新界面时使用 state，ref 只保存不直接决定画面的可变信息。
3. 它专用于 Effect 内的事件逻辑，身份被设计为每次渲染变化；列入依赖既错误又会持续重跑 Effect。
4. 不应该。只有函数被 memo 化子组件使用、作为其他 Hook 依赖或确有身份语义时，缓存才有明确价值。
5. 不能从根本上解决。依赖仍变化，计算仍执行；应稳定数据来源、减少无效渲染或调整组件边界。

</details>

## 小结

Hooks 的难点不在 API 数量，而在判断“这段代码该在哪一次提交运行、读哪一份值”。渲染里计算界面，Effect 同步外部系统，setup 与 cleanup 成对，ref 只放不参与渲染的可变数据。缓存钩子最后登场，而且要有 Profiler 证据。

上一篇 [状态、事件与受控表单](04-state-events-forms.html) 建立了事件与快照的基础。下一篇 [状态架构：放在哪，如何流转](06-state-architecture.html) 讨论更大范围的状态归属与数据流。
