---
title: "自定义 Hook：把变化隔离成可验证的契约"
slug: "15-custom-hooks"
order: 15
level: 进阶
summary: "什么逻辑值得抽成 Hook，什么逻辑应该是普通函数或组件"
---

你会学到：

- 什么逻辑值得抽成 Hook，什么逻辑应该是普通函数或组件
- 怎样用 requestId 与 AbortController 处理请求竞态和卸载
- 为什么依赖要区分“重新连接”与“读取新值”
- 怎样用 `renderHook` 和可控 Promise 测试 Hook 契约

## 先看看你要做出来的东西

一个用户卡片、一个搜索框和一个成功回调观察器：

| 场景 | 期望行为 |
| --- | --- |
| 切换 `userId` | 旧响应不能覆盖新用户；加载态重新开始 |
| 点击“重新请求” | 发起一次新请求，`refetch` 身份稳定 |
| 快速输入搜索词 | 只有停顿后才产生防抖后的值 |
| 切换 `onSuccess` 函数 | 请求不重连，但回调读到最新实现 |

下面实现一个可复用的请求 Hook 和一个防抖值 Hook，再用一个纯 React 页面演示。请求函数放在模块作用域，避免每次渲染创建新函数导致无限重试。

## 第 1 步：先写契约，再抽 Hook

当两个组件共享“订阅窗口尺寸”“防抖搜索”“请求用户资料”这类有状态逻辑时，复制代码会让依赖、清理和竞态处理逐渐分叉。自定义 Hook 把逻辑复用从 JSX 中分离出来：组件负责界面，Hook 负责状态与外部系统。

但 Hook 不是万能的“代码抽抽乐”。它适合复用**有状态的行为、订阅协议和 Effect 生命周期**；纯格式化、无状态校验通常是普通函数，固定的展示结构通常是组件。抽取前先写下契约：

- 输入是什么，返回什么？
- 什么时候开始工作，谁负责取消？
- 错误如何表达？
- 重复渲染或严格模式会带来什么？

好的 Hook 名称描述行为，例如 `useOnlineStatus`，而不是 `useEffectAndState`。参数应少而稳定：配置对象适合多个可选项，但每次渲染临时创建的对象会进入依赖数组导致 Effect 重跑。返回值应表达实际状态，`{ data, error, isLoading, refetch }` 比返回七个 setter 更易测试；数据为空、首次加载与失败必须可区分。

## 第 2 步：从最小的防抖 Hook 开始

```tsx
import { useEffect, useState } from 'react';

function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
```

每次 `value` 或 `delay` 变化，旧定时器被清理，新的开始计时。卸载时同样会清理，因此不会留下过期的 `setState`。防抖把多次值变化合并为一次动作，适合搜索输入；节流按固定时间窗口限制频率，适合滚动等连续事件。React 的 `useDeferredValue` 保持界面响应并调度渲染，不是定时防抖，也不会自动减少请求。

## 第 3 步：请求 Hook 要同时处理三种竞态

请求 Hook 至少需要处理：同一请求重复触发、参数切换时旧响应迟到、组件卸载后更新状态。常用组合是 AbortController、递增 requestId 和 active 标记。取消不是回滚，也不保证服务端停止写入；**忽略过期结果才是客户端正确性的最后一道防线**。

```tsx
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

type User = { id: number; name: string };

async function fetchUser(id: number, signal: AbortSignal): Promise<User> {
  const response = await fetch(`/api/users/${id}`, { signal });
  if (!response.ok) throw new Error(`请求失败：${response.status}`);
  return response.json() as Promise<User>;
}

type RequestResult<T> = {
  data: T | undefined;
  error: Error | undefined;
  isLoading: boolean;
  refetch: () => void;
};

function useRequest<T>(
  key: string | number,
  load: (signal: AbortSignal) => Promise<T>,
  options: { onSuccess?: (data: T) => void } = {},
) {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [isLoading, setIsLoading] = useState(true);
  const requestId = useRef(0);
  const onSuccess = useEffectEvent((value: T) => options.onSuccess?.(value));

  useEffect(() => {
    const controller = new AbortController();
    const current = ++requestId.current;
    setIsLoading(true);
    setError(undefined);

    load(controller.signal).then(
      value => {
        if (current !== requestId.current) return;
        setData(value);
        setIsLoading(false);
        onSuccess(value);
      },
      reason => {
        if (controller.signal.aborted || current !== requestId.current) return;
        setError(reason instanceof Error ? reason : new Error('未知错误'));
        setIsLoading(false);
      },
    );

    return () => {
      controller.abort();
      if (current === requestId.current) requestId.current += 1;
    };
  }, [key, revision, load]);

  const refetch = useCallback(() => setRevision(value => value + 1), []);
  return { data, error, isLoading, refetch };
}
```

`load` 是依赖的一部分：每次渲染传入匿名函数会重新请求，这是明确契约。调用方用 `useCallback` 把 `userId` 固定到稳定加载函数中，因此只有 `userId` 变化才重新加载。请求完成时先检查 `requestId`，再写入数据；清理既 abort，又使迟到回调失效。`onSuccess` 是 Effect Event，所以它的变化不会重新触发请求。

## 第 4 步：把 Hook 接到页面上

```tsx
import { useCallback, useState } from 'react';

const stableUserLoader = (signal: AbortSignal) => fetchUser(1, signal);

function UserCard({ userId }: { userId: number }) {
  const load = useCallback(
    (signal: AbortSignal) => fetchUser(userId, signal),
    [userId],
  );
  const result = useRequest(userId, load);
  return (
    <section>
      <button onClick={result.refetch}>重新请求</button>
      {result.isLoading && <p>加载中…</p>}
      {result.error && <p role="alert">{result.error.message}</p>}
      {result.data && <p>{result.data.name}</p>}
    </section>
  );
}

function SearchBox() {
  const [input, setInput] = useState('');
  const keyword = useDebouncedValue(input.trim(), 400);
  return (
    <label>
      搜索
      <input value={input} onChange={event => setInput(event.target.value)} />
      <span>防抖后的值：{keyword || '空'}</span>
    </label>
  );
}

function SuccessObserver() {
  useRequest('demo', stableUserLoader, {
    onSuccess: user => console.log('最新回调收到', user.name),
  });
  return null;
}

export function App() {
  return (
    <main>
      <UserCard userId={1} />
      <SearchBox />
      <SuccessObserver />
    </main>
  );
}
```

这个示例不缓存数据，也不把上一次数据自动当作新参数的结果；复杂应用可以在请求层外围增加缓存。请求路径 `/api/users/1` 需要你自己的服务支持；若只验证 Hook 行为，可把 `fetchUser` 替换为返回本地 Promise 的函数。

## 第 5 步：依赖设计与测试契约

先问依赖变化意味着什么：`roomId` 改变通常要重新连接；主题改变往往只影响通知文案。前者留在 Effect 依赖中，后者可以交给 Effect Event。搜索词改变通常要重新请求；`onSuccess` 回调改变不应无意义地重新请求。不要为了让 Effect“不重跑”而屏蔽依赖：把真正不变的资源放在模块作用域，把函数定义移到 Effect 内，或者重新划分订阅，通常比 `eslint-disable` 更健康。

每次渲染创建的函数会捕获那次渲染的 props 与 state。Effect 使用哪次快照取决于依赖和触发时间；异步回调存在更久，可能把旧闭包带到未来。`useCallback` 能稳定函数身份，却不能修好逻辑上的陈旧闭包——如果回调内部读取 `count` 而依赖只有空数组，稳定身份只会稳定错误。需要读取最新已提交值时，可用 ref 或 `useEffectEvent`，但不要把它变成绕过所有依赖的理由。

测试时使用 `renderHook` 验证 Hook 本身，使用 `render` 加真实消费者验证组合行为。优先覆盖初始状态、参数变化、失败恢复、快速切换、卸载清理和严格模式；异步测试用可控 Promise 或 fake timers，等待可观察状态，而不是随意 `sleep`。请求测试断言新参数获胜、旧响应被忽略、abort 被调用；防抖测试断言连续输入只触发一次，卸载后不再触发。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 把纯函数命名为 Hook | 先判断是否真的涉及状态与生命周期 |
| 在 Hook 中无条件 setState | 检查异步结果是否仍对应当前参数和已挂载实例 |
| 用 ref 把所有依赖“冻结” | 参数变化后会永远读取旧资源 |
| 把 `useEffectEvent` 当跨组件 `useEvent` | 它只用于 Effect 内部触发的事件 |
| 认为 `AbortController` 会撤销服务端写入 | 客户端忽略响应的策略仍不可省略 |
| 测试只断言“fetch 被调用” | 还要测试连续切换参数时的最终界面 |

## 配套实验

1. 将 `load` 改为组件内联箭头函数，观察每次渲染后的重复请求，再用模块函数或稳定引用修复。
2. 让两次请求分别延迟 50ms 和 1000ms，快速切换 `userId`，确认慢响应不会覆盖新用户。
3. 搜索框快速输入后立即卸载 `SearchBox`，用 fake timers 验证没有过期 `setState`。
4. 在 `onSuccess` 中切换不同输出函数，确认 Effect 不重连；再尝试在点击事件中调用该 Effect Event，观察边界提示。

## 小挑战

### 挑战 1：给 useRequest 加缓存

让相同 `key` 的并发调用共享 Promise，避免重复网络工作。

<details>
<summary>参考思路</summary>

在模块作用域维护 `Map<key, Promise>`，命中则复用；Promise settle 后删除对应条目。取消所有权要由缓存层管理，单个消费者卸载不能让其他订阅者失败。

</details>

### 挑战 2：防抖 delay 变化

让 `useDebouncedValue` 的 `delay` 动态变化，并测试切换后立即生效。

<details>
<summary>参考思路</summary>

把 `delay` 放进 Effect 依赖即可；旧定时器被清理，新 delay 生效。用 fake timers 断言切换后没有按旧延迟触发。

</details>

### 挑战 3：用 renderHook 测契约

为 `useRequest` 写一个测试：参数从 A 切到 B，B 先返回、A 后返回，断言最终数据是 B。

<details>
<summary>参考思路</summary>

用两个可控 Promise 和 `rerender` 切换参数；先 resolve B 再 resolve A。断言最终 `result.current.data` 属于 B，且 abort 被旧请求调用。

</details>

## 自测题

1. 为什么每次渲染创建的函数不能随意放进 Effect 依赖？
2. `useRequest` 为什么同时使用 abort 与 requestId？
3. `useEffectEvent` 与社区 `useEvent` 的关键边界差异是什么？
4. 自定义 Hook 是否会自动隔离状态？

<details>
<summary>查看答案</summary>

1. 函数引用每次不同，Effect 会把“重新创建函数”误认为“环境变化”，可能反复订阅或请求。应稳定引用、移入 Effect，或按真实语义拆分。
2. abort 通知资源停止并帮助及时退出；requestId 防止忽略取消、已完成或竞态响应写入过期状态。
3. 前者只能从同一组件或 Hook 的 Effect 体系调用，后者通常通过 ref 提供可跨边界传递的最新回调。
4. 会。每次调用都有自己的 Hook 状态实例；共享的是逻辑定义，不是组件之间的数据。

</details>

## 小结

自定义 Hook 的价值是把有状态的行为和生命周期隔离成可验证的契约。参数少而稳定，返回值表达真实状态；请求场景同时用 abort 与 requestId 拒绝过期结果，依赖区分“重新同步”与“读取新值”。纯函数仍写普通函数，别把 Hook 当代码整理工具。

## 相关篇

- [Hooks 深入](05-hooks-deeply.html)
- [数据请求](07-data-fetching.html)
- [性能优化](09-performance.html)
- [测试与质量](11-testing-quality.html)
- [React 19 Actions](13-react19-actions.html)
- [高级组合模式](14-advanced-patterns.html)
- [源码：Hooks 与状态队列](../source/06-hooks-state.html)
