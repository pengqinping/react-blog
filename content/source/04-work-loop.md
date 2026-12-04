---
title: "工作循环：beginWork 与 completeWork"
slug: "04-work-loop"
order: 4
level: 进阶
summary: "用 performUnitOfWork 的两个分支解释「向下」与「向上」是如何交替的。"
demo: demos/demo-fiber-tree.html
demoTitle: "Fiber 深度优先遍历"
---

## 你会学到

- 用 `performUnitOfWork` 的两个分支解释「向下」与「向上」是如何交替的。
- 读懂 `beginWork` 先判断 bailout、再按 tag 分派的固定顺序。
- 说明 `completeWork` 如何准备宿主结果，并用 `bubbleProperties` 向上汇总。
- 解释同步与并发工作循环的差异，以及让出检查发生在什么粒度。

## 先看现象：断点里没有递归栈，只有反复出现的同一个函数

在 `performUnitOfWork` 上下断点，连续点击几次：有时下一站是 `child`，有时直接跳到 `sibling`，有时沿 `return` 回到祖先。调用栈深度几乎没有增长。React 没有把组件树交给 JavaScript 递归栈，而是把「先序进入、后序完成」写成了循环状态。

## 阅读前

上一章知道了 Fiber 的指针结构，本章回答“循环如何驱动它们”。一次 render 不是简单地递归调用所有组件，而是反复执行 `performUnitOfWork`：begin 阶段产生孩子，complete 阶段收尾并寻找下一个兄弟或祖先。理解这两个阶段，才能把 Hook、context、bailout 和 DOM 实例放回正确时间线。

阅读前应熟悉 Fiber 的 current/WIP 与 flags。本文以 `v19.2.0` 为准，并特别区分 render 与 commit：这里主要讲 render；commit 是另一组按 flags 遍历和修改宿主树的函数。

## 架构图与调用链：向下开始，向上完成

![render 与 commit 工作管线](../diagrams/render-pipeline.svg)

```mermaid
flowchart TD
  A[workLoopSync / concurrent loop] --> B[performUnitOfWork]
  B --> C[beginWork current WIP lanes]
  C -->|返回 child| D[workInProgress = child]
  D --> B
  C -->|返回 null| E[completeUnitOfWork]
  E --> F[completeWork]
  F --> G[bubbleProperties]
  G -->|有 sibling| H[处理 sibling]
  H --> B
  G -->|无 sibling| I[沿 return 上溯]
  I --> F
  F --> J[RootCompleted]
  J -.尚未提交.-> K[commit 阶段]
```

## 真实源码路径和函数表

从 `workLoopSync` 的最小循环进入 `performUnitOfWork` → `beginWork` → `completeUnitOfWork`；第一遍先跳过 suspend/error 的 unwind 路径。

| 相对路径 | 函数 | 职责 |
| --- | --- | --- |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `workLoopSync` | 不检查让出，持续处理 WIP |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `workLoopConcurrentByScheduler` | 在 `shouldYield` 前持续处理 |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `performUnitOfWork` | 调用 beginWork，选择 child 或 complete |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `completeUnitOfWork` | complete、转 sibling、沿 return 上溯 |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `unwindUnitOfWork` | 处理 suspend/error 的展开路径 |
| `packages/react-reconciler/src/ReactFiberBeginWork.js` | `beginWork` | 检查更新、bailout，再按 tag 分派 |
| `packages/react-reconciler/src/ReactFiberBeginWork.js` | `updateFunctionComponent` | 通过 renderWithHooks 执行函数组件 |
| `packages/react-reconciler/src/ReactFiberBeginWork.js` | `updateHostRoot` | 处理根更新队列并取得新 element |
| `packages/react-reconciler/src/ReactFiberBeginWork.js` | `reconcileChildren` | 选择挂载或更新子 Fiber |
| `packages/react-reconciler/src/ReactFiberBeginWork.js` | `bailoutOnAlreadyFinishedWork` | 判断整个子树能否跳过 |
| `packages/react-reconciler/src/ReactFiberCompleteWork.js` | `completeWork` | 按 tag 完成节点与宿主实例准备 |
| `packages/react-reconciler/src/ReactFiberCompleteWork.js` | `bubbleProperties` | 汇总 childLanes、flags 与 subtreeFlags |

`beginWork` 在文件底部导出，函数本身是普通声明；搜索源码时不要只找 `export function beginWork`。

## 精选短代码：最小工作循环

这个循环只有两件事：条件是 WIP 非空，循环体是 `performUnitOfWork`。并发版只多一个 `!shouldYield()`；让出发生在 Fiber 之间，不会把组件函数拦腰截断。

源文件：`packages/react-reconciler/src/ReactFiberWorkLoop.js`

```js
function workLoopSync() {
  // Perform work without checking if we need to yield between fiber.
  while (workInProgress !== null) {
    performUnitOfWork(workInProgress);
  }
}
```

并发循环同样简单，只多一个 `!shouldYield()` 条件。让出检查发生在 Fiber 之间，而不是在任意一行 JavaScript 中间暂停组件函数。同步循环不检查 Scheduler 让出，因此不能被描述成与并发 loop 完全相同。

`performUnitOfWork` 取 `unitOfWork.alternate` 作为 current，调用 `beginWork`。若返回 child，就把 WIP 指针移到孩子；若返回 null，则对当前节点调用 `completeUnitOfWork`。无论哪条路，都没有为整棵树建立递归调用栈。

## beginWork：先判断要不要做，再按类型执行

beginWork 首先比较 current 的 memoizedProps 与 WIP 的 pendingProps，检查 legacy context、开发热更新类型变化、当前 lanes 的更新以及 DidCapture。没有工作时可提前 bailout；有工作时进入 tag 分派。

函数组件走 `updateFunctionComponent`，核心是 `renderWithHooks`。Hook 状态队列在这里处理，组件函数在这里执行，返回的 children 再交给 `reconcileChildren`。HostRoot 走 `updateHostRoot`，先处理根更新队列，从 `nextState.element` 获得应用元素；HostComponent 则处理文本特例、ref 和 children。

`reconcileChildren` 的分支很短：current 为 null 时调用 `mountChildFibers`，不追踪插入副作用；current 存在时调用 `reconcileChildFibers`，比较旧孩子与新 children，并记录 Placement、ChildDeletion、Update 等工作。它返回 child 链表，不会直接完成整个浏览器 DOM 更新。

## completeWork：准备结果并向上冒泡

completeWork 按 tag 收尾。函数类节点通常没有独立宿主实例，重点之一是 `bubbleProperties`。HostComponent 在 mutation renderer 中：

- 已有 stateNode 且 props 改变时，调用本文件的 `updateHostComponent` 标记 Update；此函数并不执行真正的 DOM 属性提交。
- 首次挂载时通过 host config 的 `createInstance` 创建尚未接入文档的宿主实例，调用 `appendAllChildren` 组装孩子，并把实例保存到 `stateNode`。
- `finalizeInitialChildren` 可为需要提交阶段处理的渲染器标记 Update，例如 DOM 的自动聚焦。

因此，“render 完全不碰 DOM 对象”过于绝对。准确边界是：render/complete 可以创建和组装 detached host instance，但把新树插入文档、删除旧节点、修改已提交 DOM 属性等 mutation 发生在 commit。未提交的候选树不能提前改变用户屏幕。

`bubbleProperties` 遍历孩子，把孩子的 `lanes/childLanes` 合并为父的 childLanes，把孩子的 `flags/subtreeFlags` 合并为 subtreeFlags，并修复 child.return。正常完成会冒泡全部本轮效果；bailout 时只冒泡 StaticMask，因为动态效果只属于一次 render/commit。

## 用一个小树走完正常流程

设根节点下有 A 与 B，A 返回一个子节点 C。第一次 performUnitOfWork 处理根，beginWork 返回 A；第二次处理 A，beginWork 返回 C；第三次处理 C，beginWork 返回 null，于是 complete C。complete C 后没有 sibling，completedWork 沿 return 变为 A，循环继续 complete A。A complete 后发现 sibling B，下一次 performUnitOfWork 才处理 B。

这说明 complete 的次数不一定等于 begin 时“组件函数执行”的次数。没有 child 的节点会在同一轮 begin 后立即 complete；bailout 节点也可能没有执行组件函数，却仍要完成结构维护。阅读日志时，应记录 beginWork、completeWork 与组件函数三类事件，不能把它们混成一个“渲染次数”。

到达根后，workInProgress 被置空，RootCompleted 表示当前 lanes 的 render 结束。后续代码还要检查退出状态、错误恢复、是否等待 Suspense 或 prerender，再决定提交。工作循环本身不负责浏览器绘制，也不保证完成 RootCompleted 后马上调用 layout effect。

## 中断与 unwind 为什么不等于普通 complete

Scheduler 让出只是暂停在 Fiber 边界，当前 WIP 可继续；suspend 或 error 则通过异常路径展开工作栈。`completeUnitOfWork` 检查 Incomplete flag，若孩子未完成，会调用 `unwindUnitOfWork` 而不是对祖先执行普通 complete。这样可避免把不完整子树误当作已成功构建。

边界处理可能产生新的 child，使工作循环重新进入 begin；普通并发让出后重新进入时，则从已有 workInProgress 继续。两者都体现“可恢复”，但恢复语义不同。调试 suspend 时，只观察 shouldYield 无法解释全部行为，还需要查看 `workInProgressSuspendedReason`、抛出值和边界捕获。

开发构建中的额外校验与 profiling 包装可能改变调用栈外观，但不应改变正常阶段边界。生产构建去掉这些包装后，断点数量和函数名可能更少；不能根据开发版调用层级推断生产版可观察 API。

## bubbleProperties 的一个具体例子

假设 B 子树中有一个 Passive 和一个 Placement，C 子树中有一个 Update。正常完成时，B 的 flags 与 subtreeFlags 会包含 Passive 和 Placement，C 包含 Update；继续向上冒泡后，共同祖先的 subtreeFlags 可以提示 commit 在相关 mask 下检查这棵树。lanes 也按同样方式从孩子汇总到 childLanes。

如果某个父节点 bailout，其 child 指针与 alternate.child 相同，`bubbleProperties` 只传播 StaticMask。原因是上一轮动态效果已经完成，不应在下一轮重复执行；但“这个 Fiber 使用 passive effect”等静态事实仍要保留，供将来卸载或跳过遍历时判断。

这也是 commit 能跳过无关子树的基础：subtreeFlags 为某个阶段 mask 提供汇总信号。它并不等于“没有任何 flags 就完全不看节点”，具体提交阶段仍会结合 tag、deletions 和 renderer 能力分支处理。

## 为什么 begin 与 complete 不能随意合并

begin 需要父节点先确定 children，才能创建或复用 child Fiber；complete 则需要孩子的 memoized state、flags 和宿主实例已经就绪，才能向父节点冒泡。把两者合并会破坏自底向上的汇总顺序，也让 child/sibling/return 的显式栈失去意义。

宿主实例创建是典型的下沉约束：父 HostComponent 的 complete 要把已创建的孩子实例组装起来，因此必须等待孩子先 complete。反过来，组件的 begin 只负责产生下一层描述，不应提前假设孩子的最终状态。

这个阶段划分也解释了一个常见性能误区：减少组件函数调用次数与减少工作循环访问次数不是同一指标。bailout 可以跳过 beginWork，但父节点仍可能 clone children、complete 节点并冒泡信息。优化时应同时观察组件执行、Fiber 访问和 commit flags，而不是只看一个计时数字。

## 为什么有时能跳过整棵子树

`bailoutOnAlreadyFinishedWork` 检查 `renderLanes` 是否与 `workInProgress.childLanes` 有交集。没有交集时，还要考虑父级 context 是否通过惰性传播给孩子。若仍无工作，返回 null，当前节点直接进入 complete，孩子不执行 beginWork。

如果节点自身没有更新、孩子却有 lanes，则调用 `cloneChildFibers`，继续向下找到真正需要工作的节点。这里跳过的是 beginWork，不是简单地把孩子从树中删掉；后续 complete 仍需维护树结构和汇总信息。

常见触发因素包括 props 引用相同、没有选中该节点的更新、context 未变化，以及 memo 等比较结果。要注意：父组件重新执行不代表所有孩子都重新执行；反过来，state 更新被 eager bailout，也不代表该组件永远不会因别的原因再渲染。

## 从 RootCompleted 到 commit

工作循环到达根并设置 RootCompleted，只表示候选树构建完成。`performWorkOnRoot` 随后根据退出状态决定是否 finish/commit。commit 再依据 Placement、Update、ChildDeletion 等 flags 执行宿主变更；mutation 阶段把 `root.current` 切换到 finishedWork，layout 阶段处理相应工作。

开发构建的 `runWithFiberInDEV`、调试字段、额外类型检查和 profiling 分支会影响断点体验；生产构建去掉开发路径。无论哪种构建，current/WIP 的职责和 render/commit 的边界都不变。

## 配套教学 demo：操作与预测

打开 FiberTreeDemo，先在纸上写出每个节点 begin/complete 的预测顺序，再逐步执行并对照。

打开 `../examples/FiberTreeDemo.tsx`，先单步走过一棵有 child 与 sibling 的树。预测：beginWork 返回 child 时不会 complete 当前节点；complete 后先访问 sibling；兄弟链耗尽才沿 return 上溯。再构造一个只有深层孩子有 lanes 的情况，预测父节点 bailout 后是否仍会 clone children 并继续向下。

demo 是工作循环顺序模型，不执行真实组件、Hook、Scheduler 或 DOM。它把“选择下一个 Fiber”可视化，不能模拟 suspend 后的完整 replay/unwind，也不能证明性能收益。

## 用 dev server breakpoint/console 验证

在开发服务器 Sources 搜索 `performUnitOfWork`、`beginWork`、`completeUnitOfWork` 和 `bubbleProperties`。在 performUnitOfWork 记录 `unitOfWork.tag/key`，在 completeUnitOfWork 记录 sibling 与 return 的选择；对同一棵树观察完整深度优先序列。

为了验证 bailout，给子组件相同 props，并让只有另一个兄弟触发更新。观察 `bailoutOnAlreadyFinishedWork` 是否返回 null，以及 `cloneChildFibers` 是否在孩子有工作时运行。为了验证 render/commit 边界，在 `createInstance` 与 commit mutation 处分别暂停，比较 detached 节点是否已出现在 `document` 中。Vite 可能加载预构建模块，需要 source map 辅助定位。

## 常见误解

- **beginWork 一定执行组件。** 错。它可能先 bailout，只有进入具体 update 分支才执行。
- **completeWork 就是 commit。** 错。它属于 render 收尾，真正宿主提交在后续 commit 阶段。
- **render 从不创建 DOM 元素。** 不准确。可以创建 detached 实例，但不能提前提交到文档。
- **bailout 后孩子全部消失。** 错。有子树工作时会 clone children 并继续。
- **当前版本仍用 firstEffect 链。** 错。19.2.0 使用 flags、subtreeFlags 与 deletions。

## 小挑战

<details>
<summary>挑战 1：`beginWork` 返回 null 之后，工作循环怎么找到下一个工作单元？</summary>

**验收标准**：能说出进入 `completeUnitOfWork`，完成后优先 sibling，没有则沿 return 上溯。

**参考答案**：返回 null 表示当前节点没有孩子，于是调用 `completeUnitOfWork`。它完成当前节点后检查 sibling；有则转入兄弟，没有则把 completedWork 设为 returnFiber 继续完成祖先，直到根。

</details>

<details>
<summary>挑战 2：「没有更新」的子树为什么可以直接跳过？</summary>

**验收标准**：能同时列出三个条件：没有选中本轮 lanes 的更新、childLanes 与 renderLanes 无交集、context 传播无需继续。

**参考答案**：当本节点无选中 lane 的更新、后代 lanes 与本轮 renderLanes 不相交，且没有 context 需要传播时，bailout 分支可以跳过整棵子树，避免无意义的 begin 调用。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>performUnitOfWork 的两种下一步是什么？</summary>

**题目**：performUnitOfWork 的两种下一步是什么？

**答案**：beginWork 返回 child 则向下，否则 complete 当前节点。

</details>

<details>
<summary>complete 后无 sibling 怎么办？</summary>

**题目**：complete 后无 sibling 怎么办？

**答案**：把 completedWork 设为 returnFiber，继续 complete 祖先。

</details>

<details>
<summary>什么条件下可跳过整个子树？</summary>

**题目**：什么条件下可跳过整个子树？

**答案**：没有选中当前 lanes 的更新，且 childLanes 与 renderLanes 无交集，context 传播检查也无需继续。

</details>

<details>
<summary>`bubbleProperties` 汇总什么？</summary>

**题目**：`bubbleProperties` 汇总什么？

**答案**：孩子 lanes/childLanes、flags/subtreeFlags，并修复 return 指针。

</details>

<details>
<summary>detached DOM 实例在何时创建？</summary>

**题目**：detached DOM 实例在何时创建？

**答案**：通常在 completeWork 的 HostComponent 挂载分支；接入文档在 commit。

</details>

## 小结

- `performUnitOfWork` 在 begin 返回 child 时向下，否则进入 complete。
- beginWork 先判断是否需要工作，再按 Fiber tag 分派；completeWork 准备结果并向上汇总。
- `bubbleProperties` 把后代 lanes 与 flags 汇总到祖先，让 commit 能跳过空子树。
- 同步循环不检查让出；并发循环在 Fiber 之间检查 `shouldYield`。

## 源码延伸阅读

- [performUnitOfWork 与 completeUnitOfWork](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberWorkLoop.js)
- [beginWork、reconcileChildren 与 bailout](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberBeginWork.js)
- [completeWork 与 bubbleProperties](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberCompleteWork.js)
- [提交阶段工作](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberCommitWork.js)
- [Effect flags](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberFlags.js)
