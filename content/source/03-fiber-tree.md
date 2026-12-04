---
title: "Fiber：可中断的工作单元"
slug: "03-fiber-tree"
order: 3
level: 基础
summary: "用 child/sibling/return 三个指针复现一次深度优先遍历。"
demo: demos/demo-fiber-tree.html
demoTitle: "Fiber 深度优先遍历"
---

## 你会学到

- 用 `child`/`sibling`/`return` 三个指针复现一次深度优先遍历。
- 读懂 `FiberNode` 的四组字段：身份类型、输入输出、工作位置、效果优先级。
- 解释 `createWorkInProgress` 如何复用 alternate 并清空上一轮动态效果。
- 区分 FiberRoot 与 HostRoot Fiber，以及 `flags` 与旧版 effect list 的差别。

## 先看现象：同一个组件，调试器里出现了两个 Fiber

Profiler 里同一个组件出现两条记录；断点里两个 Fiber 的 `type` 相同，地址却不同；在 `root.current = finishedWork` 前后，同一个 DOM 节点对应的 Fiber 引用发生了切换。这正是双缓冲在工作，而不是组件被创建了两次。

## 阅读前

递归调用组件很直观，但递归栈会随树深度增长，也难以在任意函数边界暂停。Fiber 把一次组件工作拆成显式节点，并用 `child/sibling/return` 三个指针保存遍历位置。React 不需要为整棵组件树保留一条 JavaScript 调用栈，就能继续上次离开的工作单元。

阅读前应理解链表、树、栈和位运算。Element 是输入描述，Fiber 是 React 的工作结构；一个组件在不同阶段可能对应 current 与 WIP 两个 Fiber。本章以 `v19.2.0` 的 `ReactFiber.js`、`ReactInternalTypes.js` 和 `ReactFiberFlags.js` 为基准。

## 架构图：用三个指针表示树

![Fiber 节点与链表结构](../diagrams/fiber-tree.svg)

```text
          return
HostRoot ───────► App
  │               │ child
  │               ▼
  │             Header ──sibling──► List ──sibling──► Footer
  │                              │ child
  │                              ▼
  │                            ItemA ──sibling──► ItemB
  │
  └── current.alternate ── WIP.alternate ── current
```

`return` 是完成当前工作后回到的节点，可理解为当前树中的父节点；`child` 指向第一个孩子；`sibling` 指向下一个兄弟。没有 `parent` 字段。深度优先时先进入 child；孩子完成后沿 sibling 前进；没有 sibling 时不断沿 return 上溯。

## 真实源码路径和函数表

先读 `FiberNode` 字段初始化 → `createWorkInProgress` 复用 → `ReactFiberFlags` 阶段 mask；不要把 `tag` 当成组件名。

| 相对路径 | 函数或类型 | 职责 |
| --- | --- | --- |
| `packages/react-reconciler/src/ReactFiber.js` | `FiberNode` | 初始化单个 Fiber 的全部核心字段 |
| `packages/react-reconciler/src/ReactFiber.js` | `createFiber` | 按 tag、props、key、mode 创建节点 |
| `packages/react-reconciler/src/ReactFiber.js` | `createWorkInProgress` | 复用 alternate，建立双缓冲工作节点 |
| `packages/react-reconciler/src/ReactInternalTypes.js` | `Fiber` | 权威字段语义与类型说明 |
| `packages/react-reconciler/src/ReactInternalTypes.js` | `BaseFiberRootProperties` | FiberRoot 的 current 与调度字段 |
| `packages/react-reconciler/src/ReactWorkTags.js` | `FunctionComponent`、`HostRoot` 等 | 区分节点类型 |
| `packages/react-reconciler/src/ReactFiberFlags.js` | `Placement`、`Update`、`Passive` 等 | 标记本节点或子树需要的提交工作 |
| `packages/react-reconciler/src/ReactFiberFlags.js` | `MutationMask`、`LayoutMask`、`StaticMask` | 按阶段筛选 flags |

tag 决定 beginWork/completeWork 如何解释 `stateNode`、`memoizedState` 和 `updateQueue`。例如 HostRoot 的 stateNode 是 FiberRoot，HostComponent 的 stateNode 通常是宿主实例，函数组件状态则通过 Hook 链表组织。不能用一套字段类型解释所有 tag。

## 精选短代码：复用 WIP 时重置本轮效果

这段只做一件事：复用 alternate 时重置 `flags`、`subtreeFlags`、`deletions`，让上一轮效果不泄漏到本轮。

源文件：`packages/react-reconciler/src/ReactFiber.js`

```js
} else {
  workInProgress.pendingProps = pendingProps;
  // Needed because Blocks store data on type.
  workInProgress.type = current.type;

  // We already have an alternate.
  // Reset the effect tag.
  workInProgress.flags = NoFlags;

  // The effects are no longer valid.
  workInProgress.subtreeFlags = NoFlags;
  workInProgress.deletions = null;
```

首次没有 alternate 时，`createWorkInProgress` 会创建节点，复制 `elementType/type/stateNode`，并让两个 Fiber 的 alternate 相互指向。已有 alternate 时则重置效果字段。后续它复制 child、memoized props/state/queue、lanes，并克隆 dependencies，因为 render 会修改依赖对象。static flags 被保留，本轮动态效果被清空。

## 字段分四组理解

**身份与类型。** `tag` 表示工作种类；`key` 是兄弟节点身份；`elementType` 保存协调时用于比较的类型；`type` 是解析后的函数、类或宿主类型。二者在 lazy、热更新等场景可能不同，因此不能只比较 type 就重写全部身份规则。`index` 记录兄弟位置，常在缺少稳定 key 时参与匹配。

**输入与输出。** `pendingProps` 是本轮输入，`memoizedProps` 是生成当前输出所使用的 props。`memoizedState` 是已记忆状态，`updateQueue` 保存待处理更新，`dependencies` 记录 context、事件等依赖。它们不是开发调试快照，而是 render 与 commit 的工作数据。

**工作位置。** `return/child/sibling` 构成显式遍历栈；`ref/refCleanup` 保存引用处理；`stateNode` 的含义随 tag 改变。当前工作单元保存在 reconciler 的工作循环状态里，不是 Fiber 上一个永远叫 `isWorking` 的布尔值。

**效果与优先级。** `flags` 描述当前节点要做的工作，`subtreeFlags` 汇总后代效果，`deletions` 保存待删除孩子。`lanes` 表示节点自身更新，`childLanes` 是后代工作的汇总信号。commit 可以根据 mask 跳过没有相关工作的整片子树。

## 调用链：一次深度优先访问

假设 App 有 Header、List、Footer 三个 sibling，List 下有 ItemA、ItemB。工作循环先 begin App，再 begin Header；Header 没有 child，于是 complete Header，随后进入 List。List begin 后进入 ItemA，ItemA complete 后访问 ItemB；ItemB complete 后，List 没有更多 sibling，便沿 return 回到 App 继续 complete List，然后访问 Footer。

这个顺序可以概括为“先序进入、后序完成”。begin 阶段处理当前节点的输入与孩子生成，complete 阶段处理当前节点的收尾与祖先汇总。它不是广度优先，也不是按组件在源码中的书写行号排序。链表指针让循环用少量变量保存当前位置，避免为每个节点建立新的递归帧。

遇到 suspend 或 error 时，正常 complete 路径会切换到 unwind。`unwindUnitOfWork` 沿 return 寻找能处理的边界，并可能重新进入 begin 阶段。因此，“所有节点都会 begin 后 complete”只是正常完成路径；异常路径需要结合 Incomplete、DidCapture 和边界逻辑理解。

## 字段在生命周期中的变化

FiberNode 构造时初始化 tag、key、指针、props、lanes、flags 与 alternate。创建 WIP 时，`createWorkInProgress` 复用 current.alternate，复制类型身份、stateNode、child、memoized state、queue 和 lanes，同时清掉上一轮动态效果。pendingProps 则代表本轮新输入。

进入 beginWork 后，当前节点会按分支处理 props、更新队列和 context。函数组件可能执行 renderWithHooks，HostRoot 会处理根 element；没有工作的节点可能 bailout。完成孩子协调后，新 child/sibling 链表已经形成，但还未提交给用户。

进入 completeWork 后，节点按 tag 完成宿主实例准备或状态收尾，`bubbleProperties` 把后代 lanes 与 flags 汇总到祖先。commit 时再依据这些信息执行具体工作。静态 flags 可以跨渲染存在，动态 Placement、Update、ChildDeletion 等只服务一次提交，不能把上一轮 flags 原样带到下一轮。

## 双缓冲不是每次深拷贝

current 与 WIP 互为 alternate，很多不可变或共享信息可以直接复用，例如解析后的 type 与 stateNode。需要本轮修改的字段则在 WIP 上更新；dependencies 还要克隆，因为 render 会改变其 lanes 和 context 链。这个策略减少分配，但也意味着调试时必须清楚自己正在看 current 还是 WIP。

只比较两个 Fiber 的地址，不能判断组件是否重新渲染；只比较 memoizedProps，也不能判断子树是否有更新。至少要结合 tag、lanes、childLanes、flags 和当前执行阶段。 DevTools 展示的组件概念，也不应直接映射为某一个 Fiber 对象。

开发构建的 `_debugHookTypes` 可帮助检查 Hook 顺序，`_debugOwner/_debugStack` 帮助追踪创建者；这些字段不会进入生产业务契约。profiling 开启时，actualDuration 等字段记录耗时，但 bailout 与克隆会改变统计口径，不能把单个数值当成组件固定成本。

## current 与 WIP：两棵树，两套角色

`root.current` 指向已提交的 HostRoot Fiber。新 render 在 `prepareFreshStack` 中通过 `createWorkInProgress(root.current, null)` 建立候选根。随着协调向下进行，子 Fiber 也创建或复用各自的 alternate。

current 与 WIP 的 `alternate` 相互引用，形成“双缓冲池”。render 期间应读取 current 作为基线、写入 WIP；commit 的 mutation 阶段执行 `root.current = finishedWork`，候选树才成为当前树。下次更新通常复用另一套对象，而不是每帧为所有节点重新分配。

这也是“可中断”的基础之一：未提交的 WIP 可以被丢弃或重建，current 仍保持已提交视图。可中断不等于每个函数都能安全暂停；React 依靠一致的工作循环、状态与调度协议管理恢复。

## flags 不是旧版 effect list

19.2.0 用 flags、subtreeFlags 和 deletions 表达提交工作。`Placement` 表示插入或移动，`Update` 表示宿主属性等更新，`ChildDeletion` 表示删除孩子，`Passive` 表示 passive effect，`Snapshot` 用于提交前快照。`bubbleProperties` 在 complete 阶段把孩子效果汇总给父节点。

因此，不应再以旧文章的 `firstEffect/nextEffect` 单向 effect 链解释当前版本。开发构建还可能包含 `PlacementDEV`、`MountLayoutDev` 等开发标记，以及 `_debugOwner`、`_debugStack`、`_debugHookTypes` 等字段；生产构建没有相同调试契约。

## FiberRoot 与 HostRoot Fiber 不是同一对象

FiberRoot 保存整个根容器的调度信息，HostRoot Fiber 是这棵树的工作节点。二者通过 `root.current` 与 HostRoot.stateNode 相互引用。讨论 pendingLanes、callbackNode、错误回调时应看 FiberRoot；讨论 tag、memoizedState、child 和 flags 时应看 Fiber。混淆二者会让 root.current 看起来像“当前 DOM 容器”，也会误以为每个子组件都有自己的 FiberRoot。

## 配套教学 demo：操作与预测

先预测：无 child 的节点 complete 后先访问 sibling 还是沿 return 上溯？再打开 FiberTreeDemo 单步走一遍。

打开 `../examples/FiberTreeDemo.tsx`，从根单步执行 beginWork 与 completeWork。预测下一次 `workInProgress`：beginWork 产生 child 时向下；没有 child 时进入 complete；complete 后优先 sibling，再沿 return 上溯。观察一个节点 complete 后，哪些 lanes 或 flags 汇总到父节点。

demo 用小型链表模拟深度优先顺序和效果汇总，不是 reconciler 源码，也不展示完整 DOM、Lane 抢占或异常恢复。它适合回答“下一步访问谁”，不应回答“真实 React 何时暂停”。

## 用 dev server breakpoint/console 验证

在开发服务器 Sources 中搜索 `createWorkInProgress`，暂停时比较 `current === workInProgress.alternate`、两者 tag/key/type 是否一致，以及 flags、lanes 的复制或重置。继续到 `completeUnitOfWork`，观察 child、sibling、return 的变化。

Console 中最可靠的对象来自断点作用域，不建议依赖 DOM 上未公开的内部属性。记录 current 与 WIP 的引用，在 `root.current = finishedWork` 处再次比较，能验证“提交前不变，提交后切换”。若调试构建中开启 profiling，还可观察 actualDuration 等字段；生产环境不能期待这些字段存在。

## 常见误解

- **Fiber 是组件实例。** 不完全是。它是可复用工作结构，同一组件可有 current/WIP 两个版本。
- **return 永远等于逻辑父节点。** 它是当前处理树的返回地址，源码特意使用“effectively the parent”的表述。
- **flags 表示节点当前是否忙碌。** 错。它们主要描述需要完成的提交效果。
- **每次更新都复制整棵 Fiber 树。** alternate 池会复用节点，但 render 逻辑仍要判断哪些工作需要执行。
- **开发调试字段可以用于生产业务。** 不可以，它们不是稳定公共 API。

## 小挑战

<details>
<summary>挑战 1：没有 sibling 的节点完成后，工作循环如何回到祖先？</summary>

**验收标准**：能按 `completeUnitOfWork` 的顺序说出：先 sibling，没有则沿 `return` 上溯，直到找到未处理兄弟或到达根。

**参考答案**：沿 `return` 链逐层上溯；每到一个祖先先检查是否还有未处理的 sibling，有则转入该兄弟，没有则继续上溯，到达根后结束。

</details>

<details>
<summary>挑战 2：一个 Fiber 的 `flags` 非 0，能否说明它「正在忙碌」？</summary>

**验收标准**：能指出 flags 描述的是需要提交的副作用，忙碌状态不在 Fiber 的布尔字段上，而由工作循环状态维护。

**参考答案**：不能。`Placement`/`Update`/`ChildDeletion` 等是提交阶段要做的工作；当前工作单元保存在 reconciler 的工作循环状态里。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>没有 sibling 时如何回到祖先？</summary>

**题目**：没有 sibling 时如何回到祖先？

**答案**：沿 return 链上溯，直到找到有未处理 sibling 的节点或到达根。

</details>

<details>
<summary>pendingProps 与 memoizedProps 有何区别？</summary>

**题目**：pendingProps 与 memoizedProps 有何区别？

**答案**：前者是本轮输入，后者是生成已记忆输出所用的 props。

</details>

<details>
<summary>lanes 与 childLanes 呢？</summary>

**题目**：lanes 与 childLanes 呢？

**答案**：前者记录节点自身待处理工作，后者汇总后代 lanes。

</details>

<details>
<summary>alternate 的作用是什么？</summary>

**题目**：alternate 的作用是什么？

**答案**：与 current 配对形成双缓冲，支持 WIP 复用与未提交工作隔离。

</details>

<details>
<summary>为什么不能用旧 effect 链描述 19.2.0？</summary>

**题目**：为什么不能用旧 effect 链描述 19.2.0？

**答案**：当前实现通过 flags/subtreeFlags/deletions 与阶段 mask 收集和跳过提交工作。

</details>

## 小结

- Fiber 是显式工作节点，三个指针把递归栈变成可暂停的链表遍历。
- current 是已提交树，WIP 是候选树；alternate 池复用节点，不做整树深拷贝。
- `pendingProps` 是本轮输入，`memoizedProps` 是产出所用输入；`lanes`/`childLanes` 分别记录自身与后代工作。
- 19.2.0 用 `flags`/`subtreeFlags`/`deletions` 与阶段 mask 收集提交工作，不再是旧版 effect list。

## 源码延伸阅读

- [FiberNode 与 createWorkInProgress](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiber.js)
- [Fiber 与 FiberRoot 类型说明](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactInternalTypes.js)
- [Fiber tag 枚举](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactWorkTags.js)
- [Effect flags 与阶段 mask](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberFlags.js)
- [工作循环中的指针移动](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberWorkLoop.js)
