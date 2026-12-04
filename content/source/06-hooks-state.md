---
title: "Hooks 链表与状态队列"
slug: "06-hooks-state"
order: 6
level: 进阶
summary: "解释 Hook 为什么按链表顺序读取，而不是按名字查找。"
demo: demos/demo-state-queue.html
demoTitle: "状态队列重放"
---

## 你会学到

- 解释 Hook 为什么按链表顺序读取，而不是按名字查找。
- 画出 `queue.pending` 环形队列与 `baseQueue` 的关系。
- 说明 eager bailout 与 render 阶段重放各自的触发条件。
- 解释并发渲染中被跳过的 update 为什么必须保留下来。

## 先看现象：少写一个 Hook，整个组件的状态就错位了

把条件分支里的 `useState` 删掉，下一次点击后另一个 state 突然变成了字符串；DevTools 的 Hooks 面板里也没有名字索引。React 没有按变量名存 Hook，它只按 `memoizedState` 链表的顺序读写——这正是「Hooks 不能在条件中调用」的源码层面原因。

### 从问题切入：setState 为什么不会立刻改变组件里的变量

事件里执行 `setCount(count + 1)`，函数当前作用域中的 `count` 不会因此变化。下一次渲染之所以看到新值，不是因为 React 修改了旧变量，而是因为它为组件保存了一组 Hook 记录，并为这次 dispatch 创建了一个更新对象。更新经过调度、render 与 commit，最后产生新的 `memoizedState`。

这里要同时回答四个问题：Hook 按什么顺序找到？更新如何进入队列？为什么 reducer 可能在 eager bailout 中被提前执行？为什么某些更新在并发渲染中会被跳过、随后又能重新应用？本章以 React 19.2.0 的 `ReactFiberHooks.js` 为主线，把“状态变量”还原为 Fiber 上的链表、队列和 Lane 过滤过程。

## 静态架构图

```text
FunctionComponent Fiber
  memoizedState
      |
      v
  hook #1 --next--> hook #2 --next--> hook #3
  memoizedState   queue           memoizedState
  baseState       pending
  baseQueue       lastRenderedReducer
                  lastRenderedState

事件 -> dispatchSetState -> update 入环 -> scheduleUpdateOnFiber
                                      |
                                      v
                         renderWithHooks / updateReducer
                                      |
                                      v
                          新 Hook / 新 state / commit
```

一个组件实例通常对应一条 Hook 链表；`useState` 返回的 dispatch 函数通过闭包绑定 Fiber 与 Hook 队列。React DevTools 中显示的 Hooks 面板是调试视图，不是源码用来读取 Hook 的数据结构。生产实现不会维护一个按名字查找的 Map。

## 真实源码函数表

从 `resolveDispatcher` → `renderWithHooks` → `mountReducer`/`updateReducer` → `dispatchSetStateInternal`；DevTools 面板不是源码使用的数据结构。

| 函数 | 所在文件 | 责任 |
| --- | --- | --- |
| `resolveDispatcher` | `packages/react/src/ReactHooks.js` | 从 `ReactSharedInternals.H` 取得当前渲染器 dispatcher |
| `renderWithHooks` | `packages/react-reconciler/src/ReactFiberHooks.js` | 设置 current/WIP 游标、Hooks dispatcher，并恢复渲染上下文 |
| `mountWorkInProgressHook` | 同上 | 创建空 Hook 并追加到 WIP 链表 |
| `updateWorkInProgressHook` | 同上 | 按顺序克隆 current Hook，检查开发期 Hook 类型 |
| `useState / useReducer` | `packages/react/src/ReactHooks.js` | 公共入口，只负责分派 |
| `mountState / updateState` | `ReactFiberHooks.js` | 把 `useState` 转成基于 `basicStateReducer` 的 reducer Hook |
| `updateReducerImpl` | 同上 | 合并、过滤、重放 pending updates，维护 baseState/baseQueue |
| `dispatchSetStateInternal` | 同上 | 构造更新环、尝试 eager bailout、入队并调度 |
| `requestUpdateLane` | `packages/react-reconciler/src/ReactFiberWorkLoop.js` | 根据事件、transition、render 阶段确定更新 Lane |
| `scheduleUpdateOnFiber` | 同上 | 标记 root 并确保根调度 |

这些函数分成三层：公共 API 决定“调用谁”，Hook 实现决定“记录什么”，root/work loop 决定“何时处理”。把三层混在一起，就容易误以为 setter 自己执行了 reducer 并修改 DOM。

## 精选短代码与调用链

读这段时只看两件事：Hook 如何挂到 `memoizedState` 链上，以及 `queue.pending` 环如何把多次 dispatch 串起来。

首次 mount 时，`mountWorkInProgressHook` 创建的对象核心字段如下：

```js
const hook = {
  memoizedState: null,
  baseState: null,
  baseQueue: null,
  queue: null,
  next: null,
};
```

首节点挂到 `currentlyRenderingFiber.memoizedState`，后续节点通过 `next` 连接。更新时 `updateWorkInProgressHook` 按 current 链表顺序克隆；clone 的 `queue` 与 current 共享引用，但 `memoizedState`、`baseState`、`baseQueue` 从 current 开始。这使 WIP 可以保存“正在尝试的渲染结果”，而不立即破坏已提交树。

`useState` 的核心分派只有两层：

```js
export function useState(initialState) {
  const dispatcher = resolveDispatcher();
  return dispatcher.useState(initialState);
}
```

```js
function basicStateReducer(state, action) {
  return typeof action === 'function' ? action(state) : state;
}
```

注意 `basicStateReducer` 的函数分支返回 `action(state)`，非函数分支返回 `action`。setter 的类型名称可能叫 `Dispatch<SetStateAction<S>>`，但 reducer 并不理解 `SetStateAction` 这个类型；它只是在运行时判断 action 是否为函数。

典型调用链是：

```text
useState -> dispatcher.useState -> updateState
  -> updateReducer(basicStateReducer, initialState)
  -> updateReducerImpl

setter -> dispatchSetState -> requestUpdateLane
  -> dispatchSetStateInternal -> scheduleUpdateOnFiber
```

`mountStateImpl` 创建共享 update queue，字段包括 `pending`、`lanes`、`dispatch`、`lastRenderedReducer`、`lastRenderedState`。返回值中的 setter 是稳定绑定，不随每次渲染重新创建。这也是为什么 setter 可以安全地从旧闭包、事件回调或 Effect 中调用。

队列的“环”来自 update 之间的 `next` 引用，而不是一个带有固定 head/tail 下标的存储桶。`enqueueConcurrentHookUpdateAndEagerlyBailout` 会把新 update 与 `queue.pending` 连接起来；空队列时，新节点的 `next` 指向自己。render 开始时，pending 环与 baseQueue 环被拼接，以便按先后顺序处理所有候选更新。因此源码变量 `lastRenderedState` 和 `hook.baseState` 看起来相似，职责却不同：前者服务于 dispatch 时的乐观比较，后者服务于当前 Lane 下的重放起点。

`updateReducerImpl` 也不能简化成一句“从头执行函数”。循环先寻找第一个尚未跳过的 update，并据它计算 newBaseState；随后真正执行匹配 Lane 的 reducer，同时把没有匹配的 update 保存下来。遇到已应用但之前存在 skip 的 update 时，React 将它转成 `NoLane` 更新放进新的 baseQueue，使低优先级渲染能从相同基线重新计算。结束时三个结果分别写回 `hook.memoizedState`、`hook.baseState` 和 `hook.baseQueue`。这正是“中断后恢复”不只是继续往后跑，而是能够保持状态语义的原因。

还要区分 Hook clone 与 queue 共享。WIP Hook 是新的对象，所以正在进行的 render 可以逐步覆盖 memoizedState；queue 是 Fiber 两侧共同持有的更新容器，新 dispatch 才能被两边看到。若把整个 Hook 连同 queue 全部替换，提交前入队的更新可能失去追踪位置。源码将可变容器与每次 render 的状态副本分开，是理解双 Fiber 树的重要一步。

## Mermaid 流程图

```mermaid
flowchart TD
  A[调用 setter] --> B[requestUpdateLane 得到本次 Lane]
  B --> C[创建 action/lane/hasEagerState 等 update]
  C --> D{队列为空且可 eager 计算}
  D -->|是| E[用 lastRenderedReducer 计算 eagerState]
  E --> F{Object.is 等于 lastRenderedState}
  F -->|是| G[eager bailout，可能不调度]
  F -->|否| H[写回 hasEagerState 与 eagerState]
  D -->|否| I[将 update 链成环并入队]
  H --> I
  I --> J[scheduleUpdateOnFiber]
  J --> K[render: queue.pending 与 baseQueue 合并]
  K --> L{该 update Lane 是否属于 renderLanes}
  L -->|是| M[执行 reducer，推进 newState]
  L -->|否| N[保留到 newBaseQueue]
  M --> O[写回 memoizedState/baseState/baseQueue]
  N --> O
```

这张图最重要的分支不是“是否等于旧值”，而是“**谁**在比较”。dispatch 时可以用 last rendered reducer 做一次乐观计算；render 时仍要按实际 renderLanes 走完整队列。两条路径的输入未必相同，所以 eagerState 只是候选，不是绕过队列的最终真理。

## 配套 demo 操作：模型与真实行为

先预测：连续三次 `setN(n + 1)` 与三次 `setN(c => c + 1)` 的最终值，再用 demo 或断点验证队列重放。

打开 `../examples/StateQueueDemo.tsx`。页面明确标记为“简化模型”：点击“提交 A/B/C”会把每条 `+1` 更新放进教学数组；“逐步重放”每次应用一条，“全部重放”一次处理剩余更新；“重置”清空模型。`baseState`、`baseQueue` 与环形槽位借用源码术语，但 `processed`、容量 6、A/B/C 标签都不是 Fiber 的真实字段，模型也不会执行 React 的真实 Lane 过滤。

建议依次做三组操作。第一，连续提交 A、B、C，再逐步重放，观察结果按入队顺序累加，而不是按标签排序。第二，提交后立即全部重放，比较模型显示的“已处理起点”和“待处理数量”。第三，重置后用配套实验代码连续调用三次函数式 setter，观察 `0 → 3`，再用三次捕获旧值的 setter，观察只得到 `1`。

模型对应的是队列重放概念；真实 React 还有并发合并、Lane 跳过、rebase、eager bailout 与 commit。不要把模型中的固定槽位覆盖机制解释成 React 用固定长度数组存 updates；真实 `pending` 是 update 对象通过 `next` 组成的环。

真实代码实验可以额外比较“连续三次普通 set”和“普通 set 后再 startTransition”。前者可能在同一次 render 中处理全部匹配更新；后者可能先提交普通部分，再处理 transition 部分。不要用按钮点击后的最终数字反推中间过程，应在 Profiler 的 commit 记录中寻找分界。demo 本身没有并发机制，无法验证这个区别；它只负责把“队列里还有未处理项”这件事变得可见。

## 调试验证方法

先读 `updateReducerImpl`，重点不是从第一行顺着读，而是定位四个局部变量：`newBaseState`、`newState`、`newBaseQueueLast` 与 `newBaseQueue`。遍历开始前，React 将 `queue.pending` 与 `hook.baseQueue` 合并；遇到不包含在 renderLanes 中的 Lane，会 clone 该 update 并保留。已应用 update 如果前面存在被跳过节点，也可能以 `NoLane` 留在 baseQueue，供后续低优先级 render 重新推导状态，而不是重复执行用户 reducer。

最直接的实验是同一个组件里混用普通更新与 transition：

```jsx
const [n, setN] = useState(0);
startTransition(() => setN(v => v + 1));
setN(v => v + 1);
```

在 React DevTools Profiler 中记录更新来源和 render 次数；不要试图在控制台直接打印 `hook.baseQueue`，因为 Hook 链表是内部结构，生产构建与开发构建也不能作为稳定公共接口。若 hook 顺序改变，开发环境会通过 `hookTypesDev` 给出诊断；生产环境没有这层顺序类型校验，但链表访问仍按位置进行。

还可以验证 eager bailout：在 reducer 中记录调用次数，连续 set 一个 `Object.is` 相同的值，再与不同值对照。dispatch 的 eager reducer 与 render 的正式 reducer 不能混为一次调用，日志次数也不等于 state 一定被渲染了几次。观察提交与性能记录，才能区分“跳过调度”“跳过某次 render”与“没有 DOM 差异”。

## 常见误解

**误解一：Hook 存在一个以变量名索引的对象里。** 实际是按调用顺序挂成的链表。条件调用会改变后续节点对应关系，因此 Hooks 必须保持稳定顺序。

**误解二：dispatch 会立刻执行所有 action。** 普通入队路径只构造 update；只有空队列等条件满足时，才可能做一次 eager reducer。正式结果由后续 render 决定。

**误解三：baseQueue 是“以后才执行的新队列”。** 它是低优先级重放和 rebase 的保留结构，保存的是当前 renderLanes 暂时不能应用的 update；不是另一套用户 API。

**误解四：`Object.is` 相等可以保证组件永远不重渲染。** 它只可能让该次 update eager bailout。父组件更新、Context 变化、其他 Hook 更新仍可触发渲染。

**误解五：函数式 setter 可以在 React 之外随意执行。** reducer 是纯计算契约；在 eager 路径与 render 路径可能被调用，副作用、随机数和不稳定读取都会造成问题。

## 小挑战

<details>
<summary>挑战 1：为什么 setter 引用在多次 render 后仍保持稳定？</summary>

**验收标准**：能指出 setter 闭包在 mount 时绑定 Fiber 与 queue，Hook clone 不需要重建这个函数。

**参考答案**：setter 在 mount 阶段创建，闭包捕获的是 Fiber 与 queue 引用。后续 render 会 clone Hook 对象并更新 state 字段，但不必重新创建 dispatch 函数。

</details>

<details>
<summary>挑战 2：高优先级 render 跳过了某个 update，React 为什么不能直接丢弃它？</summary>

**验收标准**：能说明 `baseQueue` 保留 skip/rebase 信息，下一次 render 从 `baseState` 重放，避免丢失该 update 的贡献。

**参考答案**：若丢弃，最终结果会少一次累加；若只把高优先级 action 应用于旧 state，又会丢掉被跳过那次的贡献。`baseQueue` 同时记录跳过与重基信息，让后续 render 能从 `baseState` 重新应用。

</details>

## 自测题（先自己想，再展开答案）

阅读源码时可用一个反例检查自己的模型：假设高优先级 render 处理了队列中的第二个 update，却因 Lane 不同跳过第一个。若只把第二个 reducer 应用到旧 state 上，结果会丢掉第一个 update 的贡献；若简单地丢弃第一个 update，最终结果又会少一次累加。React 的 baseQueue 同时保留 skip 与 rebase 信息，使下一次 render 能从 baseState 重放。这个反例比背字段定义更有解释力。

`renderWithHooks` 中的 dispatcher 选择也值得停下来核对。它依据 current Fiber 与 memoizedState 判断 mount/update；仅使用 Context、不产生 stateful Hook 的组件，memoizedState 仍可能为 null。因此“memoizedState 为 null 就一定是首次挂载”不是可靠的通用规则。源码注释特意提醒了这个边界，提示我们不能从单个字段反推组件全部生命周期。

练习：写一个包含两个 `useState` 与一个 `useRef` 的组件，分别连续 enqueue 不同 Lane 的更新。用 Profiler 标记每次 dispatch 的同步/transition 来源，再画出 Hook 顺序与 queue.pending 环。不要尝试凭 UI 猜测每个 update 的 Lane，而应从 `requestUpdateLane` 的路径推导。

<details>
<summary>为什么 setter 引用可以在多次 render 后保持稳定？</summary>

**题目**：为什么 setter 引用可以在多次 render 后保持稳定？

**答案**：setter 闭包绑定 Fiber 和 queue，mount 时创建；state 和 Hook clone 变化不要求重新创建这个函数。

</details>


<details>
<summary>为什么 updateReducer 不直接丢弃不属于本次 renderLanes 的 update？</summary>

**题目**：为什么 updateReducer 不直接丢弃不属于本次 renderLanes 的 update？

**答案**：并发 render 可以先处理高优先级工作；被跳过的低优先级更新仍需保留到下一次 render，并通过 baseQueue 重建状态。

</details>


<details>
<summary>为什么 `setN(n + 1)` 连续三次通常只加一？</summary>

**题目**：为什么 `setN(n + 1)` 连续三次通常只加一？

**答案**：三个 action 都捕获同一次 render 的 `n`，它们都是普通值 reducer action；队列重放不会自动读取最新 state。

</details>


<details>
<summary>空队列里的 eagerState 是否已经是 committed state？</summary>

**题目**：空队列里的 eagerState 是否已经是 committed state？

**答案**：不是。它保存在 update 上供 render 使用，是否 commit 仍取决于调度与渲染是否完成。

</details>


<details>
<summary>为什么共享 queue 的 clone 仍能保存不同渲染结果？</summary>

**题目**：为什么共享 queue 的 clone 仍能保存不同渲染结果？

**答案**：memoizedState/baseState/baseQueue 位于每个 Hook 对象，随 WIP clone 独立推进；queue 只共享更新容器，因此不会把尝试中的 state 写回 current。

</details>

## 小结

- 组件的状态是 Fiber 上的 Hook 链表；顺序决定读写位置，名字不参与寻址。
- `dispatchSetState` 创建 update 并入环，render 阶段从 `baseState` 顺序重放。
- 空队列时可提前执行 reducer；`Object.is` 相等则 eager bailout，不安排渲染。
- 并发 render 跳过的低优先级 update 由 `baseQueue` 保留，供下一次重放。

## 延伸源码

先读 [ReactHooks.js](https://github.com/facebook/react/blob/v19.2.0/packages/react/src/ReactHooks.js) 的 `resolveDispatcher`，再进入 [ReactFiberHooks.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberHooks.js) 的 `renderWithHooks`、`mountReducer`、`updateReducer`、`updateReducerImpl` 与 `dispatchSetStateInternal`。最后对照 [ReactFiberLane.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberLane.js) 的 `isSubsetOfLanes`，以及 [ReactFiberWorkLoop.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberWorkLoop.js) 的 `requestUpdateLane`。继续追踪时可把 `NoLane` update 的 rebase 规则单独画成一张时间线，这将为第九章 Lane 与第十章 Suspense 打基础。
