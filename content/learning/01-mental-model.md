---
title: "先建立心智模型：React 到底在做什么"
slug: "01-mental-model"
order: 1
level: 基础
summary: "为什么 React 用“描述结果”代替“指挥 DOM”"
demo: demos/demo-counter.html
demoTitle: "状态快照与批处理"
---

你会学到：

- 为什么 React 用“描述结果”代替“指挥 DOM”
- 组件、props、state，以及一次 render 的快照
- 为什么 `setCount` 之后，当前函数里读到的还是旧值
- 哪些数据应该计算出来，而不是再存一份

## 先看看你要做出来的东西

下面是一个计数器：显示当前计数和点击次数，可以 `−1`、`+1`、一次连加 3 次，以及重置。

| 操作 | 当前计数 | 已经点击 |
| --- | --- | --- |
| 初始 | 0 | 0 |
| 点击一次 `+1` | 1 | 1 |
| 再点击两次 `+1` | 3 | 3 |
| 点击一次“连续 +3” | 6 | 4 |
| 点击“重置” | 0 | 0 |

它的完整代码在第 3 步给出。现在先别急着理解每一行，我们从一个最小版本开始，一步步走到这里。

## 第 1 步：一个会显示数字的按钮

```tsx
import { useState } from 'react';

export default function Counter() {
  const [count, setCount] = useState(0);
  return (
    <>
      <output>{count}</output>
      <button type="button" onClick={() => setCount(count + 1)}>+1</button>
    </>
  );
}
```

把这段代码放进任意 React 19 项目，页面上会出现一个数字和一个按钮。这里发生了两件事：

- `useState(0)` 让组件记住一个会变化的数据 `count`，初始值是 `0`。
- 点击按钮时，`setCount` 安排一次更新；随后 React 用新的 `count` 重新执行组件函数，页面上的数字才会变。

**试一试**：把 `useState(0)` 改成 `useState(10)`，首屏显示的数字会变成 `10`。这就是“state 是输入，界面是输出”的最小例子。

## 第 2 步：为什么连加三次只加了一次？

现在想让一个按钮一次加 3。最直觉的写法是把上面的逻辑重复三遍：

```tsx
function handleTriple() {
  setCount(count + 1);
  setCount(count + 1);
  setCount(count + 1);
}
```

预测一下：点一次应该得到 `3`。实际结果却是 `1`。

原因不是 React 丢掉了两次更新，而是三行代码里的 `count` 都来自**同一次 render 的快照**。这次 render 看到的 `count` 是 `0`，所以三次都排入了“把值设为 `0 + 1`”的更新。

把“我要设成多少”改成“在当前值上做什么”，问题就消失了：

```tsx
function handleTriple() {
  setCount(current => current + 1);
  setCount(current => current + 1);
  setCount(current => current + 1);
}
```

`current` 不是当前函数里的 `count`，而是 React 处理更新队列时拿到的最新值。三次更新会依次基于 `0 → 1 → 2` 计算，最终得到 `3`。

> **注意**
> `setCount(count + 1)` 并非永远错误。一次事件只调用一次、且确实基于这次 render 看到的值计算时，它完全可用。函数式写法更稳妥，尤其是在同一个事件里连续更新或更新值依赖前一次结果时。

这一步引出了 React 最重要的思考方式：**一次 render 对应一份 props 和 state 快照**。事件处理函数不会因为“未来某次 render 会读到新值”，就改变自己闭包里的旧值。把 state 当成“当前这次函数执行看到的值”，很多看起来诡异的 bug 会立刻变得合理。

## 第 3 步：一次点击里的两份更新

现在给计数器再加一个数字：记录用户点了多少次。两个 state 在同一个事件里更新：

```tsx
function changeBy(amount: number) {
  setCount(current => current + amount);
  setClickCount(current => current + 1);
}
```

React 会把同一事件里的多次更新**批处理**，通常只进行一次 render 和一次 commit；它不会先显示“计数变了、点击次数没变”的中间画面。批处理不是忽略更新，而是合并处理。

下面是这一步的完整代码。你可以把它保存为 `Counter.tsx` 直接运行，也可以用它核对自己的修改：

```tsx
import { useState } from 'react';

export function Counter() {
  const [count, setCount] = useState(0);
  const [clickCount, setClickCount] = useState(0);

  function changeBy(amount: number) {
    setCount(current => current + amount);
    setClickCount(current => current + 1);
  }

  function addThreeTimes() {
    setCount(current => current + 1);
    setCount(current => current + 1);
    setCount(current => current + 1);
    setClickCount(current => current + 1);
  }

  function reset() {
    setCount(0);
    setClickCount(0);
  }

  return (
    <section aria-label="计数器">
      <p>当前计数：{count}</p>
      <p>已经点击：{clickCount} 次</p>
      <button type="button" onClick={() => changeBy(-1)}>−1</button>
      <button type="button" onClick={() => changeBy(1)}>+1</button>
      <button type="button" onClick={addThreeTimes}>连续 +3</button>
      <button type="button" onClick={reset}>重置</button>
    </section>
  );
}
```

> **深入一点**
> 如果把 `initialCount` 做成 prop，父组件后来传入新值并不会重置已经挂载的 state——它只参与第一次初始化。确实需要重置时，用明确的“重置”操作，或者用 `key` 改变组件身份：`<Counter key={sessionId} />`。

## 心智模型：状态是输入，界面是输出

走完上面三步，可以把组件理解成一个函数：

**界面描述 = `render(props, state)`**

这里的 `render` 不是你手动调用的工具，而是 React 渲染组件时执行的函数体。`props` 是父组件传来的配置，`state` 是组件自己记住的、会随时间变化的数据。这个等式是思考工具，不是完整的形式化定义；实际界面还受 Context、浏览器环境和组件逻辑影响。

“声明式”并不意味着不写逻辑。加一、算总价仍然是 JavaScript；变化的是你不再写“找到第三个节点，替换第六个文本”。你写下条件和结果，React 比较前后描述，决定该改哪里。

一条简单规则可以检查设计：**渲染期间只根据输入计算输出，不执行请求、修改外部变量或直接操作 DOM。** 事件处理函数可以产生更新，但不是 render 的一部分。这样，同一份状态始终对应同一份界面描述，也更容易预测和测试。

数据通常沿父到子的方向流动：父组件把值放进 props，子组件读取它。子组件不能直接修改收到的 props；需要改变归属在父组件的数据时，调用父组件传下来的回调。这就是“事件向上通知，数据向下传递”。但 state 不必都塞进最顶层：输入框的草稿、弹窗是否打开，通常离使用它的组件最近最合适。

## 从一次点击到页面变化

![一次更新的完整路径](../diagrams/render-pipeline.svg)

先只看四个大盒子，图中的 Lane 等细节会在源码篇展开：

1. 浏览器产生点击，React 调用对应的事件处理函数。
2. 处理函数调用状态更新函数，把更新排入队列；它不会立刻改变当前函数里的变量。
3. React 开始 render，根据更新后的状态重新计算组件输出，并比较前后的元素树，这就是协调。
4. React 执行 commit，把必要的属性、文本或节点变化写入 DOM。浏览器随后绘制，用户才看到新画面。

render 与 commit 是两个重要阶段。render 必须保持纯净，因为它可能被重新执行；开发环境的 Strict Mode 也可能额外调用组件函数，帮助你发现不纯行为。commit 是描述已经确定之后的操作阶段。组件函数执行了，不代表 DOM 一定发生变化：前后结果相同时，React 可以复用现有节点。

## 第 4 步：派生数据不要另存一份

假设想在计数器上显示“翻倍后的值”。一种看起来合理的写法是再存一份 state，用 Effect 同步：

```tsx
const [doubled, setDoubled] = useState(0);

useEffect(() => {
  setDoubled(count * 2);
}, [count]);
```

它能工作，但会多出一次渲染：界面先显示旧的 `doubled`，Effect 执行后才显示新值；两处数据也可能短暂不一致。直接算出来就好：

```tsx
const doubled = count * 2;
const isEven = count % 2 === 0;
```

总价、是否为空、筛选后的列表都是同一种情况：能从现有 state 或 props 同步计算的值，就不要再存一份。只有在计算确实昂贵时，才考虑后续章节的缓存工具。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| React 是替换 HTML 字符串的模板引擎 | 组件用逻辑组织状态与界面，React 还负责协调、提交和交互模型 |
| 调用 `setCount` 后，下一行一定读到新值 | 当前函数仍持有本次 render 的快照 |
| 每次 setter 都立即重绘 DOM | React 会安排更新并批处理，render 后可能没有 DOM 变化 |
| 组件函数被调用，DOM 就被全部重建 | React 比较描述，尽量复用节点，只提交必要变化 |
| 所有数据放到 App 最方便 | 状态应尽量靠近唯一或最小的使用范围 |

## 配套实验：先预测，再点击

打开[计数与快照实验](../examples/CounterDemo.tsx)，按下面的顺序操作。先写下预测，再看页面和日志。

1. 点击“重置”，再点击三次 `+1`。预测结果从 `0` 逐步变为 `3`，日志分别记录事件读到的旧值与更新后的值。
2. 当前值为 `3` 时点击“连续 +3”。预测一次点击安排三次函数式更新，最终显示 `6`；日志只有一条“连续提交 3 次 +1”，因为它来自同一个事件。
3. 当前值为 `6` 时点击 `−1`，再连续点击两次 `−1`。预测依次得到 `5`、`4`、`3`，并比较每条日志里的 before 与 after。
4. 点击“重置”，再快速交替点击 `+1` 和“连续 +3”。中间画面可能被合并，但最终值必须与所有排入队列的更新总和一致。
5. 在 `CounterDemo.tsx` 里把 `changeBy` 的 `amount` 固定改成 `2`，再点 `+1` 和 `−1`。预测两个按钮的效果，并解释为什么日志里的 `after` 也要跟着改。

## 小挑战

### 挑战 1：禁用无效的减少按钮

让 `−1` 按钮在计数为 `0` 时不可点击，计数大于 `0` 时恢复。验收标准：`0` 时按钮带 `disabled`，点击 `+1` 后立刻可用。

<details>
<summary>参考答案</summary>

```tsx
<button type="button" disabled={count === 0} onClick={() => changeBy(-1)}>
  −1
</button>
```

`disabled` 直接由当前 render 的 `count` 计算，不需要额外 state。

</details>

### 挑战 2：增加一个只负责展示的摘要组件

新增 `CountSummary`，接收 `count`，显示翻倍值和奇偶性。验收标准：点击任意按钮后，摘要与计数始终同步，且组件内部没有 `useState`。

<details>
<summary>参考答案</summary>

```tsx
function CountSummary({ count }: { count: number }) {
  return (
    <p>
      翻倍：{count * 2}，{count % 2 === 0 ? '偶数' : '奇数'}
    </p>
  );
}
```

摘要完全由 props 推导，所以它不需要拥有状态，也不会与计数器不同步。

</details>

### 挑战 3：切换用户时重置计数

把 `initialCount` 改成 prop，然后思考：父组件传入新的 `initialCount` 后，计数会重置吗？如果想在切换用户时重置，应该怎么做？

<details>
<summary>参考答案</summary>

不会。`initialCount` 只参与首次初始化，组件已经挂载后，`useState(initialCount)` 不会重新读取新 prop。要重置，可以显式调用重置操作，或者改变组件身份：

```tsx
<Counter key={user.id} initialCount={0} />
```

`key` 变化会让 React 卸载旧实例、创建新实例，新实例的 state 从新的 `initialCount` 开始。

</details>

## 自测题

先自己回答，再展开答案。

1. 为什么说 React 不只是模板引擎？
2. `setCount(count + 1)` 连续调用三次，为什么不能可靠得到三？
3. render 与 commit 的区别是什么？
4. 父组件重新 render 时，子组件的 state 一定丢失吗？

<details>
<summary>查看答案</summary>

1. 模板通常只解决文本到标记的替换；React 用组件和状态描述交互界面，还管理更新调度、协调、提交以及组件身份。
2. 三次都可能读到同一次 render 的旧 `count`。使用 `setCount(current => current + 1)` 才能依次基于队列中的新值计算。
3. render 根据输入计算新的界面描述，应当纯净；commit 把已确定的差异写入 DOM，是页面真正发生节点变化的阶段。
4. 不一定。只要组件在同一位置、身份和结构保持稳定，state 通常保留；卸载或改变 `key` 等身份因素才会导致重建。

</details>

## 小结

把 React 想成“根据状态计算界面，再提交必要差异”的系统，而不是一组 DOM 操作封装。状态放在合适的位置，事件负责提出更新，render 保持纯净，能从状态算出来的值就不要再存一份——做到这些，你就能解释大多数基础界面的行为。

下一篇 [JSX、TypeScript 与工程环境](02-jsx-typescript.html) 会拆开这些尖括号，说明它们如何变成 React 元素，以及类型如何帮助你少犯错误。也可以先返回[学习路线](README.html)，按顺序完成实验与练习。
