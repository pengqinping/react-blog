---
title: "Reconciliation：Diff、Key 与复用"
slug: "05-reconciliation"
order: 5
level: 进阶
summary: "用 type 与 key 判断新旧节点能否复用，而不是比较对象是否相等。"
demo: demos/demo-reconcile-keys.html
demoTitle: "Key 与节点复用"
---

## 你会学到

- 用 `type` 与 `key` 判断新旧节点能否复用，而不是比较对象是否相等。
- 复现多节点线性匹配与 `remainingChildren` Map 回退的触发条件。
- 用 `lastPlacedIndex` 推演 `[A,B,C] → [B,C,A]` 谁需要 Placement。
- 解释为什么用数组下标当 key 会在头部插入时造成身份错位。

## 先看现象：列表顺序换了，React 却只移动了一个节点

把 `[A, B, C]` 改成 `[B, C, A]` 后，DevTools 里只有 A 被标记为移动；三个节点的 state 都还在。React 并没有「位置变了就整排重排」，它在 render 阶段先完成了身份配对，才决定哪些节点需要 Placement。

## 阅读前

列表从 `[A, B]` 变成 `[B, A]` 时，React 如何判断是“两个状态不同的组件交换位置”，还是“同一个组件换了 props”？答案不在 diff 完成后的 DOM 操作，而在 render 阶段如何把新 Element 与旧 Fiber 配对。配对结果决定复用、创建、删除和移动标记。

阅读前应理解 Element 的 type/key、Fiber 的 alternate/index/flags，以及 beginWork 何时调用 `reconcileChildren`。本文只分析 `v19.2.0`；不要套用旧版“双端 Diff”或虚拟 DOM 三层树的教学模型。

## 架构图：先匹配身份，再记录提交工作

![节点复用与双缓冲协调](../diagrams/double-cache.svg)

```mermaid
flowchart TD
  A[父组件返回 nextChildren] --> B[reconcileChildren]
  B -->|current 为 null| C[mountChildFibers]
  B -->|current 存在| D[reconcileChildFibers]
  D --> E{newChild 形状}
  E -->|单个 Element| F[reconcileSingleElement]
  E -->|数组或迭代器| G[reconcileChildrenArray / Iterable]
  F --> H[key 与 elementType 匹配]
  G --> I[线性 updateSlot]
  I -->|失配| J[mapRemainingChildren + updateFromMap]
  H --> K[useFiber 或新建]
  J --> K
  K --> L[placeChild 标记 Placement]
  L --> M[deletions 记录删除]
```

## 真实源码路径和函数表

从 `reconcileChildren` → `reconcileChildFibers` → `updateSlot` / Map 回退 → `lastPlacedIndex` 逐层读；不要套用旧版双端 Diff 模型。

| 相对路径 | 函数 | 职责 |
| --- | --- | --- |
| `packages/react-reconciler/src/ReactChildFiber.js` | `createChildReconciler` | 生成挂载/更新共用的协调函数集合 |
| `packages/react-reconciler/src/ReactChildFiber.js` | `reconcileChildFibers`、`mountChildFibers` | 分别启用或关闭副作用追踪 |
| `packages/react-reconciler/src/ReactChildFiber.js` | `reconcileChildFibersImpl` | 按新 children 形状分派单节点、数组、迭代器等 |
| `packages/react-reconciler/src/ReactChildFiber.js` | `reconcileSingleElement` | 单节点查找 key、比较类型、处理其余孩子 |
| `packages/react-reconciler/src/ReactChildFiber.js` | `reconcileChildrenArray` | 多节点向前线性匹配，必要时切换 Map |
| `packages/react-reconciler/src/ReactChildFiber.js` | `reconcileChildrenIteratable` | 对迭代器使用同类算法 |
| `packages/react-reconciler/src/ReactChildFiber.js` | `updateSlot` | 顺序匹配先比较 key |
| `packages/react-reconciler/src/ReactChildFiber.js` | `updateFromMap` | 按 key 或 index 找旧 Fiber，再比较类型 |
| `packages/react-reconciler/src/ReactChildFiber.js` | `updateElement` | 比较 elementType，复用或创建 Fiber |
| `packages/react-reconciler/src/ReactChildFiber.js` | `mapRemainingChildren` | 为剩余旧孩子建立临时 Map |
| `packages/react-reconciler/src/ReactChildFiber.js` | `placeChild` | 根据旧 index 判断是否标记 Placement |
| `packages/react-reconciler/src/ReactChildFiber.js` | `deleteChild` | 记录删除并设置 ChildDeletion |
| `packages/react-reconciler/src/ReactFiberBeginWork.js` | `reconcileChildren` | 在 beginWork 中选择挂载或更新协调 |

## 精选短代码：位置判断复用旧索引

只盯 `lastPlacedIndex`：它是旧索引锚点，不是新数组下标。复用节点的 `oldIndex` 小于锚点时才需要 Placement，否则留在原位并成为新锚点。

源文件：`packages/react-reconciler/src/ReactChildFiber.js`

```js
const current = newFiber.alternate;
if (current !== null) {
  const oldIndex = current.index;
  if (oldIndex < lastPlacedIndex) {
    newFiber.flags |= Placement | PlacementDEV;
    return lastPlacedIndex;
  } else {
    return oldIndex;
  }
} else {
  newFiber.flags |= Placement | PlacementDEV;
  return lastPlacedIndex;
}
```

`lastPlacedIndex` 是匹配过程中旧索引的锚点，不是浏览器里的像素坐标，也不是新数组下标。新 Fiber 没有 alternate，说明是插入；复用 Fiber 的旧 index 小于锚点，说明它需要 Placement；否则可留在原位，并返回旧 index 作为新锚点。

## 首次挂载与更新协调

`createChildReconciler(false)` 产生 `mountChildFibers`，不记录删除和 Placement 等副作用，因为整棵新子树都要挂载。`createChildReconciler(true)` 产生 `reconcileChildFibers`，需要精确记录哪些旧孩子被复用、删除或移动。

`reconcileChildren` 在 current 为 null 时选择挂载，否则选择更新。协调的结果是新的 child/sibling 链表。 Placement、Update、ChildDeletion 等 flags 与 deletions 是给 commit 的指令，不是在 reconcile 中立即操作文档。

## 单个孩子：先 key，再类型

`reconcileSingleElement` 从 currentFirstChild 开始扫描。key 相等才继续比较 elementType；匹配则 `useFiber` 创建 WIP 复用，删除匹配节点之后剩余的兄弟；key 或类型不匹配则记录删除，最终创建新 Fiber。

单节点路径的 `placeSingleChild` 只在没有 alternate 时标记 Placement，因为这里只需处理“从无到有”的插入。key 相等但组件类型改变仍不能复用旧 Fiber；key 只是身份的一部分，不是绕过类型检查的令牌。

## 多个孩子：向前线性匹配与 Map 回退

`reconcileChildrenArray` 从旧列表头和新数组头开始，用 `updateSlot` 顺序比较。`updateSlot` 对 Element 先比较 key，匹配后才调用 `updateElement`；后者比较 `current.elementType` 与新 `element.type`，决定 `useFiber` 或新建。

一旦顺序匹配失配且旧孩子仍有剩余，就调用 `mapRemainingChildren`：有 key 的孩子以字符串 key 为键，无 key 的孩子以数字 index 为键。后续新孩子通过 `updateFromMap` 查表，再检查类型；复用成功的项从 Map 删除，最后 Map 中剩下的旧孩子进入 deletions。

19.2.0 的源码注释明确说明：Fiber 没有反向指针，当前实现不能从两端搜索优化。因此本章不描述“头尾双指针 Diff”。迭代器路径 `reconcileChildrenIteratable` 使用相同算法，只是输入来自 iterator。

## 用 lastPlacedIndex 推演重排

旧列表为 `[A(index 0), B(1), C(2)]`，新列表为 `[B, C, A]`，都使用稳定 key：

1. B 的旧 index 1 不小于锚点 0，可留下，锚点变为 1。
2. C 的旧 index 2 不小于锚点 1，可留下，锚点变为 2。
3. A 的旧 index 0 小于锚点 2，标记 Placement，锚点保持 2。

最终复用 A、B、C 三个 Fiber，只给 A 记录移动效果。稳定 key 让“交换位置”与“换一个组件”区分开，也保护了组件状态和 DOM 实例身份。相反，用数组 index 当 key 时，插入或删除会让后续 key 与旧 Fiber 错位；React 可能按位置复用不同类型的节点或产生更多删除/创建。

key 只在兄弟节点集合内提供身份线索，不要求全应用唯一。稳定、有业务含义的 key 通常比随机生成或随排序变化的 key 更合适；但 key 不能修复不必要的整棵列表重渲染，也不是“加上就一定更快”的开关。

## Map 回退匹配的具体过程

设旧列表为 `[A(key=a), B(key=b), C(key=c)]`，新列表在头部加入 `X(key=x)`。线性 pass 中，新 X 与旧 A 的 key 不同，updateSlot 返回 null，于是从剩余旧 A 开始建立 Map。后续 X 查不到，创建新 Fiber；A、B、C 分别按 key 查表并复用，随后从 Map 删除。最后 Map 为空，不需要额外删除。

如果新列表删掉 B，线性 pass 可能先匹配 A，再在期望 B 的位置遇到 C 而失配。Map 随后帮助找到 C，A 与 C 被消费，剩余 B 被 deleteChild 记录。这个例子说明 Map 不是“所有列表都先建表”，而是顺序优化失败后的恢复路径；源码注释也承认插入和移动可能进入较慢路径。

无 key 节点在 Map 中使用数字 index。文本节点没有 key，`updateFromMap` 按新 index 找旧文本；如果找到的不是 HostText，`updateTextNode` 会创建新节点。由此可知，index 是一种位置身份，不是稳定业务身份。随机 key 虽然每次不同，却可能使所有节点都无法复用，效果类似主动放弃旧身份。

## 文本、嵌套数组与空节点

顶层数组表示一组孩子；嵌套数组通常按 Fragment 处理，并不是把内部数组再摊平后统一比较。文本会协调为 HostText，`null`、布尔值和 `undefined` 等空节点不产生 Fiber。开发版对把对象或函数直接当 child 的情况给出错误或警告，帮助发现 children 形状错误。

因为空节点不产生 Fiber，新数组下标与旧 Fiber.index 不一定总能直观对应。源码在 updateSlot 失配时甚至用 null 同时表达“没有匹配”和“空 child”，注释指出这可能让空 slot 更频繁进入慢路径。阅读时不要假设 `newChildren[i]` 永远有一个同索引 Fiber。

顶层无 key、无 ref 的 Fragment 在特定 feature flag 下按数组处理，以减少不必要的 Fragment Fiber。这是源码中的形状优化，不改变业务层 key 语义。分析复杂 children 时，应先确认入口分派，再讨论 map 与位置。

## 状态保留的充要条件

稳定 key 为复用创造身份条件，但真正保留组件状态还需要该 Fiber 在后续协调中被复用并保持挂载。若条件渲染直接移除组件，之后用相同 key 重新加入，旧 Fiber 已进入删除流程，新节点仍是新建，状态不会自动恢复。把状态提升到父节点或使用可恢复的数据结构，是另一类设计问题。

相同 key 与相同 type 也不保证所有工作都跳过。新 props、state、context 或 ref 可能触发更新；协调只是复用节点，后续 beginWork 仍会处理本轮输入。反过来，DOM 实例被复用也不代表组件函数没有执行。身份复用、渲染执行和 DOM mutation 是三个需要分别验证的维度。

## key、类型与 bailout 的关系

协调发生在 beginWork 已决定需要处理 children 的路径上。若父节点因没有 props、state、context 工作而 bailout，子树可能根本不调用 reconcileChildren。key 不会迫使已跳过的工作重新执行；它只在协调实际发生时回答“新孩子对应哪个旧 Fiber”。

开发构建会对动态列表的缺失 key、重复 key 等问题发出警告；生产构建不承担这些警告。开发热更新还允许特定兼容类型关系复用，因此调试器的分支看起来可能比生产更多。无论构建类型，render 都只建立 WIP 和效果标记，commit 才执行移动、删除和 DOM 更新。

## 配套教学 demo：操作与预测

先预测 `[A,B,C] → [B,C,A]` 中哪些节点会被打上 Placement，再用 demo 的匹配过程核对。

打开 `../examples/ReconcileKeysDemo.tsx`，先使用稳定 key 执行插入、删除和重排，观察哪些节点保留状态、哪些节点被创建或移动。再把 key 改为 index，重复相同操作。预测：列表前部插入时，后续 index key 可能整体错位；稳定 key 下原节点身份应保持。

再切换单节点与多节点模式，比较“换 key”“换 type”“只换位置”三种变化。demo 是教学模型，不是 `ReactChildFiber` 实现；它简化了 Map 构建、commit Placement 的具体 DOM 操作和并发恢复。不能依据 demo 的移动次数断言真实浏览器节点操作数量。

## 用 dev server breakpoint/console 验证

在开发服务器 Sources 搜索 `reconcileChildrenArray`、`updateSlot`、`updateFromMap` 和 `placeChild`。用稳定 key 重排列表，在 updateSlot 失配处暂停，确认随后进入 Map 路径；在 placeChild 记录 `oldIndex`、`lastPlacedIndex` 与 flags。再在 `deleteChild` 查看父节点 deletions。

可用 React DevTools Profiler 或组件挂载日志辅助观察状态保留，但不要把“没打印日志”直接等同于没有移动：复用组件可能因父级原因再次 render。最终应在 commit 的 Placement 与 ChildDeletion 处理处确认宿主操作。若使用 Vite 预构建产物，开启 source map；开发警告和生产分支不要混为一条调用链。

## 常见误解

- **key 放在 props 中传给组件。** 错。它是 Element/Fiber 的保留身份字段。
- **同 key 一定复用。** 还需 elementType 等条件匹配。
- **React 19.2 使用双端 Diff。** 错。当前是多节点向前匹配加 Map 回退。
- **Placement 就是重新创建组件。** 错。它通常表示已有 Fiber 需要移动，状态可以保留。
- **index 永远不能用。** 静态、不重排且无状态的列表可按场景使用，但动态列表需要谨慎。
- **key 能阻止父组件导致的渲染。** 不能。它影响协调身份，不替代 memo 或 bailout。

## 小挑战

<details>
<summary>挑战 1：`[A,B,C]` 变成 `[B,C,A]` 时，为什么只有 A 需要移动？</summary>

**验收标准**：能按 `lastPlacedIndex` 的变化说明 B、C 的旧索引递增可留原位，A 的旧索引 0 小于锚点 2 因而需要 Placement。

**参考答案**：B 的旧 index 1 成为锚点，C 的旧 index 2 继续递增，都可留在原位；A 的旧 index 0 小于锚点 2，说明它在新顺序中被放到了后面，于是被打上 Placement。

</details>

<details>
<summary>挑战 2：key 相同但 type 改变，React 会复用并更新 props 吗？</summary>

**验收标准**：能指出复用条件同时要求 key 与 elementType 匹配，否则新建 Fiber 并把旧节点放入 deletions。

**参考答案**：不会。key 相同只是身份候选，还要比较 elementType。类型不同时不满足复用条件，React 新建 Fiber，并把旧 Fiber 标记删除。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>多节点线性匹配为什么先看 key？</summary>

**题目**：多节点线性匹配为什么先看 key？

**答案**：先用低成本身份条件排除明显不同项，再调用 updateElement 比较类型。

</details>

<details>
<summary>什么情况建立 remaining children Map？</summary>

**题目**：什么情况建立 remaining children Map？

**答案**：顺序 updateSlot 失配且仍有旧孩子剩余时。

</details>

<details>
<summary>`[A,B,C] → [B,C,A]` 谁需要 Placement？</summary>

**题目**：`[A,B,C] → [B,C,A]` 谁需要 Placement？

**答案**：A，因为其旧 index 0 小于最后锚点 2。

</details>

<details>
<summary>key 相同但 type 改变会怎样？</summary>

**题目**：key 相同但 type 改变会怎样？

**答案**：不满足复用条件，新建 Fiber 并处理旧节点删除。

</details>

<details>
<summary>为什么插入列表前部时 index key 危险？</summary>

**题目**：为什么插入列表前部时 index key 危险？

**答案**：后续元素 key 与旧位置绑定，插入会造成身份整体偏移。

</details>

## 小结

- 协调先匹配身份（key + type），再记录 Placement / Update / ChildDeletion。
- 单节点先看 key 再看类型；多节点先线性匹配，失配后建立 `remainingChildren` Map。
- `lastPlacedIndex` 是旧索引锚点，决定复用节点是否需要移动。
- state 是否保留取决于同一位置是否复用了同一个 Fiber，与 DOM 长什么样无关。

## 源码延伸阅读

- [子节点协调完整实现](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactChildFiber.js)
- [reconcileChildren 入口](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberBeginWork.js)
- [Fiber 创建与 WIP 复用](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiber.js)
- [Placement 与 ChildDeletion 提交](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberCommitWork.js)
- [Effect flags](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberFlags.js)
