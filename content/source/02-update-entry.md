---
title: "一次更新如何进入 React"
slug: "02-update-entry"
order: 2
level: 基础
summary: "区分两条更新入口：root.render 挂到 HostRoot，setState 挂到 Hook 队列。"
demo: demos/demo-state-queue.html
demoTitle: "状态队列重放"
---

## 你会学到

- 区分两条更新入口：`root.render` 挂到 HostRoot，`setState` 挂到 Hook 队列。
- 追踪 `requestUpdateLane` → `enqueueUpdate` → `scheduleUpdateOnFiber` 的主路径。
- 解释 eager bailout 为什么能跳过渲染，以及更新对象为什么仍按顺序保留。
- 分清「入队」「调度」「render」「commit」四个不同时刻。

## 先看现象：点击一次，DOM 没变，但工作已经排好了

一次点击里连调三次 `setCount(c => c + 1)`，组件只渲染一次却加了 3；换成三次 `setCount(count + 1)`，结果往往只加 1。两种写法的 DOM 更新时刻看起来一样，但队列里发生的事完全不同。

## 阅读前

点击按钮后，`setCount(count + 1)` 并没有直接修改网页。它只是投递一个更新：更新进入某个 Fiber 的队列，React 找到所属根，标记待处理 Lane，再决定何时开始渲染。`root.render` 也走相近的根更新路径。理解这条路径，才能解释批量更新、相同状态提前退出，以及同步与并发调度的差别。

阅读前应了解闭包、事件循环、微任务，以及上一章的 Element。你不需要先掌握完整 Lane 算法，只需把它看作带优先级的更新标记。本文核对的是 `v19.2.0`。

## 架构图：两条入口，汇合到根调度

![一次更新的渲染管线](../diagrams/render-pipeline.svg)

| 入口 | 源码位置 | 更新挂载点 |
| --- | --- | --- |
| `createRoot(container).render(element)` | `ReactDOMRoot.js` | HostRoot Fiber 的类更新队列 |
| 函数组件 `setState` | `ReactFiberHooks.js` | 当前组件 Fiber 的 Hook 队列 |

两者都最终调用 `scheduleUpdateOnFiber`，但“更新先放在谁身上”不同。HostRoot 的根更新描述整棵应用的新元素；Hook 更新描述某个组件状态如何变化。不能把 Hook 环形队列直接等同于类组件或 HostRoot 的队列实现。

## 真实源码路径和函数表

两条入口在 `scheduleUpdateOnFiber` 汇合；先分清更新先挂在谁身上，再追它们如何被选中。

| 相对路径 | 函数 | 职责 |
| --- | --- | --- |
| `packages/react-dom/src/client/ReactDOMRoot.js` | `createRoot` | 校验容器并创建 ConcurrentRoot |
| `packages/react-dom/src/client/ReactDOMRoot.js` | `ReactDOMRoot.prototype.render` | 调用 `updateContainer` |
| `packages/react-reconciler/src/ReactFiberReconciler.js` | `createContainer` | 创建并返回 FiberRoot |
| `packages/react-reconciler/src/ReactFiberRoot.js` | `createFiberRoot` | 创建 FiberRoot 与初始 HostRoot Fiber |
| `packages/react-reconciler/src/ReactFiberReconciler.js` | `updateContainer` | 读取 `container.current` 并请求 Lane |
| `packages/react-reconciler/src/ReactFiberReconciler.js` | `updateContainerImpl` | 创建根更新、入队并请求根调度 |
| `packages/react-reconciler/src/ReactFiberHooks.js` | `dispatchSetState` | 为 Hook 状态请求 Lane |
| `packages/react-reconciler/src/ReactFiberHooks.js` | `dispatchSetStateInternal` | 急切计算、入队或提前退出 |
| `packages/react-reconciler/src/ReactFiberConcurrentUpdates.js` | `getRootForUpdatedFiber` | 沿 return 链找到 HostRoot |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `requestUpdateLane` | 根据根类型、transition、事件等选择 Lane |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `scheduleUpdateOnFiber` | 标记根更新并安排工作 |
| `packages/react-reconciler/src/ReactFiberRootScheduler.js` | `scheduleCallback` | 把并发任务交给 scheduler |

## 精选短代码：根更新的最小骨架

只读这一个事实：根更新的 payload 是 element，Lane 在入队之前就已确定；这里没有执行组件。

源文件：`packages/react-reconciler/src/ReactFiberReconciler.js`

```js
const current = container.current;
const lane = requestUpdateLane(current);
updateContainerImpl(
  current,
  lane,
  element,
  container,
  parentComponent,
  callback,
);
return lane;
```

`container` 不是浏览器容器元素，而是包含 FiberRoot 信息的内部对象。`container.current` 指向当前已提交的 HostRoot Fiber。`updateContainerImpl` 随后创建更新，把 `{element}` 放入 `update.payload`，调用 `enqueueUpdate`，再调用 `scheduleUpdateOnFiber(root, rootFiber, lane)`。

`createFiberRoot` 则建立循环关联：`root.current` 是初始 HostRoot Fiber，这个 Fiber 的 `stateNode` 又指回 FiberRoot。根对象保存容器、错误回调、pending/suspended/pinged lanes 等全局信息；HostRoot Fiber 保存根状态元素和更新队列。

## Lane 在哪里引入

`dispatchSetState` 与 `updateContainer` 都调用 `requestUpdateLane(current)`。在并发根中，transition 更新会进入 transition lane；其他更新根据当前更新优先级得到离散、连续或默认 lane。DOM 事件系统通过 `ReactDOMUpdatePriority.js` 维护当前事件优先级，`ReactEventPriorities.js` 再把事件优先级映射为 lane 数值。

因此，“点击事件优先级”与“某个组件状态”不是同一层概念：前者帮助选择 Lane，后者通过更新队列决定新状态。Lane 是位掩码，不是 setTimeout 延时，也不是永远先到先得的队列。

## Hook 更新的 eager bailout

源文件：`packages/react-reconciler/src/ReactFiberHooks.js`，节选逻辑。

```js
const currentState = queue.lastRenderedState;
const eagerState = lastRenderedReducer(currentState, action);
update.hasEagerState = true;
update.eagerState = eagerState;
if (is(eagerState, currentState)) {
  enqueueConcurrentHookUpdateAndEagerlyBailout(fiber, queue, update);
  return false;
}
```

当队列为空时，React 可以提前运行 reducer 一次。如果结果与当前状态使用 `Object.is` 语义相同，就把更新入队但不安排新的渲染。这个优化不等于“组件从此不再渲染”：父组件更新、context 变化或 reducer 变化时仍可能重新执行。

多个连续更新不会被立即合并成一个最终数字。它们按顺序进入环形 pending 队列；render 阶段 `updateReducerImpl` 才根据本轮 lanes 处理。若一次事件中多次 setState，自动批处理让它们共享工作机会，但源码里的更新对象仍保留顺序。

## 更新队列保留顺序，Lane 决定本轮处理范围

Hook 更新对象包含 `lane`、`action`、`next` 以及 eagerState 等字段。`next` 构成环形 pending 队列，action 可以是值或函数。render 阶段从 baseState 开始，按队列顺序调用 reducer；函数 action 会基于前一个结果计算，而不是都基于点击瞬间的闭包值。这就是连续调用 `setCount(c => c + 1)` 能够累加的基础。

Lane 并不删除“不属于本轮”的更新。`updateReducerImpl` 会跳过未选中的 lane，并把它们保留到后续处理；已经处理的更新从队列中移除，baseState 前进。高优先级插入时，React 可能重建工作栈并基于新队列重新计算，所以 render 结果不能被简单理解为“来一个更新就追加一次日志”。

HostRoot 更新队列也区分 lane，但实现位于 `ReactFiberClassUpdateQueue.js`。`processUpdateQueue` 转移 pending 队列、应用选中更新、记录 callback，并保留剩余 lanes。Hook 队列与根队列都使用链表，却不能因为形状相似就认为处理函数相同。

## 根调度的微任务与 Scheduler 分工

`ensureRootIsScheduled` 会检查已有回调、挂起 lane、过期工作和 root 状态，避免重复安排同一个根。`scheduleImmediateRootScheduleTask` 通常通过微任务执行 `processRootScheduleInMicrotask`，由它决定需要处理哪些 lanes，并进一步选择同步或 Scheduler 路径。这个间接层使 React 能在真正开始前重新评估优先级。

`scheduleCallback` 在 DEV 的 `act` 作用域中还有特殊队列；普通浏览器并发任务则调用 `Scheduler_scheduleCallback`。Scheduler 只负责到时执行、检查是否让出和排队，不理解组件状态。回到 reconciler 后，`performWorkOnRootViaSchedulerTask` 才再次选 lanes 并调用 `performWorkOnRoot`。

因此，看到 setState 后没有立即改变 DOM，并不能直接断言“一定是 setTimeout”。同步 lane、微任务、Scheduler callback、自动批处理和 commit 阶段都可能影响可观察时刻。调试时应记录调用栈和时间点，而不是只比较事件回调结束与日志出现的先后。

## 中断、重放与重新计算

并发 render 在 Fiber 之间检查 `shouldYield`。让出后，工作循环状态与 WIP 可以保留；若 root 或 lanes 改变，`renderRootConcurrent` 会丢弃旧栈并调用 `prepareFreshStack`。新栈仍从 current 建立，已提交状态不会被未完成 WIP 覆盖。

如果 render 期间又发生更新，`markRootUpdated` 会把新 lane 加入根待处理集合，调度逻辑决定是继续当前工作、稍后追加，还是重建更高优先级工作。React 不会在一次渲染中承诺把所有未来更新都算完；它只需要在当前 lanes 下产生一致候选树。

同步入口 `flushSync` 会提高当前批处理上下文的离散优先级并刷新同步根工作，但不应被理解为“所有 React 生命周期都变成同步 API”。passive effect 的冲刷、浏览器绘制和 Scheduler 各自仍有规则。阅读源码时，要区分 flushSync 调用点、performSyncWorkOnRoot 和最终 commit 三个层次。

## render 阶段更新与普通事件更新

普通 `setState` 在事件处理器中入队并调度；render 阶段更新则由 `isRenderPhaseUpdate` 分支处理，走 `enqueueRenderPhaseUpdate`。这种更新常用于同一组件在 render 中根据props调整状态，但不能据此认为“render 中调用任意 setState 都是推荐写法”。对其他组件的嵌套 render 更新会触发开发警告。

开发与生产构建都保留更新协议，但开发版增加嵌套更新、action 类型和调试信息检查。排查更新来源时，开发断点能看到 `startUpdateTimerByLane`、DevTools 标记与 owner 信息；生产构建不能依赖这些诊断路径存在。

## 调用链：从更新到 render，再到 commit

```mermaid
sequenceDiagram
  participant U as setState/root.render
  participant Q as Fiber 更新队列
  participant W as WorkLoop
  participant S as Scheduler
  participant C as Commit
  U->>Q: requestUpdateLane + enqueue
  Q->>W: scheduleUpdateOnFiber
  W->>S: 非同步任务 scheduleCallback
  S-->>W: 回调到期或应当让出
  W->>W: prepareFreshStack 创建 WIP
  W->>C: render 完成后提交
  C->>C: mutation 阶段 root.current = finishedWork
```

同步 lane 通常不创建普通 Scheduler 任务，而通过微任务路径尽快刷新；并发任务通过 `scheduleCallback` 进入 Scheduler。准确说法是“根调度先经微任务决定要做什么”，不是所有 setState 都必然异步，也不是所有更新都直接调用 `performWorkOnRoot`。

render 阶段从 `root.current` 创建 work-in-progress，计算新树但不提交 DOM。commit 分为 before mutation、mutation、layout 等阶段；mutation 阶段执行 `root.current = finishedWork`，随后才进入 layout。因此 current 表示已提交树，WIP 表示正在构建的候选树。

## 配套教学 demo：操作与预测

先预测：连续 enqueue 三个 action 后，baseState 何时前进？未选中的 Lane 是消失还是保留？再用 StateQueueDemo 单步验证。

打开 `../examples/StateQueueDemo.tsx`，依次提交 A、B、C 三个更新，再单步观察 baseState、pending 队列和每个 action 如何产生下一个状态。预测：未处理时 action 仍在队列；处理一个后，baseState 前进；同轮未选中的 lane 会保留，而不是消失。

这个 demo 是 Hook 队列重放模型，不是源码实现。它简化了 eagerState、并发重基、transition 纠缠和调度恢复。不要把 demo 中“一步等于一次完整 React 渲染”的节奏当成真实时间线。

## 用 dev server breakpoint/console 验证

运行开发服务器，在 Sources 搜索 `dispatchSetStateInternal` 和 `scheduleUpdateOnFiber` 下条件断点。点击 demo 外的示例按钮，依次观察 `fiber.tag`、`queue`、`lane`、`root.pendingLanes`；再继续到 `prepareFreshStack`，比较 `root.current` 与 `workInProgressRoot`。在 `root.current = finishedWork` 处暂停，可以清楚看到提交切换点。

Console 可做一个最小实验：对同一状态重复设置原值，用 React DevTools Profiler 或组件日志观察是否安排新 render；再设置新值并连续调用两次。要区分“日志没出现”与“源码走了哪个分支”，后者必须靠断点。项目加载的是 Vite 开发构建，函数位置可能在预构建产物或 source map 中。

## 常见误解

- **setState 直接执行组件。** 错。它入队并请求调度，组件在 render 阶段执行。
- **相同 state 的更新被丢弃。** 更准确地说，它可能留在队列中，但通过 eager bailout 不额外安排渲染。
- **Lane 就是时间戳。** 错。它是优先级位掩码；超时处理是另一层调度策略。
- **root.current 在 render 开始时切换。** 错。WIP 先构建，提交的 mutation 阶段才切换。
- **所有更新都经 Scheduler 回调。** 同步根工作通常走微任务刷新路径。

## 小挑战

<details>
<summary>挑战 1：`setCount(sameValue)` 没有触发 render，是更新被丢掉了吗？</summary>

**验收标准**：能说出 eagerState 与 `Object.is` 比较的关系，并指出父组件更新或 context 变化仍可能让组件重新渲染。

**参考答案**：不是简单丢弃。队列为空时 React 提前执行 reducer，若 `eagerState` 与 `lastRenderedState` 在 `Object.is` 语义下相等，就入队但跳过安排渲染。

</details>

<details>
<summary>挑战 2：`root.current` 在 render 开始时还是结束时切换？</summary>

**验收标准**：能区分 render 阶段构建 WIP 与 commit mutation 阶段的 `root.current = finishedWork`。

**参考答案**：commit 的 mutation 阶段才切换。render 从 `root.current` 建立 WIP 候选树，已提交视图在切换前保持不变。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>`root.render` 的更新挂在哪里？</summary>

**题目**：`root.render` 的更新挂在哪里？

**答案**：HostRoot Fiber 的更新队列，payload 保存新 element。

</details>

<details>
<summary>Hook Fiber 如何找到根？</summary>

**题目**：Hook Fiber 如何找到根？

**答案**：`getRootForUpdatedFiber` 沿 return 链找到 HostRoot，再取其 stateNode。

</details>

<details>
<summary>Lane 在何处引入？</summary>

**题目**：Lane 在何处引入？

**答案**：`requestUpdateLane`，由根更新入口或 Hook dispatch 调用。

</details>

<details>
<summary>为什么 `setState(sameValue)` 可能没有 render？</summary>

**题目**：为什么 `setState(sameValue)` 可能没有 render？

**答案**：eagerState 与当前状态 Object.is 相等，走不安排渲染的快速路径。

</details>

<details>
<summary>current 与 WIP 何时交换？</summary>

**题目**：current 与 WIP 何时交换？

**答案**：render 构建 WIP，commit mutation 阶段把 root.current 指向 finishedWork。

</details>

## 小结

- `root.render` 把新 element 放入 HostRoot 更新队列；`setState` 把 action 放入 Hook 环形队列。
- 两者都调用 `requestUpdateLane` 与 `scheduleUpdateOnFiber`，但更新挂载点不同。
- 相同值的 eager bailout 可以省掉一次渲染，更新对象仍按顺序留在队列中。
- 同步 lane 常走微任务刷新，并发任务经 Scheduler；看到 DOM 未变不能反推「没有工作」。

## 源码延伸阅读

- [DOM Root 创建与 render](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom/src/client/ReactDOMRoot.js)
- [createContainer 与 updateContainer](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberReconciler.js)
- [FiberRoot 初始化](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberRoot.js)
- [Hook dispatch 与 eager bailout](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberHooks.js)
- [根调度入口](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberWorkLoop.js)
- [Scheduler 桥接](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberRootScheduler.js)
- [DOM 更新优先级](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom-bindings/src/client/ReactDOMUpdatePriority.js)
