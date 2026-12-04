---
title: "数据请求：竞态、缓存与状态边界"
slug: "07-data-fetching"
order: 7
level: 进阶
summary: "请求竞态怎么发生，为什么 abort 之外还需要 ignore"
demo: demos/demo-async-users.html
demoTitle: "请求竞态与取消"
---

你会学到：

- 请求竞态怎么发生，为什么 `abort` 之外还需要 `ignore`
- 如何用联合类型表达加载、成功、空结果和失败
- 稳定 Promise 如何让多个组件共享同一次请求
- 错误边界该放在哪里，服务端状态与客户端状态如何分开

## 先看看你要做出来的东西

一个用户搜索框。输入 `a` 发起慢请求 A，随后输入 `ab` 发起快请求 B。B 先返回、A 后返回，界面最终必须显示 `ab` 的结果，而不是 `a` 的。

| 时序 | 界面状态 |
| --- | --- |
| 输入 `a` | 显示加载中 |
| 输入 `ab` | 仍显示加载中，A 被取消/标记为过期 |
| B 返回 | 显示 `ab` 的用户列表 |
| A 迟到的回调 | 被拒绝，不写入界面 |

完整代码在第 1 步。请求不是“调用 `fetch`，然后 `setData`”这么短：网络可能乱序返回、失败或永远不结束；用户可能快速切换查询；组件可能在响应到达前卸载。

![数据请求与 Suspense 示意图](../diagrams/data-suspense.svg)

## 第 1 步：用最小代码制造竞态

先写一个看起来合理的请求逻辑：

```tsx
useEffect(() => {
  fetch(`/api/users?q=${query}`)
    .then(response => response.json())
    .then(users => setUsers(users));
}, [query]);
```

快速输入时，每个 Effect 都会发起请求，所有回调都能写入 state。最后写入的是最慢的那个请求，界面与输入框就此脱节。

修复需要两层：`AbortController` 取消不再需要的请求；布尔 `ignore` 或递增序号拒绝过期结果。取消是优化，不是正确性的唯一保障——服务端可能忽略取消，第三方 API 也可能不支持 `signal`。

```tsx
// src/features/users/UsersPage.tsx
import { useEffect, useState } from 'react';

type User = { id: string; name: string; email: string };
type QueryState =
  | { status: 'loading'; users: User[]; error: null }
  | { status: 'success'; users: User[]; error: null }
  | { status: 'error'; users: User[]; error: string };

async function fetchUsers(query: string, signal: AbortSignal): Promise<User[]> {
  const response = await fetch(`/api/users?q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) throw new Error(`请求失败：${response.status}`);
  return response.json() as Promise<User[]>;
}

export default function UsersPage() {
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<QueryState>({
    status: 'loading', users: [], error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    let ignore = false;

    async function load() {
      setState({ status: 'loading', users: [], error: null });
      try {
        const users = await fetchUsers(query, controller.signal);
        if (!ignore) setState({ status: 'success', users, error: null });
      } catch (error) {
        if (ignore || controller.signal.aborted) return;
        setState({
          status: 'error', users: [],
          error: error instanceof Error ? error.message : '未知错误',
        });
      }
    }

    void load();
    return () => {
      ignore = true;
      controller.abort();
    };
  }, [query, retry]);

  return (
    <section>
      <input
        aria-label="搜索用户"
        value={query}
        onChange={event => setQuery(event.currentTarget.value)}
      />
      <button onClick={() => setRetry(value => value + 1)}>重试</button>
      {state.status === 'loading' && <p role="status">正在加载…</p>}
      {state.status === 'error' && <p role="alert">{state.error}</p>}
      {state.status === 'success' && state.users.length === 0 && <p>没有匹配用户</p>}
      <ul>
        {state.users.map(user => (
          <li key={user.id}>{user.name}（{user.email}）</li>
        ))}
      </ul>
    </section>
  );
}
```

`fetchUsers` 在组件外声明，身份稳定，因此不需要作为依赖；真正决定请求内容的是 `query`，`retry` 让失败后的相同查询再次同步。开发 Strict Mode 的额外 setup/cleanup 会取消第一次开发请求，这是正常压力测试，不应通过关闭清理来“修好”。

> **注意**
> Effect 的 setup 不能直接声明为 `async`，否则返回的 Promise 会被误当作清理函数。应在 Effect 内定义异步函数并调用，由返回的同步函数负责取消和标记。

## 第 2 步：加载态不是只有 true/false

至少区分首次加载、后台刷新、空结果、普通失败和取消：

| 状态 | 界面表现 |
| --- | --- |
| 首次加载 | 骨架屏或进度提示 |
| 后台刷新 | 保留旧数据，标记“正在更新” |
| 空结果 | 成功状态，显示“没有匹配用户” |
| 失败 | 错误信息 + 重试按钮 |
| 取消 | 静默，不闪烁错误提示 |

可以用 `{ status, data, error, isFetching }` 表达组合，但不要让字段彼此矛盾：`status: 'success'` 与 `isFetching: true` 表示有旧数据且正在刷新。上面的教学示例为了突出竞态，在每次查询前清空列表；生产列表更适合保留旧数据，避免输入每个字符都让界面消失。搜索输入可配合防抖或 `useDeferredValue`，但它们不能替代竞态处理。

## 第 3 步：稳定 Promise 让请求共享

如果请求函数在组件内声明，它的身份每次渲染都变；放进依赖会导致重复请求。移到组件外能减少一类问题，但多个组件同时请求同一用户时仍会重复网络工作。稳定 Promise 缓存把“查询键”映射到同一个进行中的 Promise，让订阅者共享结果。

```tsx
// src/features/users/SuspenseUsers.tsx
import { Suspense, use, useState } from 'react';

type User = { id: string; name: string };
const usersCache = new Map<string, Promise<User[]>>();

function requestUsers(query: string): Promise<User[]> {
  return fetch(`/api/users?q=${encodeURIComponent(query)}`)
    .then(response => {
      if (!response.ok) throw new Error(`请求失败：${response.status}`);
      return response.json() as Promise<User[]>;
    });
}

function readUsers(query: string): Promise<User[]> {
  const cached = usersCache.get(query);
  if (cached) return cached;
  const request = requestUsers(query);
  usersCache.set(query, request);
  void request.catch(() => {
    // 只删除仍属于自己的条目，避免误删后来发起的同名请求。
    if (usersCache.get(query) === request) usersCache.delete(query);
  });
  return request;
}

function UserResults({ query }: { query: string }) {
  const users = use(readUsers(query));
  return <ul>{users.map(user => <li key={user.id}>{user.name}</li>)}</ul>;
}

export default function SuspenseUsers() {
  const [query, setQuery] = useState('');
  return (
    <section>
      <input value={query} onChange={event => setQuery(event.target.value)} />
      <Suspense fallback={<p role="status">正在加载用户…</p>}>
        <UserResults query={query} />
      </Suspense>
    </section>
  );
}
```

React 19 的 `use` 可以读取 Promise；pending 时最近的 Suspense 显示回退界面，resolve 后重试渲染，reject 则向外抛出。这个简化缓存没有实现按消费者取消，因为一个消费者 abort 可能伤害其他共享者。复杂取消、去重、窗口聚焦刷新、分页和失效策略应交由成熟的数据层，或优先使用框架的路由数据能力。

> **深入一点**
> 缓存键要规范化：查询词大小写、尾随空格、分页参数和用户身份都可能改变语义。用户 A 的数据绝不能因为查询词相同而返回给用户 B。缓存还需要失效规则：修改商品详情后相关列表可能过期，提交订单后购物车查询必须重新验证。内存 Map 没有容量上限，生产实现应限制条目或在无人订阅时回收。

## 第 4 步：错误边界只管渲染错误

请求失败通常应转换成错误状态，让页面原地展示消息和重试按钮。错误边界捕获渲染、子组件生命周期等 React 工作中的异常，避免整棵页面白屏；它不能直接捕获按钮事件处理器或任意 Promise 回调里的异常。

下面的边界与 `UsersPage.tsx` 配合：

```tsx
import { Component, type ErrorInfo, type ReactNode } from 'react';
import UsersPage from './UsersPage';

type Props = { children?: ReactNode };
type State = { error: Error | null; retryKey: number };

export default class UsersBoundary extends Component<Props, State> {
  state: State = { error: null, retryKey: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('用户区域渲染失败', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert">
          <p>页面无法显示：{this.state.error.message}</p>
          <button onClick={() => this.setState(previous => ({
            error: null, retryKey: previous.retryKey + 1,
          }))}>重新加载</button>
        </div>
      );
    }
    return <UsersPage key={this.state.retryKey} />;
  }
}
```

边界应放在能表达恢复范围的区域，例如页面内容或某个功能面板，而不是所有错误都冲到应用根部。重试以新 key 重挂载用户区域；如果异常来自被缓存的 rejected Promise，还必须先清除对应缓存，否则会立即再次抛出。

## 服务端状态与客户端状态分离

服务端状态的来源是远端，可能过期、被其他人修改，也需要缓存和重新验证；客户端状态描述本次会话的交互，例如弹窗、草稿、选中项。不要把所有响应数组复制进 Context，再手工维护 `loading`、`error` 和 `updatedAt`，那会产生第二个缓存实现。

让数据层管理查询键、去重、缓存、取消和失效；组件只消费状态并 dispatch 用户意图。筛选词若需分享放 URL，购物车放客户端功能状态，商品库存以服务端为准。乐观更新可以立即改善交互，但失败时要有回滚或明确的对账机制，不能把临时猜测永久写成事实。

**取消所有权**也要明确：多个组件共享 Promise 时，一个组件卸载只应减少订阅，不能让其他组件正在等待的请求失败；只有最后一个消费者离开时才取消。搜索框这种“新查询取代旧查询”的场景，则由当前查询的拥有者明确 abort 旧请求。

用请求日志验证链路：记录查询键、请求序号、创建时间、完成时间和取消原因。快速切换时，每个序号只能提交一次，旧序号不能写入新界面，缓存命中显示为复用而非再次请求。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 调用 `abort` 就不需要 `ignore` | 取消不一定被服务端遵守，过期回调仍可能出现 |
| Effect 的 setup 直接写成 async | Promise 会被误当作清理函数 |
| 请求失败也显示“没有数据” | 空结果是 success + 空数组；失败是 error，提供重试 |
| 错误边界能捕获点击回调里的 throw | 不能；事件处理器应自行捕获并更新错误状态 |
| 缓存 rejected Promise 且不删除 | 后续读取会立即重用失败结果，重试无法发起新请求 |
| 所有状态都塞进同一个 Context | 服务端状态应交由数据层管理，避免手写第二个缓存 |

## 配套实验：异步用户实验

打开 [异步用户实验](../examples/AsyncUsersDemo.tsx)：

1. 制造 A 慢、B 快的响应，快速切换搜索词，确认旧结果不能覆盖新结果。
2. 切换后立即卸载区域，确认没有过期写入。
3. 模拟 500 错误并重试。
4. 保留旧列表做后台刷新，比较两种加载态对用户的影响。

## 小挑战

### 挑战 1：增加分页参数

给用户查询增加页码，要求页码变化取消上一页，并防止上一页数据写入新页面。

<details>
<summary>参考思路</summary>

Effect 依赖同时包含 `query` 和 `page`，清理时 `ignore = true` 并 abort；请求键包含两者。缓存命中应复用同一页的 Promise。

</details>

### 挑战 2：区分首次加载与后台刷新

把加载状态扩展为两种，并分别设计可访问的提示方式。

<details>
<summary>参考思路</summary>

首次加载显示骨架屏并用 `role="status"`；后台刷新保留旧列表，在区域角落标记“正在更新”，避免整块内容闪烁或反复播报。

</details>

### 挑战 3：给缓存加上限与失效时间

为稳定 Promise 缓存增加最大条目数和 TTL，并解释共享请求被取消时为什么不能由单个消费者决定。

<details>
<summary>参考思路</summary>

缓存条目记录创建时间，读取时淘汰过期项，超过上限时移除最旧条目。一个消费者卸载时减少引用计数；只有计数归零才取消，否则会伤害仍在等待的其他组件。

</details>

## 自测题

1. 调用 `abort` 后还需要 `ignore` 吗？
2. 为什么 Effect 的 setup 不能是 async 函数？
3. 空结果和请求失败应如何区分？
4. 错误边界能捕获点击回调里的 throw 吗？
5. 稳定 Promise 缓存失败后为什么通常删除条目？

<details>
<summary>查看答案</summary>

1. 需要。取消不一定被服务端遵守，过期回调仍可能出现。
2. async 函数返回 Promise，而 Effect 需要清理函数或 undefined，Promise 会被误当作清理逻辑。
3. 空结果是 `success` 加空数组；失败是 `error`，应提供重试路径。
4. 不能。事件处理器应自行捕获并更新错误状态。
5. 否则后续读取会立即重用 rejected Promise，使重试无法真正发起新请求。

</details>

## 小结

可靠的数据层必须回答四个问题：当前数据属于哪个请求？旧响应能否覆盖新响应？失败后如何重试？缓存属于谁？`abort` 与 `ignore` 解决竞态，联合类型让界面状态互斥，稳定 Promise 共享请求，错误边界限定恢复范围。服务端状态交给数据层，客户端状态留在组件。

上一篇 [状态架构](06-state-architecture.html) 处理了状态归属。下一篇 [路由与项目组织](08-routing-project.html) 把这些功能接进真实的多页面应用。
