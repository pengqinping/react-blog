---
title: "Suspense 与 Transition 的协作"
slug: "10-suspense-transition"
order: 10
level: 高级
summary: "解释 use(promise) 在 pending 时抛出的是什么，以及谁负责捕获。"
demo: demos/demo-suspense-lab.html
demoTitle: "Suspense 重试"
---

## 你会学到

- 解释 `use(promise)` 在 pending 时抛出的是什么，以及谁负责捕获。
- 追踪 `handleThrow` → `throwException` → retryQueue → ping 的重试路径。
- 说明 transition 改变的是提交策略，而不是 Promise 的完成速度。
- 区分 Promise 的数据状态与 React 的调度状态。

## 先看现象：同一个 Promise，两种界面结果

同一个尚未完成的 Promise：普通更新会让边界显示 fallback，`startTransition` 包裹的更新却往往保留旧界面。更反直觉的是，`use(promise)` 在 pending 时抛出的并不是 Promise 本身，而是一个内部控制流对象。

### 从问题切入：Suspense 捕获的为什么不是 Promise 本身

组件读取尚未完成的数据时，React 需要暂停当前 render，但“等待 Promise”与“Promise reject 是错误”是两条不同路径。19.2 中 `use(promise)` 把 Promise 状态记录在 thenable 上；pending 时抛出一个内部 `SuspenseException`，而不是直接把 Promise 当作用户异常交给 ErrorBoundary。Suspense 边界捕获这个控制流，保存 wakeable 并安排重试。

Transition 改变的是“暂停后保留什么界面”。普通更新遇到尚未提交的新内容，边界可以显示 fallback；transition 在 shell 中挂起时通常保留旧 UI，并通过 `isPending` 暴露等待状态。若嵌套的新边界已经可以显示 fallback，旧界面未必整体冻结。理解这一点，才能解释 `startTransition` 不是“让 Promise 更快”，而是给未完成 render 不同的提交策略。

## 静态架构图

```text
use(promise)
  -> trackUsedThenable
  -> pending ? throw SuspenseException
                 |
                 v
       handleThrow -> getSuspendedThenable
                 |
       throwException 找最近 Suspense/Activity
         设置 ShouldCapture / retryQueue
         attachPingListener
                 |
       shouldRemainOnPreviousScreen?
         普通更新：可提交 fallback
         transition shell：保留旧 UI，等待
                 |
       Promise fulfill/reject
         pingSuspendedRoot / error boundary
                 |
       retry render -> 新内容 commit
```

还有一个容易漏掉的阶段：fallback 提交后，`ReactFiberCompleteWork.js` 可能 claim RetryLane，并为已显示 fallback 的 wakeable 注册 `resolveRetryWakeable` listener。它与 render 期间的 attachPingListener 不是同一份监听，不能简化成“throw 时注册一次 then 就够了”。

## 真实源码函数表

从 `useThenable` → `SuspenseException` → `handleThrow`/`getSuspendedThenable` → `throwException` 寻找边界 → retryQueue 与 ping，按控制流顺序读。

| 函数 | 所在文件 | 责任 |
| --- | --- | --- |
| `useThenable` | `packages/react-reconciler/src/ReactFiberHooks.js` | 处理 thenable 状态：fulfilled 返回值、rejected 抛错、pending 挂起 |
| `trackUsedThenable` | `packages/react-reconciler/src/ReactFiberThenable.js` | 给原生 Promise 写入 status/value/reason，并检查缓存复用 |
| `getSuspendedThenable` | 同上 | 取得当前模块级 wakeable，供 throw 路径恢复 |
| `throwException` | `packages/react-reconciler/src/ReactFiberThrow.js` | 找边界、设置 ShouldCapture、保存 retryQueue、挂 ping listener |
| `handleThrow` | `packages/react-reconciler/src/ReactFiberWorkLoop.js` | 将 SuspenseException 还原为 thenable，进入 unwind |
| `shouldRemainOnPreviousScreen` | 同上 | transition shell 挂起时避免提交 fallback |
| `finishConcurrentRender` | 同上 | 根据 RootSuspended 状态决定提交、延迟或等待 |
| `attachPingListener / pingSuspendedRoot` | 同上 | 去重监听 wakeable，恢复 suspended root 调度 |
| `resolveRetryWakeable` | 同上 | fallback 后按 RetryLane 重新安排 render |
| `updateSuspenseComponent` | `packages/react-reconciler/src/ReactFiberBeginWork.js` | 在 primary/fallback 与 Offscreen 树之间切换 |
| `updateDeferredValueImpl` | `ReactFiberHooks.js` | urgent render 保留旧值并安排 deferred work |

`SuspenseException` 的定义与 thenable expando 在 [ReactFiberThenable.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberThenable.js)；边界捕获在 [ReactFiberThrow.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberThrow.js)。顶层 `startTransition` 的 transition 上下文管理则位于 [ReactStartTransition.js](https://github.com/facebook/react/blob/v19.2.0/packages/react/src/ReactStartTransition.js)，不要与 reconciler 内部同名 Hook 函数混为一谈。

## 精选短代码与调用链

三行 switch 就是全部分界：fulfilled 返回值、rejected 抛原因、pending 抛内部控制流异常。

`useThenable` 的状态分支可以压缩成下面的心智模型：

```js
switch (thenable.status) {
  case 'fulfilled':
    return thenable.value;
  case 'rejected':
    throw thenable.reason;
  default:
    throw new SuspenseException();
}
```

实际实现还会检查 `didSuspendOrErrorDEV` 等开发诊断；但核心分界就是 fulfilled/rejected/pending。`trackUsedThenable` 第一次见到原生 Promise 时设置 pending，并注册 fulfilled/rejected 回调更新 expando。再次 render 若同一位置出现不同 thenable，开发环境会警告 uncached promise，并复用第一次的 thenable。因此“在 render 中直接新建 Promise”不仅浪费，还会造成缓存身份不稳定。

`SuspenseException` 是内部控制流对象。`handleThrow` 遇到它时，通过 `getSuspendedThenable()` 找回真正 wakeable，再设置 suspended-on-immediate 状态；`throwException` 随后沿 return 链寻找 Suspense 或 Activity handler。找到边界后，wakeable 被加入 boundary 的 retryQueue，并设置 ShouldCapture。没有边界的 concurrent root 可能让整个 root 等待数据而不提交；同步/legacy 行为不能照搬。

完整调用链：

```text
use(promise) -> useThenable -> SuspenseException
  -> handleThrow -> throwException
  -> markSuspenseBoundaryShouldCapture
  -> attachPingListener
  -> unwind / render fallback 或保留旧屏
  -> wakeable.then(...)
  -> pingSuspendedRoot -> markRootPinged
  -> ensureRootIsScheduled -> retry render
```

普通 rejected Promise 走 rejected 分支，抛出 reason，由错误边界处理；它不是“永远 pending”的 fallback 状态。只有 pending 的控制流异常才触发 Suspense 捕获。把 reject 也描述成 fallback，会掩盖错误边界职责。

## Mermaid 流程图

```mermaid
flowchart TD
  A[组件调用 use] --> B{thenable.status}
  B -->|fulfilled| C[直接返回 value]
  B -->|rejected| D[throw reason -> ErrorBoundary]
  B -->|pending| E[throw SuspenseException]
  E --> F[throwException 找最近边界]
  F --> G{存在 Suspense/Activity}
  G -->|否| H[concurrent root 可整体挂起]
  G -->|是| I[ShouldCapture + retryQueue]
  I --> J[attachPingListener]
  J --> K{是否 transition 的 shell 等待}
  K -->|是| L[保留 previous screen / isPending]
  K -->|否| M[允许提交 fallback]
  L --> N[等待 wakeable]
  M --> O[fallback 后注册 resolveRetryWakeable]
  N --> P[thenable fulfill]
  O --> P
  P --> Q[markRootPinged / RetryLane]
  Q --> R[ensureRootIsScheduled]
  R --> A
```

图中 retry 不是“用户手动再点一次”的同义词。Promise resolve 会自动 ping/retry；demo 的“重试”按钮是为了在错误边界中创建新 Promise 并重置边界，而不是 React 内部 retry 按钮。区分自动唤醒与用户重试，能避免把 Suspense 当请求库。

Suspense 边界的内部状态也能帮助判断当前显示什么。`ReactFiberSuspenseComponent.js` 的 SuspenseState 保存 dehydrated instance、retryLane 等；null state 表示正常显示，非 null 且 dehydrated 为 null 表示 fallback，dehydrated 非 null 表示等待 hydration。这个状态模型把“普通 suspend”“服务端已 dehydrated”“正在水合”区分开，不能仅凭是否看见 fallback 推断全部状态。

`updateSuspenseComponent` 的 fallback 分支会把 primary children 放进 Offscreen 子树，并设置 suspended marker；它不是在原位置把 children 替换成 fallback 数组就结束。Offscreen 保存尚未显示的主内容及其 Fiber 工作，使将来恢复时不必从父组件外部重新发明一棵树。普通分支则 push primary Suspense handler 并渲染 children。理解这层结构，才能解释为什么 fallback 显示后仍可能存在待重试任务。

thenable 的“稳定身份”也很关键。`trackUsedThenable` 在同一位置再次 render 时，如果遇到不同 thenable，会在 DEV 警告并继续使用第一次的 thenable；fulfilled/rejected 状态写在原对象上。它减少了重复监听，也说明缓存 Promise 不是优化建议的可选项，而是实验可重复性的基础。把请求库的每次 fetch 都包在 render 中，会让同一个挂起位置不断尝试新对象。

## 配套 demo 操作：真实行为

先预测：立即 resolve 的 Promise 是否一定看不到 fallback？跑实验时分别记录 use 调用、status 变化、render 开始与 commit。

打开 `../examples/SuspenseLabDemo.tsx`。这个 demo 明确使用**真实 React 19.2**：`use(Promise)`、`Suspense`、`ErrorBoundary`、`useTransition`。Promise 在按钮事件中创建并缓存，本地定时器模拟延迟或失败，无外部网络。

先点“延迟加载（显示 fallback）”：资源处于 pending，边界显示 fallback；定时器 resolve 后自动重试并提交绿色内容。再点“后台延迟（保留旧 UI）”：资源替换发生在 transition 中，已提交旧内容保留，`isPending` 为 true；数据到达后显示新内容。最后点“模拟失败”：reject 使错误边界接管，Suspense fallback 不会无限等待。点击“在此重试”会重置错误边界并创建新的稳定 Promise。

观察状态文案时，把“资源 pending”与“React isPending”分开。前者是请求状态，后者是 transition 等待状态。普通 pending 不要求 `isPending` 为 true；transition pending 也不保证每个 Suspense 边界都显示 fallback。demo 的状态记录由 Effect 在成功提交后更新，因此不能用它判断 render 何时完成。

## 调试验证方法

先读 `trackUsedThenable` 与 `useThenable`，检查 Promise 的 expando 和 SuspenseException。再读 `throwException` 的 wakeable 识别、handler 查找、retryQueue 与 `attachPingListener`。并发模式会在 render 阶段注册 ping；fallback 显示后还有另一条 `resolveRetryWakeable` 路径。用两个日志点分别标记“render 中监听”和“fallback 后监听”，可以解释为什么某些恢复来自 root ping，某些来自 RetryLane。

`finishConcurrentRender` 是保留旧屏策略的关键。`RootSuspendedAtTheShell` 或 transition 的 `RootSuspendedWithDelay` 会避免提交 fallback；非 transition 的 delayed suspend 可以提交 placeholder。`shouldRemainOnPreviousScreen` 会检查 transition 与 shell 条件；嵌套新边界可显示 fallback 时，不意味着整个已提交界面都等待。调试时记录 render 是否 commit、哪个边界显示 fallback，不要只记录 Promise 状态。

`attachPingListener` 使用 root.pingCache 与 lanes Set 去重，对 wakeable 调用 `.then(ping, ping)`。`pingSuspendedRoot` 最终调用 `markRootPinged` 与 `ensureRootIsScheduled`，不会直接 setState。retryLane 则由 `ReactFiberCompleteWork.js` 在 ScheduleRetry 存在时 claim。把这些调用串起来，才能解释“Promise resolve 后为什么还需要一次 render”。

`useDeferredValue` 读 `updateDeferredValueImpl`。urgent render 且不是 deferred work 时返回 prevValue，请求 deferred Lane、合并 WIP lanes 并标记 skipped update lanes；非 urgent 或正在 deferred work 时使用新 value 并标记收到更新。mount 时可先渲染 initialValue，再安排 deferred render。它不是把 value 延迟固定毫秒，而是把“先展示旧值”与“后台尝试新值”拆成不同工作。

## 常见误解

Transition 的公共入口还负责保存与恢复 `ReactSharedInternals.T`，执行 scope，并处理 scope 返回 thenable 的情况。Reconciler 内部的 `startTransition` 则围绕 Hook queue、optimistic pending state 与 finished thenable 工作。两层同名函数承担不同责任：公共入口建立 transition 上下文，Hook 实现维护 pending 状态与完成通知。阅读源码时如果混用，容易把顶层 API 的行为归到 reducer 内部。

`useDeferredValue` 的 skipped lanes 也不是简单“稍后再跑同一个函数”。urgent render 返回 prevValue，同时申请 deferred Lane 并标记跳过的更新；deferred render 再读取新值。若 urgent 与 deferred 交替到来，React 需要维护 root/WIP Lane 状态，避免旧 deferred 结果覆盖更新的 urgent 结果。因此它既不是定时器，也不能保证只在数据稳定后执行一次。

Suspense 的 retry throttle 同样不应被写成固定产品保证。源码对 fallback 后重试提交有节流路径，用于避免过快闪烁；具体等待与 Lane 状态有关。实验应观察 fallback 是否过早被替换、旧屏保留多久，而不是从一次定时器结果反推出所有环境都使用同一毫秒数。

**误解一：Suspense 捕获 Promise rejection。** pending 使用内部控制流异常；rejected 抛出 reason，通常交给 ErrorBoundary。

**误解二：19.2 推荐在组件里 throw Promise。** 主路径是 `use` 对 thenable 的处理；直接 throw Promise 属于 legacy/deprecated 行为，不应作为新实验默认方案。

**误解三：没有 fallback 就请求失败。** concurrent root 没有边界时可以挂起等待；是否提交取决于模式与边界状态。

**误解四：startTransition 会让数据请求更快。** 它改变未完成 render 的保留与提交策略，不改变网络或 Promise 本身。

**误解五：transition 中所有 Suspense 都不显示 fallback。** shell 等待与已显示的新边界要区分，嵌套内容可能提交 fallback。

**误解六：useDeferredValue 是防抖。** 它没有固定延迟窗口；是否进入 deferred work 由 Lane 与 render 状态决定。

## 小挑战

<details>
<summary>挑战 1：Suspense 边界捕获的是 Promise 吗？</summary>

**验收标准**：能指出 `use` 在 pending 时抛 `SuspenseException`，`handleThrow` 再通过 `getSuspendedThenable` 找回真正的 wakeable。

**参考答案**：不是。`SuspenseException` 是内部控制流对象；`handleThrow` 捕获后从全局状态取回 wakeable，把它加入边界的 retryQueue，而不是把 Promise 当作用户异常交给 ErrorBoundary。

</details>

<details>
<summary>挑战 2：`startTransition` 会让 Promise 更快完成吗？</summary>

**验收标准**：能说明 transition 改变的是悬挂时的提交策略与 `isPending` 状态，不改变数据源本身。

**参考答案**：不会。它给未完成的 render 不同的提交策略：在 shell 中悬挂时通常保留旧 UI，并通过 `isPending` 暴露等待状态；新边界已能显示 fallback 时仍可能显示 fallback。

</details>

## 自测题（先自己想，再展开答案）

做实验时可以增加一个“立即 resolve”的 Promise 与一个“下一拍 resolve”的 Promise 对照。立即 resolve 不代表永远不会看到 fallback，因为 render 发生的时机仍可能早于状态instrumentation；下一拍 resolve 也不代表 transition 一定等待固定时长。记录 use 调用、status 变化、render 开始和 commit，才能把数据状态与 React 调度状态对齐。

另一个边界实验是让 Suspense 内部既有已同步完成的兄弟，又有 pending 子节点。已同步兄弟是否提交、pending 子节点是否进入 fallback，取决于边界与更新类型。不要用“一个 Promise pending 导致整棵组件树都不工作”描述并发 React；unwind 只影响需要捕获的路径，其他工作有自己的 Fiber 状态。

阅读 retryQueue 时还要注意它是 boundary 上的 Set，而不是普通用户 action queue。加入 wakeable 是为了记录需要监听的对象，ping 去重与 retry Lane 则负责后续调度。把它与 Hook 的 update queue 混为一谈，会误以为 Promise resolve 直接执行 reducer。事实上 resolve 之后仍进入 root schedule 与 render。

练习：用同一稳定 Promise 分别做普通挂载与 transition 替换，在 Profiler 中记录 fallback commit、isPending 变化与成功 commit。再用 rejected Promise 验证 ErrorBoundary。最后给缓存 Promise 包一层 ref，比较“每次 render 新建 Promise”和“事件中创建一次”的开发警告及行为。

<details>
<summary>为什么 SuspenseException 不等于 Promise？</summary>

**题目**：为什么 SuspenseException 不等于 Promise？

**答案**：它是 React 内部控制流；真正 wakeable 由模块状态保存，throwException 才能把它加入 retryQueue 并监听。

</details>


<details>
<summary>为什么 Promise resolve 后还要调度？</summary>

**题目**：为什么 Promise resolve 后还要调度？

**答案**：resolve 只提供数据并触发 ping/retry，React 仍需选择 Lane、重新 render 并 commit。

</details>


<details>
<summary>普通更新与 transition shell 挂起有何区别？</summary>

**题目**：普通更新与 transition shell 挂起有何区别？

**答案**：普通更新可提交 fallback；transition shell 通常保留 previous screen，避免用加载态替换已提交 UI。

</details>


<details>
<summary>useDeferredValue 为什么会产生两次 render？</summary>

**题目**：useDeferredValue 为什么会产生两次 render？

**答案**：urgent render 返回旧值并安排 deferred Lane；后台 deferred render 才尝试新值。

</details>


<details>
<summary>demo 的重试按钮与内部 retry 有何区别？</summary>

**题目**：demo 的重试按钮与内部 retry 有何区别？

**答案**：按钮重置错误边界并创建新 Promise；内部 retry 是 wakeable 完成后自动安排 render。

</details>


<details>
<summary>为什么 pending Promise 不应在每个 render 重新创建？</summary>

**题目**：为什么 pending Promise 不应在每个 render 重新创建？

**答案**：thenable 身份不稳定会破坏同位置复用，并产生重复监听；在事件或稳定缓存中创建才能保留明确的请求状态。

</details>

## 小结

- `use` 把 thenable 状态记在对象上：fulfilled 返回、rejected 抛原因、pending 抛内部控制流异常。
- wakeable 被加入 Suspense 边界的 retryQueue，ping 与 retry Lane 负责后续重试。
- transition 保留旧 UI 还是显示 fallback，取决于悬挂位置与边界状态。
- Promise resolve 不等于直接更新组件；仍要走 root schedule、render 与 commit。

## 延伸源码

从 [ReactFiberThenable.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberThenable.js) 的 `trackUsedThenable`、`SuspenseException` 开始，进入 [ReactFiberThrow.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberThrow.js) 的 `throwException`。随后读 [ReactFiberWorkLoop.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberWorkLoop.js) 的 `handleThrow`、`finishConcurrentRender`、`attachPingListener`、`pingSuspendedRoot`、`resolveRetryWakeable`。最后对照 [ReactFiberHooks.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberHooks.js) 的 `updateDeferredValueImpl` 与 `ReactFiberBeginWork.js` 的 `updateSuspenseComponent`。

继续阅读时，可将一次恢复拆成“状态instrumentation、ping/retry、Lane 选择、重新 render、commit”五个日志点。每个点都能在源码找到对应函数，也能在 Performance 中观察相对时间；这样不会把网络完成时间误当成界面可交互时间，也能更清楚区分 Suspense 的内部控制流与用户请求状态。
