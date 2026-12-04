---
title: "Context 传播与 Ref 的挂载"
slug: "08-context-ref"
order: 8
level: 高级
summary: "用 readContext/dependencies 解释 Consumer 如何登记依赖。"
---

## 你会学到

- 用 `readContext`/`dependencies` 解释 Consumer 如何登记依赖。
- 说明 `propagateContextChange` 如何通过 consumer.lanes 与祖先 childLanes 传播工作。
- 定位 commit 中 ref detach/attach 的实际阶段与函数。
- 区分「被安排 render」与「最终产生 commit」两种不同的观察结果。

## 先看现象：中间的组件没重渲染，深处的 Consumer 却更新了

Provider 的 value 换了，夹在中间的 Memo 组件没有重新 render，但树深处的 Consumer 拿到了新值；同一棵树里，父组件重渲染后 callback ref 也没有重新 attach。前者靠 Fiber 上的依赖记录，后者靠 commit 阶段的标记——都不是「全树广播」。

### 从问题切入：Context 变化为什么能穿过没有接收 props 的组件

普通 props 更新沿 parent-child reconciliation 传递；Context 提供了另一条读取路径。`useContext(ThemeContext)` 的 consumer 不需要中间组件显式转发 value，Provider 的值变化仍要让它重新 render。若把 Context 实现想象成“每个 Provider 向全树广播”，就会忽略 Fiber 依赖记录、Lane 合并与 childLanes 冒泡，也无法解释 React 如何避免让整棵树无条件重渲染。

本章把两个提交附近的主题放在一起：Context 在 begin work 中建立依赖并传播工作，ref 则在 commit 中 detach/attach。它们看似无关，却都依赖 Fiber 上的标记与遍历阶段。尤其要区分“ref 是 Hook 的 Effect”“ref 在 render 中设置”“Context 变化等于全局 store 通知”这三个常见错误。

## 静态架构图

```text
Provider Fiber
  type._currentValue = nextValue
  pushProvider 保存旧值到栈
       |
       v
reconcileChildren -> Context.Consumer / useContext
                         |
                         v
              fiber.dependencies.firstContext
              {context, memoizedValue, next}
                         |
       value 用 Object.is 比较，记录变化 Provider
                         |
               propagateContextChanges
               consumer.lanes |= lanes
               scheduleContextWorkOnParentPath
               祖先.childLanes |= childLanes

commit mutation：safelyDetachRef(current)
commit layout：commitHostMount -> safelyAttachRef(finishedWork)
```

Provider 的值保存在 Context 对象自身上，Fiber 保存“当前正在使用哪个值”的栈关系；consumer Fiber 保存依赖节点。调度信息则由 lanes 与 childLanes 在树中传播。四者不能互相替代。

## 真实源码函数表

从 `useContext` → `readContext` 登记 dependencies → `propagateContextChange` 更新 consumer.lanes → 祖先 childLanes；ref 则走到 commit 的 detach/attach 阶段再看。

| 函数 | 所在文件 | 责任 |
| --- | --- | --- |
| `pushProvider / popProvider` | `packages/react-reconciler/src/ReactFiberNewContext.js` | 压入旧 `_currentValue`，设置新值；退出时恢复 |
| `readContext` | 同上 | 按当前 render lanes 读取 Context，建立或更新依赖 |
| `readContextForConsumer` | 同上 | 创建 context/memoizedValue/next 依赖节点 |
| `prepareToReadContext` | 同上 | 将 changed Context 与 fiber.dependencies 关联 |
| `propagateParentContextChanges` | 同上 | 沿 return 链找出值发生变化的 Provider |
| `propagateContextChanges` | 同上 | 遍历子树，仅给依赖该 Context 的 Fiber 合并 lanes |
| `scheduleContextWorkOnParentPath` | 同上 | 从 consumer 向上合并 childLanes，安排传播 |
| `updateContextProvider` | `packages/react-reconciler/src/ReactFiberBeginWork.js` | pushProvider 后渲染 children |
| `updateContextConsumer` | 同上 | prepare/read Context，再用新值执行 consumer render |
| `checkIfContextChanged` | 同上 | props/state bailout 后再次比较 Context 快照 |
| `markRef` | 同上 | 根据 ref 新建、变化、移除设置 Ref/RefStatic |
| `commitAttachRef / safelyDetachRef` | `packages/react-reconciler/src/ReactFiberCommitEffects.js` | callback/object ref 的 attach、detach 与 cleanup |

Context 的公共 API 分派仍从 `ReactHooks.js` 的 `useContext` 进入，但传播不是公共 API 文件完成的。阅读时应以 `ReactFiberNewContext.js` 为地图，再回到 begin work 的 Provider/Consumer 节点分支。

## 精选短代码与调用链

两段短代码各看一件事：Provider 用栈保存旧值并切换 `_currentValue`；Consumer 通过 dependency 节点登记自己，而不是复制 value。

Provider 的核心动作非常短：

```js
pushProvider(workInProgress, context, nextValue);
prevContext = context._currentValue;
context._currentValue = nextValue;
```

`pushProvider` 先把旧值压入 provider 栈，随后由 `updateContextProvider` 设置新值；`popProvider` 在退出该节点时恢复。这里不是把 value 塞进一个全局 Map，也不是复制给每个 consumer。辅助 renderer 还有 `_currentValue2`，用于特定 host 路径；不应把它与常规 `_currentValue` 混为一谈。

consumer 读取时建立依赖：

```js
const dependency = {
  context,
  memoizedValue,
  next: null,
};
```

依赖节点进入 `fiber.dependencies.firstContext`，同一 Fiber 的多个 Context 形成链表。`prepareToReadContext` 负责把本次发生变化的 Context 记录到 Fiber 上；首次读取还会设置 `NeedsPropagation`。`readContext` 返回当前值，但“返回给用户”与“为调度记录依赖”是同一路径中的两个职责。

典型调用链：

```text
Provider value 变化
  -> propagateParentContextChanges
  -> 收集 Object.is 比较后发生变化的 Provider
  -> propagateContextChanges
  -> 找到依赖该 Context 的 consumer
  -> consumer.lanes |= lanes（alternate 同步）
  -> scheduleContextWorkOnParentPath
  -> 祖先.childLanes |= childLanes
  -> consumer begin work -> readContext -> render(newValue)
```

`DidPropagateContext` 是已处理标记，遇到它可以停止重复传播；`NeedsPropagation` 表示传播曾被延迟，提示后续工作仍需处理。lazy propagation 找到 consumer 后可能暂不下探其 children，而 deferred tree 的路径会强制整棵相关子树传播。这些标记服务于并发工作，不是“Provider 是否变化”的另一种存储。

## Mermaid 流程图

```mermaid
flowchart TD
  A[Provider 准备渲染新值] --> B[pushProvider 保存旧值]
  B --> C[context._currentValue 写入新值]
  C --> D[沿 return 链收集变化 Context]
  D --> E{子树节点依赖该 Context}
  E -->|否| F[跳过该节点，继续遍历]
  E -->|是| G[consumer 与 alternate 合并 lanes]
  G --> H[scheduleContextWorkOnParentPath]
  H --> I[祖先合并 childLanes]
  I --> J[consumer prepare/read Context]
  J --> K{Object.is 与 memoizedValue}
  K -->|相同| L[读取值，可能 bailout]
  K -->|不同| M[记录变化并执行 consumer render]
  F --> N[其他子树]
  N --> E
```

图里的“跳过”不是简单的 `React.memo` 判断。props/state 已经可以 bailout 的 Fiber，仍可能因为依赖的 Context 值变化而恢复工作；`checkIfContextChanged` 就是为这种情况再次比较快照。反过来，一个 Fiber 没有读取该 Context，就不会仅凭祖先 Provider 变化而被无条件安排 render。

Context 的 bailout 路径还需要结合 begin work 的调用位置理解。一个 Fiber 如果 props 与 state 都没有变化，本可以在 `bailoutOnAlreadyFinishedWork` 中跳过 children；但 `checkIfContextChanged` 会检查它 dependencies 中保存的 memoizedValue。发现变化时，即使没有新的 props，也可能继续调度或继续向下传播。这里是“值是否变化”的读取检查，不是再次执行 consumer 的用户函数。真正的 `updateContextConsumer` 会在该 Fiber 开始工作时再次 `readContext` 并调用 render。

因此，Context 变化可能同时出现两种标记工作：Provider 的 reconciliation 路径，以及 consumer dependency 的传播路径。它们最终在 Fiber 树与 lanes 上汇合。若只观察 Provider 的 render commit，就看不到 consumer 为什么在 props 未变时仍工作；若只打印 `_currentValue`，也看不到哪个 consumer 真正消费了它。调试需要把“值变化源”“依赖记录”“调度标记”三组证据放在一起。

ref 也有类似的双层结构。`markRef` 只决定这次 render 是否需要 attach/detach，不直接操作用户 ref；commit 再根据 ref 类型与 cleanup 状态调用具体函数。对于 ForwardRef、HostComponent 与 ClassComponent，实例来源不同，但都通过 `safelyAttachRef` 系列进入公共错误捕获路径。查看 HostComponent 分支后，应再确认 `getPublicInstance` 与 callback cleanup 的通用实现，避免把 DOM 特例推广到所有 ref。

## 配套实验操作：真实行为

先预测：Provider 传入字段完全相同但引用不同的 value 对象，Consumer 会不会被安排 render？再跑实验看 Profiler 与 commit 记录。

本页系列没有独立 demo，使用一个最小真实 React 实验即可。创建 `ThemeContext`，让 Provider 包裹一个“不读取 Context 的中间组件”，中间组件内部放一个 `useContext` 的 Consumer。用 Profiler 的 highlight updates 同时包裹 Provider 与 Consumer，再点击按钮切换 `theme`。

第一次切换时，Provider 与 Consumer 会更新；中间组件是否产生额外 render，取决于它的 props、memo 与 reconciliation 路径，不要预先断言它一定更新或一定不更新。第二轮分别做两次操作：保持 value 对象引用不变但修改其字段；创建一个 value 相同但新引用的对象。用 `Object.is` 预测哪个 Consumer 会更新，再用 Profiler 验证。

接着给 Consumer 内的 host 元素添加 callback ref，并让 callback 返回 cleanup。切换 key、切换 ref、卸载组件各一次，在回调中记录 instance 或 null。页面没有教学模型可替代这一步；这里的日志来自真实 React 19.2，应与 mutation/layout 源码阶段对应，而不是按按钮点击顺序想象。

## 调试验证方法

先读 `propagateParentContextChanges`。它沿 Fiber.return 向上走，对每个 Provider 的 `_currentValue` 与当前 work-in-progress 值做 `Object.is` 比较，把变化的 Context 放进数组。然后 `propagateContextChanges` 从该祖先向下遍历，检查子树的 dependencies；只有匹配的 consumer 被合并 lanes。这个“先向上找变化源，再向下找依赖者”的结构，比全树广播更精确。

继续读 `scheduleContextWorkOnParentPath`。consumer 获得 lanes 后，工作还要沿祖先合并到 `childLanes`，否则 root 的后续 lane 计算可能看不到深处有工作。调试时分别记录三层信息：consumer.lanes 表示它要处理什么优先级，childLanes 表示祖先需要进入哪个子树，renderLanes 表示本次 render 实际允许处理哪些 Lane。把三者都叫“优先级”会掩盖它们的层级。

Context 与 memo 的组合可以用一个边界实验解释：给 Consumer 包 `memo`，保持其 props 不变，只改变 Provider value。若 Context 传播漏掉 consumer.lanes，Consumer 将不会更新；实际 React 会为依赖者安排工作。再给 Provider 与 Consumer 之间插入未读取 Context 的 memo 节点，验证 Context 仍能到达真正的读取者。这个实验针对的是源码依赖记录，不是推荐把所有状态都塞进 Context。

ref 的调试从 `markRef` 开始。ref 新建或引用变化会设置 `Ref | RefStatic`；相同 ref 对象不重新 attach；ref 从有到无也会安排 detach。进入 commit 后，HostComponent mutation 分支在 ref 变化时调用 `safelyDetachRef(current, current.return)`；layout 分支先递归 children，再 `commitHostMount`，最后 `safelyAttachRef(finishedWork, finishedWork.return)`。因此 ref 不属于 `useLayoutEffect` 的 Hook Effect 环，只是共享 commit 阶段。

React 19 的 callback ref cleanup 要按 `safelyDetachRef` 的真实分支阅读：若 `finishedWork.refCleanup` 是函数，调用 cleanup；否则 callback ref 收到 null；object ref 则把 current 设为 null。cleanup 调用后还会清空 alternate 上的记录，避免双 Fiber 重复执行。`commitAttachRef` 将 callback 的返回值保存为 `refCleanup`。这是 19.2 的实现事实，不应再概括成“callback ref 卸载时总是传 null”。

## 常见误解

阅读 lazy propagation 时，可以追问“为什么找到 consumer 后不立即遍历整棵树”。源码在 `lazilyPropagateParentContextChanges` 中找到 consumer 后暂不下探 children，把 childLanes 合并与后续遍历交给调度流程；deferred tree 对应路径则强制整棵子树传播。这是并发实现中的延迟策略，不能用“Context 只通知一层”概括。实际传播范围由依赖、Lane 与树状态共同决定。

另一个边界是 cache 组件使用的 `propagateContextChange`。该函数当前主要供 Cache 组件，源码仍有 TODO 标注。阅读时不要把它与 Provider/Consumer 的完整传播链视为同一个入口；函数名称相近，但参数、调用位置与目标 Fiber 不同。本章主线是 `propagateContextChanges`，遇到 cache 分支应另建调用图。

**误解一：Context value 存在 Provider Fiber 的 memoizedState。** 公共读取路径使用 Context 对象的 `_currentValue`；Fiber 保存 provider 栈关系与 consumer dependencies，三者分工不同。

**误解二：Provider 更新会让所有后代重渲染。** 传播只合并依赖该 Context 的 Fiber；父组件更新引发的普通 reconciliation 是另一条路径，不能归因于 Context 广播。

**误解三：`React.memo` 能阻止 Context 更新。** memo 主要处理 props；真正读取 Context 的 consumer 仍可通过 dependencies 与 lanes 被安排工作。

**误解四：childLanes 是 consumer 自己保存的 Lane。** childLanes 在祖先上汇总子树待处理工作，consumer.lanes 则在消费节点上；它们服务于不同计算层。

**误解五：ref 在 render 期间赋值。** render 只决定标记与引用，attach 在 layout，detach 在 mutation；直接写 ref.current 的用户代码当然不受这个内部阶段约束。

**误解六：callback ref cleanup 只是 `ref(null)` 的别名。** 19.2 中返回 cleanup 的 callback ref 优先调用 cleanup；无 cleanup 时才走 callback(null)。

## 小挑战

<details>
<summary>挑战 1：中间组件既不读也不转发 Context，Consumer 为什么仍能更新？</summary>

**验收标准**：能指出传播按 `dependencies` 找到真正的读取者，通过 consumer.lanes 与祖先 childLanes 冒泡安排工作。

**参考答案**：Provider 变化时 `propagateContextChange` 遍历依赖该 context 的 Consumer，给它们标记 lanes 并沿 return 冒泡 childLanes。中间组件不需要读 value，也不承担转发职责。

</details>

<details>
<summary>挑战 2：父组件重渲染时，callback ref 一定会 detach 再 attach 吗？</summary>

**验收标准**：能区分实例未变、callback 引用未变、callback 内容变了三种情况，并说明 React 19 的 cleanup 先于新 callback 调用。

**参考答案**：不一定。实例与 callback 引用都未变时通常不会重复 attach；只有新闭包产生不同 callback 引用时才会 detach 旧、attach 新。React 19 中旧 callback 返回的 cleanup 会先执行。

</details>

## 自测题（先自己想，再展开答案）

做 ref 实验时，建议把“实例没变”“callback 引用没变”“callback 内容变了”分开。前两者不应仅因父组件重渲染而重新 attach；第三个若通过新闭包产生新 callback 引用，则可能 detach 旧 callback、attach 新 callback。React 19 返回 cleanup 后，旧 callback 的 cleanup 会先执行，然后才调用新 callback，这比只观察 `ref.current` 最终值更能说明提交顺序。

自测题可以增加一个反例：Provider 创建了新 value 对象，但字段完全相同。Context 使用引用相等比较，因此 Consumer 仍可能被安排 render；不要用“视觉内容相同”替代 `Object.is` 判断。若 consumer 自己使用 memo 或自行 bailout，需要进一步区分“被安排工作”和“最终产生 commit”。Profiler 的 render 记录与 commit 记录要分别看。

练习：画出一棵 Provider—Memo—Consumer—Host 树，标出 `_currentValue`、dependencies、consumer.lanes、祖先.childLanes 与 ref flags 分别位于哪里。再做一次 Provider value 引用不变、一次引用改变、一次 Consumer key 改变，分别预测 Profiler 中哪些节点更新、ref 是否重新 attach。

<details>
<summary>为什么中间组件不读 Context，Context 仍能到 Consumer？</summary>

**题目**：为什么中间组件不读 Context，Context 仍能到 Consumer？

**答案**：传播按 dependencies 找真正读取者，不要求中间组件转发 props。

</details>


<details>
<summary>为什么 consumer 更新后还要合并祖先 childLanes？</summary>

**题目**：为什么 consumer 更新后还要合并祖先 childLanes？

**答案**：root/父节点需要知道子树存在待处理 Lane，才能在后续选择 renderLanes 并进入相应工作。

</details>


<details>
<summary>`NeedsPropagation` 与 `DidPropagateContext` 分别表达什么？</summary>

**题目**：`NeedsPropagation` 与 `DidPropagateContext` 分别表达什么？

**答案**：前者表示传播尚未完成、需要继续处理；后者表示这条路径已完成传播，可停止重复处理。

</details>


<details>
<summary>object ref 与 callback ref 的 layout attach 有何区别？</summary>

**题目**：object ref 与 callback ref 的 layout attach 有何区别？

**答案**：`commitAttachRef` 对 object ref 写 `current = instance`，对 callback ref 调用函数并保存其 cleanup 返回值。

</details>


<details>
<summary>为什么 ref 变化会在 mutation 先 detach、layout 再 attach？</summary>

**题目**：为什么 ref 变化会在 mutation 先 detach、layout 再 attach？

**答案**：旧实例清理与 DOM 变更处于 mutation，新实例挂载处于 DOM 完成后的 layout，保证 callback 读取到正确节点与提交状态。

</details>


<details>
<summary>为什么 Context 值引用相同但字段改变时，Consumer 不一定因 Context 更新？</summary>

**题目**：为什么 Context 值引用相同但字段改变时，Consumer 不一定因 Context 更新？

**答案**：传播与快照比较使用 Object.is；同一引用的字段修改不构成新的 Context value，用户 mutate 也不符合不可变更新预期。

</details>

## 小结

- Context 不靠 props 转发：Consumer 在 `dependencies` 上登记，Provider 变化按依赖传播 lanes。
- value 用引用比较；「看起来一样」的新对象仍可能安排 Consumer 重新 render。
- 被安排 render 不等于产生 commit，memo 或 bailout 仍可能让最终输出不变。
- ref 的 detach/attach 发生在 commit：React 19 的 callback cleanup 先于新 callback 调用。

## 延伸源码

从 [ReactFiberNewContext.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberNewContext.js) 的 `pushProvider`、`readContextForConsumer`、`propagateParentContextChanges`、`propagateContextChanges`、`scheduleContextWorkOnParentPath` 开始。随后对照 [ReactFiberBeginWork.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberBeginWork.js) 的 `updateContextProvider`、`updateContextConsumer`、`checkIfContextChanged`、`markRef`。最后进入 [ReactFiberCommitEffects.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberCommitEffects.js) 的 `commitAttachRef`、`safelyAttachRef`、`safelyDetachRef`，把上一章的 commit 阶段应用到 host ref 上。
