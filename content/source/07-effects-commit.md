---
title: "副作用与三阶段提交"
slug: "07-effects-commit"
order: 7
level: 进阶
summary: "按 before mutation、mutation、layout、passive 四段重建 commit 时间线。"
demo: demos/demo-commit-phases.html
demoTitle: "提交三阶段日志"
---

## 你会学到

- 按 before mutation、mutation、layout、passive 四段重建 commit 时间线。
- 解释 layout cleanup 与 ref detach 为什么发生在 mutation 阶段。
- 说明为什么 passive unmount 要先于全树 passive mount 执行。
- 区分 Fiber flags 与 Hook effect tag 各自表达什么。

## 先看现象：日志顺序不像「改完 DOM 再跑回调」那么简单

给父子组件都装上 snapshot、layout 与 passive 日志后，你看到的是：layout cleanup 先于 DOM 写入，layout create 在 `root.current` 切换之后，passive effect 又晚得多。这不是日志乱序，而是 commit 被有意拆成了多个阶段。

### 从问题切入：一次 DOM 更新为什么被拆成多个阶段

render 的产物只是 Fiber 树与标记，真正的 DOM 写入、ref 变更和 Effect 执行发生在 commit。把 commit 理解成“同步改完 DOM 再跑回调”过于粗糙：layout cleanup 实际在 mutation 阶段，ref detach 也在 mutation；DOM 写入后还要切换 `root.current`，layout create 才执行；passive unmount 与 mount 又在之后单独 flush。

 React 19.2 还多了一个容易忽略的 before mutation 细节：当 `enableUseEffectEventHook` 开启时，`Update` 进入 `BeforeMutationMask`，FunctionComponent 的 useEffectEvent 新实现会在 snapshot 之前写入。理解这些阶段，才能解释为什么 layout effect 能看到新 DOM、为什么 passive effect 通常不阻塞本次绘制，以及兄弟节点的 cleanup/setup 为什么不是简单交错。

## 静态架构图

```text
finishedWork（render 完成，尚未提交）
  |
  v
commitRoot
  -> flushMutationEffects
       before mutation：getSnapshotBeforeUpdate / event impl
       mutation：删除、插入、DOM update、ref detach、layout cleanup
       root.current = finishedWork
  -> flushLayoutEffects
       children -> parent：commitHostMount、ref attach、layout create
  -> flushPassiveEffects（由后续调度触发）
       全树 passive unmount -> 全树 passive mount
```

Fiber flags 表示“这个节点有什么工作”，Hook effect tag 表示“这一项 Effect 是否运行、属于哪个阶段”。两者共同决定 commit 遍历时调用哪些函数。静态 flags 则保证 bailout 子树上的收尾工作不会因为本次没有 render 而被遗忘。

## 真实源码函数表

从 `commitRoot` 依次读 `flushMutationEffects`、`flushLayoutEffects`、`flushPassiveEffects`；按阶段读，不要按组件读。

| 函数 | 所在文件 | 责任 |
| --- | --- | --- |
| `commitRoot` | `packages/react-reconciler/src/ReactFiberWorkLoop.js` | 完成提交并依次 flush mutation/layout/passive |
| `commitBeforeMutationEffects` | `packages/react-reconciler/src/ReactFiberCommitWork.js` | 在 DOM 变更前读取 snapshot，更新 useEffectEvent 实现 |
| `commitMutationEffects` | 同上 | 遍历 mutation mask，处理 host 变更、删除、ref detach 与 layout unmount |
| `commitLayoutEffects` | 同上 | 在新树成为 current 后执行布局、ref attach 与 layout mount |
| `commitPassiveUnmountEffects` | 同上 | 先递归子树，执行 Hook passive destroy |
| `commitPassiveMountEffects` | 同上 | 全树 unmount 完成后，递归并执行 Hook passive create |
| `commitHookEffectListMount` | `packages/react-reconciler/src/ReactFiberCommitEffects.js` | 匹配 tag 并执行 create，记录 destroy |
| `commitHookEffectListUnmount` | 同上 | 取出 destroy、清空记录并调用 |
| `pushEffectImpl` | `packages/react-reconciler/src/ReactFiberHooks.js` | 把 Effect 构建成环形链表，写入 updateQueue.lastEffect |
| `updateEffectImpl` | 同上 | 比较 deps，决定是否附加 HasEffect |
| `safelyAttachRef / safelyDetachRef` | `ReactFiberCommitEffects.js` | 处理 callback/object ref 与 React 19 cleanup |

mask 定义位于 [ReactFiberFlags.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberFlags.js)，Hook tag 位于 [ReactHookEffectTags.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactHookEffectTags.js)。查源码时先看 mask，再看具体节点的分支，否则很容易把某一种 HostComponent 的顺序误认为全树通用顺序。

## 精选短代码与调用链

这段结构图只说明一件事：DOM 写入、`root.current = finishedWork`、layout create 有严格先后；passive 由后续调度单独 flush。

Hook Effect 使用四个位标记：

```js
const NoFlags = 0b0000;
const HasEffect = 0b0001;
const Insertion = 0b0010;
const Layout = 0b0100;
const Passive = 0b1000;
```

`HasEffect` 是总开关，后三位区分阶段。依赖相等时，React 仍会构造新的 create 与 Effect 节点，但不附加 HasEffect；若 destroy 已存在则复用 `inst`，避免破坏清理引用。提交时并不是再次比较 deps，而是依据 tag 和 Fiber flags 决定是否调用。

Effect 链表的遍历从 `lastEffect.next` 开始：

```js
const effect = ((firstEffect: any): HookEffect);
const flags = effect.tag;
if ((flags & HookPassive) !== NoFlags) {
  // mount：调用 create，将 destroy 写回 inst
}
```

真实 mount 会先检查 `(effect.tag & flags) === flags`，其中 flags 同时包含 `HookHasEffect` 与阶段位。销毁时，源码先取出 `destroy`，把 `effect.inst.destroy` 设为 undefined，再执行 cleanup。清空引用可以避免重复 unmount，并保留“已执行过”的语义。

典型调用链：

```text
useEffect -> dispatcher.useEffect -> mountEffectImpl/updateEffectImpl
  -> pushEffectImpl -> fiber.updateQueue.lastEffect

commitRoot -> flushMutationEffects -> commitMutationEffectsOnFiber
  -> commitHookLayoutUnmountEffects（layout destroy）

flushLayoutEffects -> commitLayoutEffectOnFiber
  -> commitHookLayoutEffects（layout create）

flushPassiveEffectsImpl
  -> commitPassiveUnmountEffects（全树 destroy）
  -> commitPassiveMountEffects（全树 create）
```

layout cleanup 放在 mutation 中并不是实现偶然。React 先执行所有需要销毁的 layout effect，再执行任何 layout create，避免兄弟组件的新 setup 覆盖旧值后，又被另一兄弟的 cleanup 清除。普通更新时 `useLayoutEffect` 也遵循这个安排，不只发生在卸载。

## Mermaid 流程图

```mermaid
flowchart TD
  A[render 完成 finishedWork] --> B[before mutation]
  B --> C[snapshot / useEffectEvent impl 更新]
  C --> D[mutation: 处理 deletion 与 host 变更]
  D --> E[ref detach / layout destroy]
  E --> F[root.current 切换为 finishedWork]
  F --> G[layout: children 到 parent]
  G --> H[commitHostMount / ref attach / layout create]
  H --> I[浏览器获得绘制机会]
  I --> J[调度 passive flush]
  J --> K[全树 passive destroy]
  K --> L[全树 passive create]
  L --> M[render 时安排的新 Effect 可再次调度]
```

图中 passive 位于绘制机会之后，是概念顺序，不表示每次都精确等到 paint 事件。离散输入、同步 flush、已有 passive 工作等条件可能让 passive 更早或更晚执行；应观察 commit 调度路径，而不是把浏览器的一帧画成固定计时器。

这张图还有一个用途：检查自己对“阻塞”的理解。mutation 与 layout 在 `CommitContext` 下同步推进，mutation/layout flush 使用离散事件优先级；passive 的调度优先级由 render priority 派生。也就是说，阶段名称表达的是工作性质与相对顺序，不是四个同强度的同步任务。尤其不要从“useEffect 在最后”推出它一定在某个精确时间执行，实际调度还可能先处理上一次提交遗留的 passive 工作。

deletion 路径也值得单独跟踪。`recursivelyTraverseMutationEffects` 会先处理父节点的 ChildDeletion，再递归 children；`commitDeletionEffects` 根据节点类型执行 HostComponent 移除、FunctionComponent 的 passive/layout unmount 等收尾。挂载和更新路径中常见的“children 先、parent 后”，不能直接套用到所有删除与错误分支。调试时要记录具体节点类型与 flags，而不是只背一个 children-first 口诀。

Effect 的 `inst` 字段则是理解 StrictMode 与复用的一把钥匙。mount 时 create 的返回值被写到 `effect.inst.destroy`；unmount 时取出后立即清空。依赖没变时，`updateEffectImpl` 把已有 inst 传给新 Effect，让下一次真正 destroy 仍能找到原 cleanup。若只关注 tag 而忽略 inst，就会误以为“新 Effect 环意味着旧清理函数丢失”。源码是把“本次 render 的描述”与“运行时已登记的清理”分开保存。

## 配套 demo 操作：模型与真实行为

先预测删除子节点时 layout cleanup 与 ref detach 的先后，再用 demo 的日志验证。

打开 `../examples/CommitPhasesDemo.tsx`，先点击“触发更新”，再连续点击“下一阶段”。页面按 before mutation、mutation、layout、passive 展示模拟 DOM 与日志：mutation 后模拟文本从 0 变为 1，layout 阶段读取这个新值，passive 阶段最后记录。

这个 demo 明确是**教学模型**。它由 demo 自己的 state 驱动阶段，不执行真实 DOM mutation，不调用真实 `useLayoutEffect`/`useEffect`，也没有模拟 Effect 环形链表、StrictMode 双调用或 ref cleanup。你点击“下一阶段”本身反而是一次真实 React 更新，因此不要把这页的日志误认为 React commit 自动打印的事件。

要观察真实行为，可在临时组件里加入带阶段标签的 snapshot、layout 与 passive Effect，并让父组件和两个子组件都记录日志。点击一次更新后，比较 snapshot 读取的旧文本与 layout 读取的新文本；再删除一个子节点，观察其 layout cleanup 发生在 mutation 附近，passive cleanup 则可能晚于其他节点的 layout create。生产构建还应移除额外日志，避免把开发期检查当成运行协议。

## 调试验证方法

从 `ReactFiberWorkLoop.js` 的 `flushMutationEffects` 开始读，留意 `root.current = finishedWork` 的位置：mutation 期间 previous tree 仍是 current，进入 layout 后 finished tree 才成为 current。这解释了为什么 mutation 与 layout 对“当前树”的语义不同，也解释了 ref detach 为什么依赖 current，而 attach 面向 finishedWork。

接着读 `recursivelyTraverseMutationEffects` 与 `commitMutationEffectsOnFiber`。删除工作先于普通子树 reconciliation；Placement 通常在 children 处理后执行；FunctionComponent 的 layout unmount 在本节点 mutation 分支中调用。然后转到 layout 递归：children 先完成，父节点随后执行自己的 ref attach 与 HookLayout create。不要只看函数名，要把 parent/child 顺序与节点类型分支一起记录。

最容易出错的是 passive。`flushPassiveEffectsImpl` 的顺序是：

```text
commitPassiveUnmountEffects(root.current)
commitPassiveMountEffects(root.current, ...)
```

这表示**先完成整棵树的 passive unmount，再开始整棵树的 passive mount**，不是每个组件内部 cleanup/setup 完成后才处理下一个组件。若父、子都有 passive effect，一次更新可能出现 child cleanup、parent cleanup、child setup、parent setup 的全局顺序。用四行日志验证，比笼统记忆“先清理后设置”准确。

还应核对 `BeforeMutationMask`。在 19.2 的实现中，useEffectEvent 的 `updateEvent` 只把 `{ref, nextImpl}` 放入 `fiber.updateQueue.events`，`useEffectEventImpl` 设置 Update flag；`commitBeforeMutationEffects` 在 FunctionComponent 分支把 `ref.impl = nextImpl`。因此它不是“每次 render 直接替换 callback”的普通 Hook，也不是 passive effect。稳定 event 包装函数调用 `ref.impl`，并在 render 上下文中调用时抛出诊断。本章只建立这条已核对的实现链，不进一步推断依赖比较或异步作用域规则。

## 常见误解

先建立另一个调试基准：把 commit 看成对 finishedWork 的一次带类型的遍历。MutationMask 决定哪些 Fiber 进入 mutation 工作，LayoutMask 决定哪些进入 layout，PassiveMask 决定 passive 相关工作；但同一个 Fiber 可能同时有 Update、Ref、Passive 等 flags。mask 是筛选条件，不是给 Fiber 只分配一个阶段。HostComponent 可能在 mutation 写 DOM，在 layout attach ref；FunctionComponent 可能在 mutation 做 layout cleanup，在 layout 做 create，在 passive 做另一组工作。

静态 flags 也不能省略。`LayoutStatic`、`PassiveStatic`、`RefStatic` 等用于 bailout 时把 Effect/ref 收尾需求继续向上传递；否则一个本次没有更新、但祖先正在删除的子树可能漏掉 cleanup。读 `bailoutOnAlreadyFinishedWork` 时，要把静态 flags 的传递与普通 ChildLanes 分开看：前者关注提交收尾，后者关注后续 render 工作。

**误解一：所有 cleanup 都在对应 create 之前、且按组件局部发生。** layout 有“全部 destroy 后 create”的阶段安排；passive 则有全树 unmount 后再全树 mount。局部交替不是可靠模型。

**误解二：passive effect 就是浏览器 paint 后回调。** passive 由 React 在提交后调度，可能早于或晚于某次绘制，还会受到同步刷新与已有任务影响。

**误解三：deps 相等时 Effect 对象会原样保留。** 新 create 仍会 push，只是不加 HasEffect；已有 destroy 通过 inst 复用。commit 依据的是标记，不是再次执行 deps 比较。

**误解四：ref 只在 layout effect 中设置。** ref 是独立机制：HostComponent detach 在 mutation，attach 在 layout；Hook ref 不进入 Effect 环。

**误解五：useEffectEvent 会在 render 中捕获并替换最新函数。** 它在 render 中登记 nextImpl，实际 impl 更新发生在 before mutation；render 中调用包装函数会报错。

**误解六：DOM 改变后所有回调都立即运行。** mutation 之后还有 root.current 切换、layout 递归、错误捕获与 passive 调度。把 commit 当原子回调会漏掉关键时序。

## 小挑战

<details>
<summary>挑战 1：为什么 layout effect 能读到更新后的 DOM？</summary>

**验收标准**：能说明 mutation 阶段已完成宿主变更并切换 `root.current`，之后才进入 layout create。

**参考答案**：DOM 写入在 mutation 阶段完成，`root.current = finishedWork` 也在此阶段发生；layout create 在随后的 layout 阶段执行，因此读到的已是新 DOM。

</details>

<details>
<summary>挑战 2：为什么 layout cleanup 不能与 setup 按组件交错执行？</summary>

**验收标准**：能从共享外部资源被兄弟节点覆盖的角度解释「先全销毁，再全创建」的必要性。

**参考答案**：若 child 的 setup 刚写入新值，随后 parent 的 cleanup 清掉同一个变量，就会误删新值。先完成所有 cleanup，再统一 setup，可避免这类顺序依赖。

</details>

## 自测题（先自己想，再展开答案）

阅读 Effect 源码时，建议做一张“状态—动作—阶段”表：render 中 push 新 Effect 属于构建；before mutation 更新 event impl 与 snapshot 属于变更前；mutation 执行 layout destroy；layout 执行 layout create；passive flush 执行 passive destroy/create。表中的动作要能对应到真实函数，而不只是 API 名称。这样才能解释为什么一次 `useEffect` 更新会牵涉三个不同文件。

另一个有效练习是故意让两个 layout effect 操作同一个共享变量：child 的 setup 写入新值，parent 的 cleanup 清除变量。比较“局部 cleanup 后 setup”和“全 cleanup 后 setup”的结果，再用 React 日志验证真实顺序。这个实验针对的是阶段设计动机，不是推荐在 Effect 中维护可变全局状态；它只是把抽象顺序变成可观察差异。

练习：构造一棵“父组件—子 A—子 B”树，每个节点都注册 snapshot、layout 与 passive 日志。分别做值更新、删除子 A、交换 key、卸载整棵树四种操作，记录日志。再为 callback ref 返回 cleanup，观察 ref 更新与节点卸载时是否调用 cleanup，而不是 `ref(null)`。

<details>
<summary>为什么 layout effect 可以读到新 DOM？</summary>

**题目**：为什么 layout effect 可以读到新 DOM？

**答案**：mutation 已完成 host 变更，root.current 也已切换，随后才进入 layout create。

</details>


<details>
<summary>为什么 layout cleanup 不能简单挪到 layout create 前面按组件交错？</summary>

**题目**：为什么 layout cleanup 不能简单挪到 layout create 前面按组件交错？

**答案**：兄弟 setup 可能写入同一外部资源，另一兄弟随后 cleanup 会误删新值；先全销毁再全创建可避免这类覆盖。

</details>


<details>
<summary>passive unmount 和 mount 是同一个递归函数交替执行的吗？</summary>

**题目**：passive unmount 和 mount 是同一个递归函数交替执行的吗？

**答案**：不是。`flushPassiveEffectsImpl` 先对整棵树执行 passive unmount，再单独执行 passive mount。

</details>


<details>
<summary>deps 相等为何还要创建新的 Effect 节点？</summary>

**题目**：deps 相等为何还要创建新的 Effect 节点？

**答案**：Hook Effect 环需要保存本次 render 的 create 与阶段信息；通过不加 HasEffect 跳过执行，同时复用已有 destroy。

</details>


<details>
<summary>useEffectEvent 的 nextImpl 何时生效？</summary>

**题目**：useEffectEvent 的 nextImpl 何时生效？

**答案**：按 19.2 已核对路径，在 before mutation 阶段写入 ref.impl；不在 render 阶段直接替换，也不等 passive。

</details>


<details>
<summary>为什么删除路径不能照搬普通 layout 的 children-first 顺序？</summary>

**题目**：为什么删除路径不能照搬普通 layout 的 children-first 顺序？

**答案**：ChildDeletion 由父节点先安排，再按节点类型执行删除与收尾；错误、placement 与 passive 分支各有自己的遍历职责。

</details>

## 小结

- render 只产出 fiber 树与 flags；真正的 DOM 写入与 Effect 执行在 commit。
- mutation 阶段执行删除/插入/属性更新、ref detach 与 layout cleanup，并切换 `root.current`。
- layout 阶段执行 ref attach 与 layout create；passive 阶段全树 unmount 后再全树 mount。
- Fiber flags 描述节点级提交工作，Hook effect tag 描述具体 Effect 的阶段与动作。

## 延伸源码

按 [ReactFiberWorkLoop.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberWorkLoop.js) 的 `flushMutationEffects`、`flushLayoutEffects`、`flushPassiveEffectsImpl` 建立总顺序，再进入 [ReactFiberCommitWork.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberCommitWork.js) 的各 `commit*EffectsOnFiber`。Effect 环与 tag 的细节读 [ReactFiberHooks.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberHooks.js) 和 [ReactFiberCommitEffects.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberCommitEffects.js) 的 `commitHookEffectList*` 与 `safelyAttachRef/safelyDetachRef`。最后回看 flags 的静态 mask，理解为什么 bailout 子树仍可能产生 cleanup 工作。

还可以把 `commitRoot` 的 passive 入口与下一章 Lane 对照：passive 调度优先级不是固定 NormalPriority，而是由 render priority 派生。由此可以继续研究“上一次 passive 尚未完成时，新同步更新为什么先 flushPassiveEffects”，这将 commit 顺序与事件响应联系起来。
