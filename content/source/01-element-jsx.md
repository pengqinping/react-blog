---
title: "从 JSX 到 Element：元素只是描述"
slug: "01-element-jsx"
order: 1
level: 基础
summary: "看懂 JSX 编译产物与 jsx/jsxs/jsxDEV 的调用关系。"
demo: demos/demo-source-lab.html
demoTitle: "JSX Element 观察器"
---

## 你会学到

- 看懂 JSX 编译产物与 `jsx`/`jsxs`/`jsxDEV` 的调用关系。
- 逐字段读出 `$$typeof`、`type`、`key`、`ref`、`props`，并解释 key 为什么不在 props 里。
- 区分 Element、组件函数、Fiber 与 DOM 宿主实例这四个层次。
- 解释 React 19 中 ref 作为 prop 流入与 `element.ref` 兼容字段的关系。

## 先看现象：元素已经存在，页面却还是空的

Console 里 `React.isValidElement(<div />)` 返回 true，但 `document.querySelector("div")` 仍是 null；给元素加上 `key={3}`，组件里读 `props.key` 却得到 undefined。这两件事都发生在组件执行之前——你手里拿的是描述，不是结果。

## 阅读前

浏览器不会直接执行 JSX。`const view = <Button count={1} />` 必须经过编译，变成对 `jsx`、`jsxs` 或开发环境 `jsxDEV` 的调用。调用发生时，组件通常还没有执行，更没有生成 DOM。本章要回答：这个调用返回了什么，`key` 为什么不在 props 里，以及 Element 与 Fiber 到底相差多少层。

阅读前只需理解对象、函数、Symbol 和 ES 模块。现代构建工具默认启用自动 JSX runtime；旧式 `React.createElement` 仍存在于 API 中，但已不是主要源码路径。本文仍以官方 `v19.2.0` 源码为准。

## 架构图：编译期描述，运行期协调

![JSX、Element 与 React 架构关系](../diagrams/react-architecture.svg)

```mermaid
flowchart LR
  A[JSX 源码] -->|编译器| B[jsx/jsxs/jsxDEV 调用]
  B --> C[ReactElement 对象]
  C -->|reconciler| D[对应 Fiber 与后续工作]
  C -.尚未执行.-> E[组件函数]
  C -.尚未创建.-> F[浏览器 DOM]
```

Element 是“想渲染什么”的数据；组件函数决定返回什么 Element；Fiber 是 React 为执行、中断、复用和提交而维护的工作节点；DOM 是最终宿主实例。四者不能互换。仅构造 Element 不会调用函数组件，也不会运行 Hook。

## 真实源码路径和函数表

按这条链读：`jsx-runtime` 转发 → `ReactJSXElement` 构造 → `ReactSymbols` 标识。组件函数和 DOM 都不在这条链上。

| 相对路径 | 函数或常量 | 职责 |
| --- | --- | --- |
| `packages/react/src/jsx/ReactJSX.js` | `jsx`、`jsxs`、`jsxDEV` | 按开发/生产构建选择创建函数 |
| `packages/react/src/jsx/ReactJSXElement.js` | `jsxProd` | 生产 JSX runtime 的核心对象构造 |
| `packages/react/src/jsx/ReactJSXElement.js` | `jsxProdSignatureRunningInDevWithDynamicChildren` | 开发态动态子节点包装 |
| `packages/react/src/jsx/ReactJSXElement.js` | `jsxProdSignatureRunningInDevWithStaticChildren` | 开发态静态子节点包装 |
| `packages/react/src/jsx/ReactJSXElement.js` | `jsxDEVImpl` | 开发校验、owner 与调试信息 |
| `packages/react/src/jsx/ReactJSXElement.js` | `ReactElement` | 创建 Element 对象并处理 ref |
| `packages/react/src/jsx/ReactJSXElement.js` | `createElement` | 经典 API 的 Element 构造 |
| `packages/react/src/jsx/ReactJSXElement.js` | `hasValidKey`、`hasValidRef` | 识别有效保留属性 |
| `packages/shared/ReactSymbols.js` | `REACT_ELEMENT_TYPE` | 提供 Element 类型标签 |

包根目录的 `packages/react/jsx-runtime.js` 与 `jsx-dev-runtime.js` 只是转发入口。真正对象形状在 `ReactJSXElement.js`。在 19.2.0 中，生产 `jsx` 和 `jsxs` 都指向 `jsxProd`；静态与动态子节点的区别主要用于开发态校验，不要把它们讲成两套生产 Diff 算法。

## 精选短代码：runtime 只选择实现

只看 `__DEV__` 三元的两端：19.2.0 里 `jsxs` 与 `jsx` 在生产都落到 `jsxProd`，不要把它讲成两套 Diff 算法。

源文件：`packages/react/src/jsx/ReactJSX.js`

```js
const jsx: any = __DEV__
  ? jsxProdSignatureRunningInDevWithDynamicChildren
  : jsxProd;
// we may want to special case jsxs internally to take advantage of static children.
// for now we can ship identical prod functions
const jsxs: any = __DEV__
  ? jsxProdSignatureRunningInDevWithStaticChildren
  : jsxProd;
```

编译产物中的函数名也可能被压缩，但语义仍是“读取 type/config/key，构造描述对象”。`jsxDEV` 只在开发构建存在，额外记录创建者与调试栈，并检查子节点 key 等问题。生产构建不应承担这些开发成本。

## Element 的字段与 key 的边界

生产构造的核心形状如下。源文件：`packages/react/src/jsx/ReactJSXElement.js`。

```js
element = {
  // This tag allows us to uniquely identify this as a React Element
  $$typeof: REACT_ELEMENT_TYPE,

  // Built-in properties that belong on the element
  type,
  key,
  ref,

  props,
};
```

- `type` 是字符串 host 类型、组件函数，或 Fragment、Portal 等特殊类型。
- `props` 保存传给组件或宿主节点的数据；它还不是 Fiber 的 `memoizedProps`。
- `key` 是 React 用于兄弟节点身份的保留字段，会自动转成字符串。它不是普通 prop，组件不能通过 `props.key` 读取；需要数据时应另外传 `id`。
- `ref` 在 React 19 中作为常规 prop 流入，`ReactElement` 同时保留兼容访问逻辑。开发版访问 `element.ref` 会提示弃用。
- `$$typeof` 标识对象类别。稳定构建通常可观察到 `Symbol.for('react.transitional.element')`；源码通过 feature flag 与旧 Symbol 建立选择关系，识别时优先使用 `React.isValidElement`。

开发版还包含 `_owner`、`_store`、`_debugInfo` 等字段，并冻结 props 与 Element；生产版没有同样的 owner 和调试结构。不要把开发调试字段当作业务数据契约。

## config、props 与 children 的分配

编译器不会把 JSX 属性原样搬进最终 props，而是把 type、属性配置和可能的 key 传给 runtime。runtime 要先识别保留字段，再决定能否复用配置对象。对 `<Input value={value} onChange={fn} />`，`value` 与 `onChange` 会留在 props 中，组件执行后才能读取它们；对 `<Input key={id} value={value} />`，id 则进入 Element.key，而不是 Input 的 props。

`jsxProd` 的 `maybeKey` 来自编译器单独传递的 key，`config.key` 来自属性配置。显式 key 最终统一字符串化，因此数字 `3` 与字符串 `'3'` 在 Element.key 上表现相同。若同时存在多个来源，源码会按既定顺序处理；业务代码不应依赖这种覆盖顺序，应只写一次明确 key。通过展开运算符传入 key 也属于需要谨慎的写法，开发校验可能给出警告。

没有有效 key 时，runtime 可以复用传入的 props 对象；需要剔除保留 key 时，则创建新的 props 对象。children 通常已经在 config 中，单个 child 与多个 child 会以不同字段形态进入 props。这里描述的是对象创建策略，不代表 props 内容会在后续 render 中被自动合并。函数组件每次执行拿到的是本次 Element 提供的 props。

## 不可变描述与组件身份

开发构建冻结 Element 和 props，是在提醒你：Element 是描述快照，不是可以继续修改的工作队列。直接改 `element.props.count` 既不能更新已经提交的视图，也不能生成新的调度请求。正确做法是创建新 Element，并通过 setState 或父组件更新进入 React。

`type` 决定后续创建哪类 Fiber，但“同一个类型”不等于“每次都是同一个 Fiber”。首次出现会创建；更新时还要经过 key、elementType 和父节点协调。即便复用 Fiber，pendingProps 与 memoizedProps 也会区分本轮输入和上轮输出。把 Element 当作 Fiber 来读，会错误地期待它拥有 state、lanes 或 alternate。

特殊类型也遵守同一描述模型。Fragment 的 children 可以继续协调；Portal 描述另一容器中的子树；lazy 类型在协调时解析。它们不是普通 DOM 字符串，但依然是 React 可识别的节点描述。判断一个值能否渲染，不能只检查它是不是普通对象。

## React 19 的 ref 处理

在 React 19 中，ref 作为常规 prop 传给 runtime 和组件链路。`ReactElement` 仍读取 `props.ref` 来维护兼容字段，但开发版把 `element.ref` 定义为不可枚举的警告 getter；生产版仍保留常规 ref 字段。源码注释明确说明访问 element.ref 已弃用，未来会进一步移除。

因此，新代码应把 ref 当作 prop 使用，并通过支持的 forwardRef 或 ref-as-prop 路径传递，而不是读取 Element 顶层的兼容字段。HostComponent、函数组件和其他 tag 对 ref 的最终处理发生在各自更新阶段；创建 Element 时不意味着 ref 已经被赋值，更不意味着回调已经执行。

## 编译产物为什么不等于浏览器对象

考虑 `const a = <div>hello</div>` 与 `const b = <div>hello</div>`。两个 Element 可以具有相同 type 和 props 内容，但通常是两个不同对象；React 也不会因为内容相同就自动把它们视为同一个节点。协调发生在父组件返回的 children 结构中，身份由位置、key 与类型共同决定。

同理，`jsx` 调用不会验证浏览器里是否存在对应标签，也不会创建 CSS 样式、事件监听器或布局信息。这些是 renderer 在后续阶段处理的事情。源码阅读时可以把 Element 理解为结构化输入，把浏览器 Network、DOM、Performance 面板当作输出证据，两者不要混用。

## 构建环境与兼容性

开发 runtime 会检查无效 children、动态列表 key、组件类型误用等，并附加 owner、调试栈和 task 信息。生产 runtime 更关注对象构造与属性分离。应用若依赖开发警告才发现问题，发布后才暴露错误的风险就会增加；应把开发校验当作第一道防线，而不是生产逻辑的一部分。

多个 React 副本还可能导致 Element Symbol 或内部协议不兼容。`ReactChildFiber` 对旧版 Element 有明确错误路径，提示可能来自旧 React 包、预打包库或错误编译器。排查时应检查依赖树是否出现重复 react，而不是尝试修改 Symbol 来“兼容”两个不同运行时。

## 调用链：显式 key 会离开 props

`jsxProd` 先读取第三个参数 `maybeKey`，再检查 `config.key`。如果 key 有效，就把显式 key 转成字符串；没有 key 时可以直接复用传入的 props 对象，有 key 时则创建新的 props 对象，避免把保留 key 留在 props 中。随后 `ReactElement` 生成最终对象。

经典 `createElement` 同样会复制 props、提取 key/ref、过滤 `__self/__source` 开发字段并加入 children。两条 API 路径不同，但目标数据结构一致。JSX 编译器通常把多个静态子节点编译为 `jsxs`，动态子节点编译为 `jsx`；这只是生产前的表达提示。

## 配套教学 demo：操作与预测

先预测：数字 key `3` 在 `element.key` 上是数字还是字符串？`props` 里还会不会出现 `key`？再去 Demo 面板逐项核对。

打开 `../examples/SourceLabDemo.tsx` 的 Element 与 JSX Runtime 面板。为同一元素分别设置无 key、字符串 key 和数字 key，预测 `element.key` 的结果，再检查 props 是否仍出现 `key`。预期：数字 key 会字符串化；props 中不应保留这个保留字段。切换带 ref 的描述，比较“props 里有 ref”与“兼容字段 element.ref”的区别。

demo 是数据结构观察模型，不会执行你的组件，也不模拟真实 reconciler。它能验证字段来源，但不能证明组件执行次数、DOM 是否更新或 key 的复用策略。

## 用 dev server breakpoint/console 验证

运行 `npm run dev`，在 DevTools Sources 中搜索 `jsxDEVImpl` 或 `ReactJSXElement`，在 `ReactElement` 返回前下断点。点击页面触发 Element 创建，查看 `type/config/maybeKey` 与最终对象的差异。若命中的是 Vite 预构建产物，可借助 source map 找到对应模块；不要在浏览器里直接寻找仓库中的 Flow 类型声明。

Console 可执行 `React.isValidElement(value)`，并查看 `Object.keys(value)`、`Object.isFrozen(value.props)`。开发环境还应看到冻结行为；用 `console.log(value.props.key)` 可能触发专门警告。不要为验证而修改冻结对象，也不要在生产代码中依赖 `_owner` 是否存在。

## 常见误解

- **JSX 在编译时执行组件。** 错。它只生成 runtime 调用。
- **Element 就是 DOM 节点或组件实例。** 错。它只是描述，后续才产生 Fiber 与宿主实例。
- **`jsxs` 在生产使用另一种优化。** 19.2.0 中它与 `jsx` 都是 `jsxProd`。
- **key 是 props，子组件可以直接读。** 错。key 是 Element/Fiber 身份字段。
- **key 必须全局唯一。** 错。协调身份主要在兄弟节点范围内讨论。

## 小挑战

<details>
<summary>挑战 1：说出 `<Item id={7} key={3} />` 构造出的 Element 的 `type`、`key`、`props`。</summary>

**验收标准**：能指出 `type` 是 Item 函数、`key` 是字符串 `"3"`、`props` 只有 `id`，并解释 key 是保留字段。

**参考答案**：`type` 为 Item；`key` 被统一字符串化为 `"3"`；`props` 含 `id: 7`，不含 `key`。组件需要这个值时另传一个普通 prop，例如 `id`。

</details>

<details>
<summary>挑战 2：两个内容完全相同的 `<div>hello</div>`，React 会不会把它们当作同一个节点？</summary>

**验收标准**：能从「Element 是描述快照」出发，说明身份由父级 children 结构中的位置、key 与类型共同决定。

**参考答案**：不会自动视为同一节点。它们是两个独立描述对象；复用发生在协调阶段，由位置、key 与 elementType 决定，与对象内容相等无关。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>`<Item id={7} key={3} />` 中 `type`、`key`、`props` 分别是什么？</summary>

**题目**：`<Item id={7} key={3} />` 中 `type`、`key`、`props` 分别是什么？

**答案**：type 为 Item，key 为字符串 `'3'`，props 包含 id，不包含保留 key。

</details>

<details>
<summary>为什么创建 Element 时看不到 Hook 执行？</summary>

**题目**：为什么创建 Element 时看不到 Hook 执行？

**答案**：组件函数要到 reconciler 的 render 阶段才被调用。

</details>

<details>
<summary>`jsx` 与 `jsxs` 在生产有何区别？</summary>

**题目**：`jsx` 与 `jsxs` 在生产有何区别？

**答案**：19.2.0 都指向 `jsxProd`。

</details>

<details>
<summary>应怎样稳健判断 React Element？</summary>

**题目**：应怎样稳健判断 React Element？

**答案**：使用 `React.isValidElement`，不要仅凭对象外观或实例关系。

</details>

## 小结

- JSX 编译成 runtime 调用；调用只构造描述对象，不执行组件、不创建 DOM。
- Element 的 `key`/`ref` 是保留字段；稳定判断用 `React.isValidElement`。
- 19.2.0 中 `jsx` 与 `jsxs` 在生产都指向 `jsxProd`，差异主要在开发校验。
- 开发版会冻结 Element 并附加 `_owner` 等调试字段；生产代码不应依赖它们。

## 源码延伸阅读

- [自动 JSX runtime](https://github.com/facebook/react/blob/v19.2.0/packages/react/src/jsx/ReactJSX.js)
- [Element 构造与 jsxProd](https://github.com/facebook/react/blob/v19.2.0/packages/react/src/jsx/ReactJSXElement.js)
- [React Symbol 定义](https://github.com/facebook/react/blob/v19.2.0/packages/shared/ReactSymbols.js)
- [react jsx-runtime 入口](https://github.com/facebook/react/blob/v19.2.0/packages/react/jsx-runtime.js)
