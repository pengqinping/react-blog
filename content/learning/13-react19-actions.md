---
title: "React 19.2 Actions：从提交到反馈的完整链路"
slug: "13-react19-actions"
order: 13
level: 进阶
summary: "<form action> 与 startTransition 的关系，以及表单何时自动重置"
---

你会学到：

- `<form action>` 与 `startTransition` 的关系，以及表单何时自动重置
- `useActionState` 如何按顺序保存最近一次提交结果
- `useFormStatus` 为什么放在按钮子组件里
- `useOptimistic` 如何让临时结果与真实结果收敛

## 先看看你要做出来的东西

一个资料表单加一个评论区：

| 操作 | 界面表现 |
| --- | --- |
| 昵称少于 2 个字符并提交 | 显示校验错误，输入值被保留 |
| 有效昵称提交 | 按钮显示“保存中…”，成功后显示“保存成功” |
| 发送评论 | 评论先以“（发送中）”出现，随后变为已保存 |
| 切换网络监听的标签 | 监听不重复注册，下一次事件使用最新标签 |

代码只需一个文件，依赖 React 与 React DOM 19.2。保存动作由内存 Promise 模拟，可以直接复制运行。本文以 React 19.2.0 为基线，讨论纯客户端应用也能使用的 Actions：浏览器端 Action **不是** Server Function，不会自动获得服务端权限、事务或安全能力。普通受控输入、无副作用的派生计算和纯 reducer 不需要改成 Action。

## 第 1 步：把提交函数交给 form action

基础表单常自己维护 `submitting`、`error`、输入值和提交函数，代码一多就容易出现竞态：用户连点两次、请求失败后按钮恢复、旧请求覆盖新状态。React 19.2 把“提交函数”提升为 Action，并用一组 API 管理结果、pending 和乐观反馈。

Action 是在 `startTransition` 中执行的函数，可以同步或异步。`<form action={fn}>` 自动把 fn 放在 Transition 中执行，参数是 `FormData`；只有带 `name` 的控件进入 FormData。此时无需再写 `onSubmit` 与 `preventDefault`。

```tsx
import { startTransition, useActionState, useEffect, useEffectEvent,
  useOptimistic, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { createRoot } from 'react-dom/client';

type ProfileState = {
  message: string;
  savedName: string;
  submitted?: FormData;
};

type Comment = { id: string; text: string; pending?: boolean };

const initialProfile: ProfileState = { message: '', savedName: '' };

async function saveProfile(_previous: ProfileState, data: FormData) {
  await new Promise(resolve => setTimeout(resolve, 700));
  const name = String(data.get('name') ?? '').trim();
  if (name.length < 2) {
    return { message: '昵称至少需要 2 个字符', savedName: '', submitted: data };
  }
  return { message: '保存成功', savedName: name, submitted: undefined };
}
```

Action 成功结束后，React 会重置表单中的**非受控字段**。返回校验错误同样算正常结束，也会触发重置；需要保留输入时，把提交值存入状态，再作为 `defaultValue` 传回。若 action 抛出未捕获错误，最近的 Error Boundary 会接管；可预期的校验失败应作为状态返回，而不是炸掉整片界面。

> **注意**
> 函数 action 与字符串 URL action 是两条路径：前者由 React 接管并在 Transition 中执行，后者保留浏览器传统导航行为。若同时提供 `onSubmit`，它先执行；只有未调用 `preventDefault` 时才继续 action。一个表单也可用多个提交按钮的 `name`/`value` 区分“保存草稿”和“正式发布”，但服务端仍必须重新判断这个意图是否被允许。

## 第 2 步：用 useActionState 保存提交结果

`useActionState(action, initialState)` 返回 `[state, dispatch, isPending]`。action 接收 `previousState` 和 payload；与 `<form>` 配合时 payload 是 FormData。dispatch 必须放在 Action 中，例如传给 form action 或用 `startTransition` 包裹。

```tsx
function ProfileForm() {
  const [state, action, isPending] = useActionState(saveProfile, initialProfile);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form action={action}>
      <label>
        昵称
        <input
          ref={inputRef}
          name="name"
          defaultValue={state.submitted?.get('name')?.toString() ?? state.savedName}
          aria-invalid={state.message.includes('至少')}
        />
      </label>
      <SubmitButton />
      <button type="button" onClick={() => inputRef.current?.focus()}>聚焦输入框</button>
      <p role="status">{isPending ? '正在提交' : state.message}</p>
    </form>
  );
}
```

`state.submitted` 把失败时的 FormData 接回 `defaultValue`，所以输入得以保留。React 会顺序执行同一个 Hook 的多次 dispatch，后一次能看到前一次返回的状态；这是语义，不是自动防重复。支付、发券等操作仍需按钮禁用、幂等键或服务端去重。需要真正并行时不要硬套这个 Hook；本地交互状态仍可交给 `useState` 或纯 `useReducer`。

Action 的 `pending` 表示 React 正在协调这次异步过程，不表示数据库已经提交，更不表示网络一定没有超时。界面反馈应覆盖提交前、等待中、成功、可恢复失败和未知异常；对耗时操作提供取消或离开提示。

## 第 3 步：用 useFormStatus 读取所属表单状态

`useFormStatus` 返回 `pending`、`data`、`method`、`action`，但必须从渲染在该表单**内部**的子组件调用。它不会读取父组件“碰巧要提交”的另一个表单。因此常见做法是把提交按钮拆成子组件：

```tsx
function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      {pending ? '保存中…' : '保存'}
    </button>
  );
}
```

按钮禁用能减少重复点击，却不能证明服务端已经去重。`data` 表示正在提交的数据，也不应被当作持久化结果。

## 第 4 步：用 useOptimistic 先显示临时结果

`useOptimistic(base, reducer?)` 返回临时状态及其 setter。setter 应在 Action 内调用；无 Action 的普通事件里调用会得到错误提示，而且临时值会很快消失。Action 执行期间展示乐观状态，结束后回到 base；base 更新为服务端确认值后，两者收敛。若 action 抛错，Transition 结束，界面回到未确认的 base。

```tsx
function CommentComposer({ onAdded }: { onAdded: (comment: Comment) => Promise<void> }) {
  const { pending, data } = useFormStatus();
  const [failure, setFailure] = useState('');

  async function addComment(formData: FormData) {
    const text = String(formData.get('comment') ?? '').trim();
    if (!text) {
      setFailure('评论不能为空');
      return;
    }
    setFailure('');
    const comment = { id: crypto.randomUUID(), text, pending: true };
    try {
      await onAdded(comment);
    } catch {
      setFailure('发送失败，请重试');
      throw new Error('评论保存失败');
    }
  }

  return (
    <form action={addComment}>
      <label>
        评论
        <input name="comment" defaultValue={data?.get('comment')?.toString()} />
      </label>
      <button disabled={pending}>{pending ? '发送中…' : '发送'}</button>
      {failure && <p role="alert">{failure}</p>}
    </form>
  );
}

function Comments() {
  const [base, setBase] = useState<Comment[]>([]);
  const [optimistic, addOptimistic] = useOptimistic(
    base,
    (current, item: Comment) => [...current, item],
  );

  async function add(item: Comment) {
    addOptimistic(item);
    await new Promise(resolve => setTimeout(resolve, 900));
    const saved = { ...item, pending: false };
    startTransition(() => setBase(current => [...current, saved]));
  }

  return (
    <section>
      <ul>
        {optimistic.map(item => (
          <li key={item.id}>{item.text}{item.pending ? '（发送中）' : ''}</li>
        ))}
      </ul>
      <CommentComposer onAdded={add} />
    </section>
  );
}
```

乐观更新不是另一份事实源。列表新增适合用 reducer：基础列表变化时重新计算，把临时项叠加到最新列表，而不是覆盖并发到达的数据。无法确认的支付、库存、权限变更不应伪装成成功；可以乐观显示“已点赞，正在同步”，但失败必须回滚并说明原因。

## 第 5 步：ref as prop 与 useEffectEvent 的定位

React 19 中函数组件可以把 `ref` 作为普通 prop 接收，不必为了转发 DOM 引用再包一层 `forwardRef`；ref 仍只在 commit 后填充，不能用于决定首次渲染内容。上面的 `ProfileForm` 直接把 `ref` 传给 `<input>`，用于“聚焦输入框”这类命令式操作。

`useEffectEvent` 解决的是另一类问题：Effect 中发生了外部事件，回调要读取最新 props/state，但这些值变化不应重新建立连接。

```tsx
function OnlineEffect({ label }: { label: string }) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const report = useEffectEvent((next: boolean) => {
    console.log(`${label}: ${next ? '在线' : '离线'}`);
  });

  useEffect(() => {
    const update = () => {
      const next = navigator.onLine;
      setOnline(next);
      report(next);
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return <p>网络：{online ? '在线' : '离线'}</p>;
}
```

改变 `label` 不会重新注册网络监听，但下一次在线/离线事件会使用最新标签。`useEffectEvent` 允许读取最新已提交值，也不列入依赖；函数身份故意不稳定，不能传给子组件，不能在 render、点击事件或依赖数组里使用。它不是通用 `useCallback`，也不是消除依赖警告的工具。

把上面几块按顺序放进同一个文件，最后加上：

```tsx
export function App() {
  return (
    <main>
      <ProfileForm />
      <Comments />
      <OnlineEffect label="当前页面" />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
```

三个职责是分开的：`ProfileForm` 拥有持久化结果，`CommentComposer` 读取表单提交状态，`Comments` 拥有评论事实源。乐观项使用客户端生成的稳定 id，而不是数组下标。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 把 `useActionState` 当异步 reducer，在点击中直接 dispatch | 应交给 form action 或 Transition |
| 在表单父组件调用 `useFormStatus` | 它只描述渲染它的组件所属的表单上下文 |
| 让 base 与 optimistic 各自更新 | base 才是确认结果；失败不能留下“假成功” |
| 用 `useEffectEvent` 包住所有回调 | 只用于 Effect 内部触发的事件，不能跨组件传递 |
| 只改函数 action 就宣称支持无 JS 提交 | 真正的渐进增强需要 RSC 环境中的 Server Function 与服务端渲染 |

## 配套实验

1. 连续点击三次发送，观察同一表单的 pending、评论临时项和 `useActionState` 的顺序结果。再给按钮加 `disabled`，比较差异。
2. 输入一个字符并保存：先看到校验错误与非受控输入被重置，再把 `submitted` 接回 `defaultValue`，确认输入得以保留。
3. 把评论模拟动作改成随机抛错，在 `CommentComposer` 外层加 Error Boundary。区分可预期错误提示和真正未知错误。
4. 在网络监听例子中快速切换 `label`，观察监听是否重复注册，以及事件日志是否使用最新值。

## 小挑战

### 挑战 1：区分可预期错误与未知异常

让保存函数对“昵称重复”返回状态，对网络异常抛出错误。验收标准：前者在表单内显示错误，后者进入 Error Boundary。

<details>
<summary>参考思路</summary>

可预期错误作为 action 的返回值，保留输入；真正未知异常让最近的 Error Boundary 接管，并提供重试。不要把两种错误都塞进同一个 message 字段。

</details>

### 挑战 2：让重复提交失效

在按钮 `disabled` 之外再给 action 加一层幂等保护。验收标准：快速连点三次只产生一条评论。

<details>
<summary>参考思路</summary>

客户端用 `pending` 与 requestId 拒绝重复调用；服务端或模拟层用幂等键去重。按钮禁用只是体验优化，不是正确性保证。

</details>

### 挑战 3：乐观更新失败回滚

让 `onAdded` 随机失败，观察乐观项如何消失，并在界面上说明原因。

<details>
<summary>参考思路</summary>

Action 抛错时 Transition 结束，乐观状态回到 base；在 `CommentComposer` 中捕获错误并设置可执行的重试提示。不要保留“假成功”的记录。

</details>

## 自测题

1. `useFormStatus` 为什么通常放在按钮子组件里？
2. `useActionState` 的 action 第一个参数是什么？
3. `useOptimistic` 会自己发请求或回滚服务器数据吗？
4. `useEffectEvent` 是否拥有稳定身份？

<details>
<summary>查看答案</summary>

1. 它读取 React 上下文中的所属表单状态；放在表单内部的子组件能自然获得该表单的 pending 与提交数据，父组件并不会自动成为状态读取者。
2. 上一次 action 返回的状态，首次为 `initialState`；第二个参数才是 dispatch 提供的 payload，表单场景中为 FormData。
3. 不会。它只管理 Action 期间的临时呈现；异步写入、错误处理与真实 base 的提交都由业务代码负责。
4. 没有。它的身份每次渲染都变化，只能从同一组件或 Hook 的 Effect 与其他 Effect Event 中调用。

</details>

## 小结

Actions 把提交函数放进 Transition，让界面在异步过程中保持可交互；`useActionState` 保存最近一次结果，`useFormStatus` 让按钮自己读取所属表单的状态，`useOptimistic` 只管理临时呈现。base 才是确认事实，失败必须回滚；浏览器端 Action 不提供服务端权限、事务或安全能力。

## 相关篇

- [状态、事件与受控表单](04-state-events-forms.html)
- [Hooks 深入](05-hooks-deeply.html)
- [数据请求](07-data-fetching.html)
- [并发 React](10-concurrent-react.html)
- [自定义 Hook](15-custom-hooks.html)
- [安全与维护](16-security-maintenance.html)
- [源码：副作用与提交](../source/07-effects-commit.html)
