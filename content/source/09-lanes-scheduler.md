---
title: "Lane 优先级与 Scheduler 调度"
slug: "09-lanes-scheduler"
order: 9
level: 高级
summary: "用位运算表达 pending、suspended、pinged 与 entanglement。"
demo: demos/demo-scheduler.html
demoTitle: "优先级与时间切片"
---

## 你会学到

- 用位运算表达 pending、suspended、pinged 与 entanglement。
- 读懂 `getNextLanes` 的选择顺序，而不是把它当成「取最高优先级」。
- 解释 root microtask 与 Scheduler callback 的分工。
- 把 Performance Tracks 中的让出与源码中的 `shouldYieldToHost` 对应起来。

## 先看现象：一个数字解释不了「同时等待、随时让出」

同一个 root 上可能同时有输入事件、transition、retry 与 hydration 工作；Performance 里主线程被交还浏览器，之后又继续未完成的任务。一个 `priority` 数字无法表达「这几项一起完成、那几项暂时挂起」，这就是 Lane 位掩码要解决的问题。

### 从问题切入：React 如何同时表达优先级、等待与让出

一次 root 上可能同时有离散输入、默认更新、transition、重试与 hydration 工作。若只用一个 `priority` 数字，很难表达“这些更新一起完成”“这几项暂时挂起”“这个 Lane 与另一个 Lane 纠缠”。React 19.2 使用 31 位 Lane 掩码：一个更新可携带一个或一组 Lane，root 用位运算维护 pending、suspended、pinged 等集合。

Lane 只解决“哪些工作有资格参与 render”；Scheduler 解决“当前回调何时让出主线程”。两者不是同一个调度器。`ensureRootIsScheduled` 甚至不直接创建全部 Scheduler callback：它先把 root 放进 scheduled root 链表并确保 microtask，真正选择 Lane、映射优先级、安排 callback 的工作发生在 microtask 中。这个细节是读懂 React 调度时序的关键。

## 静态架构图

```text
事件 / transition / render 阶段
  -> requestUpdateLane
  -> update.lane
  -> scheduleUpdateOnFiber
       markRootUpdated: root.pendingLanes |= lane
       ensureRootIsScheduled
            scheduled root 链表 + microtask
                 |
                 v
       processRootScheduleInMicrotask
            getNextLanes(root)
            markStarvedLanesExpired
            Sync -> 微任务末尾 flush
            非 Sync -> Scheduler.scheduleCallback
                         |
                         v
       performWorkOnRootViaSchedulerTask
            flush pending passive
            workLoopConcurrentByScheduler
                 |
                 v
       Scheduler.workLoop -> shouldYieldToHost
            MessageChannel / setImmediate / setTimeout
```

位掩码负责选择，work loop 负责执行单元，host callback 负责把线程交还浏览器。调试时应分别观察这三层，不能把一次 yield 误认为 root 已经选择了另一个 Lane。

## 真实源码函数表

先读 Lane 位运算 → `getNextLanes` → `ensureRootIsScheduled` 的 microtask → Scheduler 的 workLoop；Lane 与 Scheduler 不是同一个调度器。

| 函数 | 所在文件 | 责任 |
| --- | --- | --- |
| `requestUpdateLane` | `packages/react-reconciler/src/ReactFiberWorkLoop.js` | 将事件、transition 与 render 阶段映射为 Lane |
| `markRootUpdated` | `packages/react-reconciler/src/ReactFiberLane.js` | 合并 pendingLanes，并维护 suspended/pinged/warmed 集合 |
| `getNextLanes` | 同上 | 排除 Idle/suspended，结合 pinged、warmed、WIP 选择下一批 Lane |
| `markRootSuspended / markRootPinged` | 同上 | 挂起、唤醒 Lane 集合 |
| `markSpawnedDeferredLane / markRootEntangled` | 同上 | 建立与传递 Lane entanglement |
| `ensureRootIsScheduled` | `packages/react-reconciler/src/ReactFiberRootScheduler.js` | 加入 scheduled root 链表，安排 microtask |
| `scheduleTaskForRootDuringMicrotask` | 同上 | 选 Lane、判断过期、同步 flush 或注册 Scheduler callback |
| `workLoopConcurrentByScheduler` | `ReactFiberWorkLoop.js` | 在 `shouldYield()` 为 false 时执行 Fiber unit |
| `workLoop` | `packages/scheduler/src/forks/Scheduler.js` | 执行任务并在必要时返回 continuation |
| `shouldYieldToHost` | 同上 | 根据时间预算、绘制需求与任务过期状态判断让出 |
| `requestHostCallback` | 同上 | 选择 MessageChannel/setImmediate/setTimeout 执行宿主回调 |

[ReactFiberLane.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberLane.js) 是位运算主地图；[Scheduler.js](https://github.com/facebook/react/blob/v19.2.0/packages/scheduler/src/forks/Scheduler.js) 是浏览器让出机制的主地图。不要只读 reconciler 的同名 wrapper，它只是把 scheduler 包的能力映射到 React。

## 精选短代码与调用链

四个位运算就是全部基础：`&`、`|`、`~` 与相等检查。19.2 用 31 位、低位优先；TransitionLanes 是一组位，不是一个单独 bit。

Lane 是 bitmask，核心运算保持简单：

```js
const includesSomeLane = (a, b) => (a & b) !== NoLanes;
const isSubsetOfLanes = (set, subset) => (set & subset) === subset;
const mergeLanes = (a, b) => a | b;
const removeLanes = (set, subset) => set & ~subset;
```

19.2 使用 31 位，低位优先。按从低到高的顺序：SyncHydration 为 bit 0，Sync 为 bit 1，InputContinuousHydration 为 bit 2，InputContinuous 为 bit 3，DefaultHydration 为 bit 4，Default 为 bit 5，Gesture 为 bit 6，TransitionHydration 为 bit 7；TransitionLanes 覆盖 bit 8–21，其中 TransitionUpdateLanes 为 bit 8–17，TransitionDeferredLanes 为 bit 18–21；RetryLanes 为 bit 24–27，SelectiveHydration 为 bit 25，IdleHydration 为 bit 26（它们与 Idle 会复用部分 RetryLanes 的二进制位，因此这些语义组的区间在数值上重叠），Idle 为 bit 27，Offscreen 为 bit 28，Deferred 为 bit 29。不要把 TransitionLane 理解成一个单独 bit：源码中存在一组 TransitionLanes，具体请求会 claim 其中一个可用位。

`getNextLanes` 不是单纯返回 `getHighestPriorityLanes(pendingLanes)`。它先排除 Idle，再排除 suspended；然后考虑 pinged lanes、即将 warm 的 lanes、当前 WIP lanes 与过期规则。Default 通常不打断正在进行的 Transition，但更高优先级 Sync/输入工作可以打断。若 WIP 的 lanes 与新 pending 有交集，则继续处理该集合，避免无意义重启。

root schedule 的调用链是：

```text
requestUpdateLane -> scheduleUpdateOnFiber
  -> markRootUpdated(root, updateLane)
  -> ensureRootIsScheduled(root)
  -> scheduleMicrotask(processRootScheduleInMicrotask)
  -> scheduleTaskForRootDuringMicrotask
  -> scheduleCallback(SchedulerPriority, performWorkOnRootViaSchedulerTask)
  -> performWorkOnRoot -> shouldTimeSlice
  -> workLoopConcurrentByScheduler
```

`markRootUpdated` 对新非 Idle Lane 的处理会清掉对应 suspended/pinged/warmed 过期状态；`markRootSuspended` 合并 suspendedLanes、清理 pinged，并可能把 Lane 标为 warm；`markRootPinged` 只唤醒已经 suspended 的 Lane。状态集合之间的转换，比 Lane 数字本身更能解释“为什么 Promise 完成后 React 还没有立即提交”。

## Mermaid 流程图

```mermaid
flowchart TD
  A[更新入队] --> B[markRootUpdated 合并 pendingLanes]
  B --> C[ensureRootIsScheduled 安排 microtask]
  C --> D[getNextLanes 计算候选集合]
  D --> E{包含 SyncLane}
  E -->|是| F[在 microtask 队列同步 flush]
  E -->|否| G[映射 Scheduler priority 并 scheduleCallback]
  G --> H[Scheduler.workLoop]
  H --> I{shouldYieldToHost}
  I -->|否| J[performUnitOfWork]
  J --> H
  I -->|是| K[返回 continuation]
  K --> L[MessageChannel 等宿主机制再次调度]
  L --> H
  J --> M{render 抛 thenable}
  M -->|是| N[markRootSuspended / 等待 ping]
  M -->|否| O[完成 render 并 commit]
  N --> P[thenable resolve -> pingSuspendedRoot]
  P --> Q[markRootPinged -> ensureRootIsScheduled]
  Q --> D
```

这里存在两级循环：内层 Fiber work loop 检查 `shouldYield()`，外层 Scheduler callback 检查是否把 continuation 排回宿主。一级让出并不销毁 WIP root；恢复后从上次 Fiber 单元继续。高优先级更新到来时，则可能让新的 root schedule 抢占旧 callback，而不是只在旧 callback 尾部追加任务。

还有两个集合需要在阅读时单独标注。`warmedLanes` 表示曾经 suspended、但已接近可重新尝试的 Lane；它不等于 pingedLanes，也不表示数据已经可用。`expiredLanes` 由 root schedule 标记，用于让等待过久的工作摆脱常规时间切片限制。一个更新可以同时出现在 pending 与 suspended 集合中，因为 pending 表示“尚未完成”，suspended 表示“暂时不可 render”；二者不是互斥状态。

`markRootFinished` 则处理 render 完成后的集合迁移：从 pendingLanes 去掉本次完成 Lane，并清理 suspended/pinged/expired 与相关 entanglement。不要把“getNextLanes 选出了它”直接等同于“commit 已完成”。选择发生在 render 前，完成发生在 render 后；中间若再次 suspend，Lane 仍可能回到等待集合。Performance 记录中的 render 与 commit 分界，正好对应这两个时机。

`performWorkOnRoot` 的 `shouldTimeSlice` 也值得逐步核对。非 forceSync、非 blocking lane、非 expired lane 的并发 render 会进入时间切片；prerender 即使面对 sync lane 也可能切片。这里判断的是“本次 root render 是否采用并发 work loop”，不是再次修改 update 的优先级。SyncLane 选择与 Scheduler callback 选择都不能单独决定一个 Fiber 是否会中途让出。

## 配套 demo 操作：模型与真实行为

先预测：transition 渲染大树时连续输入会不会打断它？再用 Performance 记录一次 yield 与一次高优先级更新来验证。

打开 `../examples/SchedulerDemo.tsx`，点击“开始低优先级任务”。模型有九个成本 20ms 的工作，切片预算固定为 80ms，每 140ms 现实时间推进一个虚拟工作单元；运行中点击“插入紧急输入”，观察下一拍抢占、低优先级任务从第一个未完成单元恢复。暂停会清理 demo 的 interval，继续则恢复。

**这是教学模型，不是 React Scheduler。** 80ms 不是 React 的固定切片常量，140ms  tick 也不是 MessageChannel，工作队列也不是 Lane 掩码。模型不执行 Fiber render、不选择 `getNextLanes`、不模拟 root entanglement。它的价值是把“当前工作可被放弃、稍后从断点继续”变成可见动画，而不是复刻真实调度算法。

真实行为实验应使用页面之外的 React 组件：创建一棵较大的树，用 `startTransition` 触发重 render，同时保持连续输入；在 React DevTools Performance 面板查看输入响应、长任务与 render/commit。也可以用 React Profiler 记录一次 transition 更新与普通更新，比较更新何时开始、是否分多次 render。不要用 demo 的虚拟 elapsed 预测浏览器耗时。

## 调试验证方法

先验证 31 位布局与 helper。把 SyncLane、DefaultLane、TransitionLane 代入 `mergeLanes/removeLanes/isSubsetOfLanes`，手算一次“pending 包含 Default 与 Transition，suspended 包含 Default”的结果。再读 `getNextLanes`，标出每个 early return 的条件。这样可以解释为什么 suspended 的 Default 不会仅因 pending 中存在就被选择。

接着跟踪 `ensureRootIsScheduled` 的 scheduled root 链表。若已有 microtask，新 root 可能只加入链表；新 callback 的优先级取决于 root schedule，而不是每个 update 各自立即占用一个 Scheduler 任务。`processRootScheduleInMicrotask` 与 `scheduleTaskForRootDuringMicrotask` 才处理 expiration、Lane 选择和 callback 复用。若两个 root 映射到相同 Scheduler priority，可能复用已有 callback；priority 改变时，旧 callback 被 cancel，新的被安排。

Scheduler 侧的 `frameYieldMs` 来自 `SchedulerFeatureFlags.js`，值为 5ms。`shouldYieldToHost` 在需要让出绘制，或当前 callback 已运行超过 frame interval 时返回 true；同时考虑任务是否过期。未过期任务可以 break 并返回 continuation callback，continuation 会立即让出主线程。不要把它讲成“每 5ms 必定切换一次”，也不要把 reconciler 中另一套 25ms/5ms 启发式 work loop 与主 Scheduler 路径混淆。

宿主调度分支按环境选择：可用时优先 `localSetImmediate`，DOM/Worker 环境通常使用 MessageChannel，最后回退 setTimeout。MessageChannel 通过 `port.postMessage(null)` 安排下一次 `performWorkUntilDeadline`，`requestHostCallback` 保证只有一个 message loop running。浏览器里看不到 setTimeout(0) 并不代表 Scheduler 没有异步调度；应检查 MessageChannel 路径。

entangled lanes 要用具体场景读。`markSpawnedDeferredLane` 把 spawned deferred Lane 与 DeferredLane、父 render 的 UpdateLanes 关联，避免多个 useDeferredValue 形成层层等待的 deferred waterfall；`markRootEntangled` 再传播纠缠关系。一个 Lane 完成时，不能只做 `pendingLanes &= ~lane` 就结束，`markRootFinished` 还会清理 entanglement 等状态。这里是“若干 Lane 的进度互相约束”，不是优先级相加大求和。

## 常见误解

还可以用“同一个更新何时改变身份”检查理解。dispatch 时 update 获得 lane；进入 render 后，它可能因 renderLanes 不同而被应用或保留；Suspense 挂起时，root 的 suspendedLanes 改变；Promise ping 后，pending Lane 重新获得调度资格。整个过程中 update 并不需要被改写成用户可见的新 action。变化的是它能否参与、root 何时调度以及 WIP 是否复用。

root schedule 与 Scheduler 的关系也不是一一对应。一个 Scheduler callback 在真正执行前会再次 flush pending passive effects，并重新计算 root schedule 与 lanes；此前选择的 callback priority 不能保证进入 work loop 时仍处理同一批 Lane。若其间来了更高优先级工作，callback 可能被 cancel 或被新任务替代。因此调试日志应记录 callback 注册、callback 开始、getNextLanes、render commit 四个节点，而不是只记录事件发生时间。

时间切片的单位是 `performUnitOfWork` 返回的 Fiber 工作，不是用户组件 render 函数的严格计时边界。一个 Fiber 内部可能做较多工作，`shouldYieldToHost` 只在外层循环检查。把 5ms 当作“任何组件都会在 5ms 内被硬中断”是错误的；React 是在工作单元之间寻找让出点，不能保证单个用户函数被抢占。

**误解一：Lane 就是 Scheduler priority。** Lane 是 root/render 的位集合；Scheduler priority 是 callback 调度参数，二者在 root schedule 中映射。

**误解二：数字越小越慢。** 在 19.2 Lane 布局中低位优先，SyncLane 优先于 Default/Transition；但 Lane 不是可比较的普通数字。

**误解三：`ensureRootIsScheduled` 当场执行 render。** 它只维护 scheduled root 与 microtask；实际选 Lane 和 callback 注册在其后。

**误解四：yield 就是取消 render。** 未完成任务通过 continuation 恢复，WIP 树保留；新优先级工作可能抢占并重算。

**误解五：5ms 是每个 Fiber 的执行上限。** 它是 host yield 的 frame interval 参数，不是单个 Fiber 的成本保证。

**误解六：Promise resolve 会同步 commit。** 它先触发 ping、root schedule、Lane 选择与 render；同步/legacy 与并发路径也有差别。

## 小挑战

<details>
<summary>挑战 1：为什么 update 只携带一个 Lane，而 root 要维护 lanes 集合？</summary>

**验收标准**：能说明一次更新属于一个或一组工作，root 要同时管理 pending/suspended/pinged 多批工作。

**参考答案**：update 描述自己的工作归属；root 是多个工作批次的汇聚点，需要集合位运算来标记、排除、合并与清理不同状态。

</details>

<details>
<summary>挑战 2：`getNextLanes` 为什么先排除 suspended lanes？</summary>

**验收标准**：能指出这些 Lane 正在等待数据或边界恢复，即使还在 pending 中也没有资格立即参与本次 render。

**参考答案**：suspended lanes 对应的工作正在等待 wakeable 或边界恢复；把它们排除后，`getNextLanes` 还要综合 pinged、warmed、WIP 与过期规则，而不是简单取最高位。

</details>

## 自测题（先自己想，再展开答案）

阅读 `getNextLanes` 时建议把每个分支写成一句完整条件，而不是只记函数顺序。例如非 Idle pending 为空会怎样，suspended 排除后是否还有 pinged，warmed 是否在 render 开始前重新计时，WIP lanes 与新 pending 是否允许复用。把这些条件列成表后，可以用不同 Lane 组合逐项代入，验证自己对 Default 不打断 Transition、Sync 可抢占等规则的理解。

实验还可以专门观察 expired lane。构造一个需要等待但最终可完成的 transition，让默认更新持续到来，再用 Performance 记录等待时间与恢复过程。源码的过期规则属于实现细节，不应在业务代码里手动模拟；实验目的是识别“等待过久后调度策略改变”，而不是依赖某个固定毫秒阈值。

练习：在 Performance 面板记录“transition 大树渲染 + 连续输入”，标出至少一次 yield 与一次高优先级更新。再把 React Profiler 的 update 来源与 Lane 名称对照，注意 Profiler 展示不等于源码内部 pendingLanes 的可视化。最后用纯位运算脚本验证 entanglement 的合并与清理，不在生产代码里依赖 Lane 常量。

<details>
<summary>为什么 update 携带 Lane，而 root 使用 lanes 集合？</summary>

**题目**：为什么 update 携带 Lane，而 root 使用 lanes 集合？

**答案**：一次更新可属于一个或一组工作，root 同时管理多批 pending/suspended/pinged 工作，需要集合位运算。

</details>


<details>
<summary>`getNextLanes` 为什么先排除 suspended？</summary>

**题目**：`getNextLanes` 为什么先排除 suspended？

**答案**：这些 Lane 正在等待数据或边界恢复，即使仍在 pending 中，也没有资格立即参与本次 render。

</details>


<details>
<summary>Sync 与非 Sync 在 root microtask 中的差别是什么？</summary>

**题目**：Sync 与非 Sync 在 root microtask 中的差别是什么？

**答案**：Sync lane 会在 microtask 阶段 flush，非 Sync 映射为 Scheduler callback 并进入可让出 work loop。

</details>


<details>
<summary>MessageChannel 的作用是什么？</summary>

**题目**：MessageChannel 的作用是什么？

**答案**：作为宿主机制再次执行 Scheduler callback，使 React 能把主线程交还浏览器后再继续未完成工作。

</details>


<details>
<summary>entanglement 解决什么问题？</summary>

**题目**：entanglement 解决什么问题？

**答案**：约束相关 spawned/deferred/update Lane 的完成与唤醒，避免 transition 或 deferred 工作形成不必要的串行 waterfall。

</details>


<details>
<summary>为什么进入 Scheduler callback 后还要重新计算 Lane？</summary>

**题目**：为什么进入 Scheduler callback 后还要重新计算 Lane？

**答案**：注册 callback 与真正开始 render 之间可能有新更新或 passive flush，root schedule 已变化，必须重新选择 eligible lanes。

</details>

## 小结

- Lane 是 31 位掩码，低位优先级更高；root 用集合位运算管理多批工作。
- `getNextLanes` 综合 Idle、suspended、pinged、WIP 与过期规则，不是单纯取最高优先级。
- `ensureRootIsScheduled` 先经 microtask 再决定是否创建 Scheduler callback。
- Scheduler 只负责回调排队、让出与恢复；组件状态仍由 Fiber 与更新队列描述。

## 延伸源码

先读 [ReactFiberLane.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberLane.js) 的 Lane 定义、`getNextLanes`、`markRootUpdated/Suspended/Pinged/Finished` 与 entanglement 函数。再读 [ReactFiberRootScheduler.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberRootScheduler.js) 的 `ensureRootIsScheduled`、`processRootScheduleInMicrotask`、`scheduleTaskForRootDuringMicrotask`。最后对照 [ReactFiberWorkLoop.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberWorkLoop.js) 的 `workLoopConcurrentByScheduler` 和 [Scheduler.js](https://github.com/facebook/react/blob/v19.2.0/packages/scheduler/src/forks/Scheduler.js) 的 `workLoop`、`shouldYieldToHost`、`requestHostCallback`。
