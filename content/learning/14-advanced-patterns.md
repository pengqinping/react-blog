---
title: "高级组合模式：边界、身份与外部系统"
slug: "14-advanced-patterns"
order: 14
level: 进阶
summary: "Error Boundary 与 Suspense 各兜什么底，边界该放多大"
---

你会学到：

- Error Boundary 与 Suspense 各兜什么底，边界该放多大
- Portal 改变 DOM 挂载位置，却为什么不改变事件冒泡
- Fragment 的 `key`、ref as prop 与 `forwardRef` 的取舍
- `useSyncExternalStore`、`useId`、`useInsertionEffect` 各自的职责

## 先看看你要做出来的东西

一个集成页面：顶部显示网络状态；中部有延迟加载面板和错误边界；一个弹窗把 DOM 挂到 `body`，但点击仍按 React 树冒泡；底部列表可以反转顺序，带稳定身份的行会跟着移动。

| 操作 | 可观察结果 |
| --- | --- |
| 切换网络状态 | 状态文字更新，无需额外的 Effect 订阅 |
| 打开弹窗 | DOM 在 `body` 下，按下 Escape 关闭 |
| 反转列表 | 带 `data-id` 的身份行随 `key` 移动，状态不串位 |
| 触发 `Broken` | 只替换那一块为重试按钮，整个 App 不卸载 |

本篇以 React 19.2.0 为基线。选择标准不是 API 是否高级，而是它是否解决了明确问题：能在当前组件解决的事不要提前包装；能用组合表达的关系不要复制 props；不能独立运行的组件不要为了“灵活”拆出不可验证的抽象。

## 第 1 步：Error Boundary 与 Suspense 不是同一种兜底

Error Boundary 捕获子树在 render、生命周期和 commit 期间抛出的错误，并渲染 fallback。重置通常修改 key 或重置边界自身状态，使子树重新挂载。它**不捕获**普通事件处理器里的异步异常，也不承诺捕获所有异步任务；这些位置需要显式 `try/catch`。

```tsx
import { Component, type ErrorInfo, type ReactNode } from 'react';

class Boundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('边界已捕获', error, info.componentStack);
  }
  render() {
    return this.state.failed
      ? <button onClick={() => this.setState({ failed: false })}>重试</button>
      : this.props.children;
  }
}

function Broken(): never {
  throw new Error('用于观察 Error Boundary');
}
```

`lazy(() => import(...))` 延迟加载代码，`Suspense` 处理组件尚未就绪或读取资源时的等待。lazy 的 Promise 拒绝会传播到 Error Boundary，两者通常配合使用：

```tsx
const DeferredPanel = lazy(() =>
  Promise.resolve({ default: () => <p>延迟面板已加载</p> })
);

<Boundary>
  <Suspense fallback={<p>加载中…</p>}>
    <DeferredPanel />
  </Suspense>
</Boundary>
```

边界应放在功能单元附近：包得太小会出现多个空白，包得太大则一次失败遮住整个应用。流式 SSR 中 Suspense 还承担 HTML 分块输出职责。可预期错误应尽量转成可显示状态，未知错误再交给边界并上报。

## 第 2 步：Portal 改变挂载位置，不改变组件树

`createPortal(children, container)` 把 DOM 放到 `body` 或指定容器中，适合模态框、提示层和浮层。React 事件仍按组件树冒泡，所以“DOM 上是 body 的子节点”不等于“React 上是根组件的事件”。

```tsx
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return createPortal(
    <div role="dialog" aria-modal="true">
      {children}
      <button onClick={onClose}>关闭</button>
    </div>,
    document.body,
  );
}
```

样式继承、焦点陷阱、滚动锁定和关闭行为都要单独设计；Portal 本身不负责这些。服务端渲染时目标容器必须存在，不能假设 `document` 已可用。

## 第 3 步：Fragment 保持结构，key 保持身份

Fragment 可以把多个节点作为一个返回值，不额外产生 DOM 包装。需要 `key` 时使用显式 `<Fragment key={id}>`：

```tsx
import { Fragment } from 'react';

type Item = { id: string; title: string };

function List({ items, children }: {
  items: Item[];
  children: (item: Item) => ReactNode;
}) {
  return <ul>{items.map(item => (
    <Fragment key={item.id}>
      <li>{children(item)}</li>
      <li data-id={item.id}>身份：{item.id}</li>
    </Fragment>
  ))}</ul>;
}
```

Fragment 不是 Portal，也不创建布局容器；某些 `table`、`select` 结构对子节点有约束，不要用 Fragment 绕过 DOM 规则。

列表 `key` 是 React 在同级子节点之间匹配身份的提示。稳定业务 id 能保留输入、焦点和组件状态；数组下标在插入、删除、排序后会把身份转移给另一项，造成状态串位。随机数每次渲染都变化，等于每次都删除重建。key 只需在同组兄弟中唯一，不能被组件自身读取；列表顺序变化不必然要求 key 变化。

## 第 4 步：ref as prop 与 forwardRef

React 19 的函数组件可以直接声明并接收 `ref` prop，再把它传给 DOM 或子组件；新代码通常无需 `forwardRef`。遗留组件、旧类型声明或仍显式使用包装的组件可以继续使用 `forwardRef`；两者不叠加，否则外层 ref 可能无法到达目标。

```tsx
import { useRef, type Ref } from 'react';

function Focusable({ inputRef }: { inputRef?: Ref<HTMLInputElement> }) {
  return <input ref={inputRef} aria-label="示例输入" />;
}

const LegacyInput = forwardRef<HTMLInputElement>((_, ref) => (
  <input ref={ref} aria-label="遗留输入" />
));
```

ref 表示“这个节点是谁”，回调 ref 可以在节点变化时接收引用或 null。不要在 render 中读取 `current` 来判断内容；需要测量或聚焦时使用布局 Effect、事件回调或提交后回调。类组件的 ref 指向实例，不是 DOM。

## 第 5 步：三种专用 Hook

`useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot?)` 让组件订阅 React 之外的可变数据源，例如浏览器在线状态、第三方 store。`subscribe` 注册并返回清理函数；`getSnapshot` 必须返回稳定快照，不能每次返回新对象，否则可能反复渲染。服务端快照应与客户端首次 hydrate 的初始结果一致。

```tsx
import { useSyncExternalStore } from 'react';

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

const onlineSnapshot = () => navigator.onLine;
const serverOnlineSnapshot = () => true;

function Status() {
  const online = useSyncExternalStore(
    subscribeOnline, onlineSnapshot, serverOnlineSnapshot,
  );
  return <p>{online ? '在线' : '离线'}</p>;
}
```

`useId` 为同一组件树中的可访问性关联生成稳定 id，例如 label、描述文本和错误提示。它不是业务主键，也不用于列表 key；19.2 默认前缀改为 `_r_`，但仍应把返回值视为不透明字符串，不要解析或手写重复 id。

```tsx
const descriptionId = useId();
<p id={descriptionId}>可访问性说明</p>
<button aria-describedby={descriptionId}>查看说明</button>
```

`useInsertionEffect` 只在 DOM 更新期间插入样式等资源，DOM 尚未对用户可见；它不能读取 ref、不能安排普通状态更新，清理也只是移除已插入内容。它主要服务 CSS-in-JS 库解决样式注入顺序，不应成为业务同步或请求的首选。

```tsx
function InjectedStyle({ css }: { css: string }) {
  useInsertionEffect(() => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    return () => style.remove();
  }, [css]);
  return null;
}
```

## 第 6 步：渲染属性、HOC 与类生命周期的取舍

渲染属性把 UI 决策交给调用方：`<List items={items}>{item => ...}</List>`。它适合少量定制，但嵌套回调会提升阅读成本，过深时可用组合或显式子组件替代。

HOC 是 `Component => WrappedComponent`，能横切注入 props 或能力，但会产生额外组件层、隐藏静态方法和 ref 语义。优先 children、普通组件与明确 props；HOC 多用于遗留适配。Hook 适合复用有状态逻辑，不应仅为了少传几个 props 就把展示结构拆散。

```tsx
function withLabel<P extends object>(View: (props: P) => ReactNode) {
  return function Wrapped(props: P) {
    return <section aria-label="HOC 区域"><View {...props} /></section>;
  };
}

const NamedItem = withLabel(({ name }: { name: string }) => <p>{name}</p>);
```

阅读旧代码时，`componentDidMount` 对应连接型 Effect，`componentDidUpdate` 对应按依赖执行的更新 Effect，`componentWillUnmount` 对应 Effect 清理。`getDerivedStateFromProps` 常见于“props 变化时校正状态”，迁移时先判断能否直接派生或调整 key；`getSnapshotBeforeUpdate` 处理提交前快照，必须先保留时序语义。不要机械一对一搬运：严格模式、并发渲染和批处理都会改变旧假设。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| Error Boundary 能捕获所有 Promise rejection | 普通异步回调仍要自己处理 |
| 用 `lazy` 替代业务请求层 | 代码分割和数据缓存是两个问题 |
| Portal 弹窗不管理焦点 | 键盘能穿透到背景；需补全焦点与可访问性行为 |
| 为了 forwardRef 包一层，或叠加两种 ref 写法 | React 19 新组件优先 ref as prop |
| `getSnapshot` 返回新对象 | React 无法判断快照是否变化，可能反复渲染 |
| 在业务组件中用 `useInsertionEffect` 做统计或请求 | 它只服务样式注入顺序 |

## 配套实验

把上面的 `Boundary`、`Status`、`Modal`、`List` 等组件放进同一文件并挂载。然后：

1. 把列表第二项的 `key` 改成下标，在输入框中输入内容后反转列表，观察状态是否串位。
2. 将 `Broken` 改为事件处理器内抛错，确认 Error Boundary 不接管，再移入显式 `try/catch`。
3. 给 Modal 增加 Tab 循环，并记录焦点从打开到关闭的路径；Portal 本身不负责这件事。
4. 把 `getSnapshot` 改成 `() => ({ online: navigator.onLine })`，观察开发警告或重复渲染，再恢复布尔值。

## 小挑战

### 挑战 1：给弹窗补键盘契约

打开弹窗后焦点进入对话框，Tab 在内部循环，Escape 关闭并归还焦点到触发按钮。

<details>
<summary>参考思路</summary>

用 `useEffect` 在打开时记录并聚焦首个可聚焦元素，监听 `keydown` 处理 Tab 与 Escape；清理时移除监听。Portal 只改变 DOM 位置，这些行为要自己实现。

</details>

### 挑战 2：把 useSyncExternalStore 换成 Effect 订阅

用 `useState + useEffect` 重写 `Status`，比较重复渲染与首屏一致性。

<details>
<summary>参考思路</summary>

Effect 订阅需要自己处理初始快照、服务端快照与清理；`useSyncExternalStore` 把这些语义集中起来，尤其避免 hydrate 时内容跳变。

</details>

### 挑战 3：迁移一个旧类组件

把一个使用 `componentDidMount`/`componentWillUnmount` 的订阅组件改为函数组件，说明每部分的对应关系。

<details>
<summary>参考思路</summary>

连接逻辑进入 `useEffect` 的 setup，断开进入返回的清理；若 props 变化需要重连，把对应字段放进依赖。`getDerivedStateFromProps` 优先改为渲染时派生或调整 key。

</details>

## 自测题

1. Portal 会改变 React 事件冒泡路径吗？
2. 为什么列表 key 不能用随机数？
3. ref as prop 与 `forwardRef` 如何选择？
4. `useInsertionEffect` 与 `useEffect` 的核心差别是什么？
5. 类生命周期迁移的第一步是什么？

<details>
<summary>查看答案</summary>

1. 不会。它改变 DOM 挂载位置，事件仍沿 React 组件树传播。
2. 随机数每次渲染都变化，React 会把旧节点视为删除、新节点视为创建，状态和 DOM 无法保留。
3. React 19 新函数组件优先直接接收 ref；只有兼容遗留封装、类型或旧代码时保留 `forwardRef`。
4. 它在 DOM 变更期间、布局测量前注入样式，且不能安排状态更新；`useEffect` 通常在提交后执行一般副作用。
5. 先说明旧生命周期承担的连接、校正、提交前快照或清理语义，再选择对应的函数组件结构，而不是逐行改名。

</details>

## 小结

高级模式的选择标准是“是否解决了明确问题”：Error Boundary 兜渲染错误，Suspense 兜等待；Portal 只换 DOM 位置，不换事件路径；稳定的 `key` 维护身份，ref 与 `useId` 处理命令和语义关联。外部数据源交给 `useSyncExternalStore`，样式注入才是 `useInsertionEffect` 的主场。

## 相关篇

- [组件设计：组合优于配置](03-components-composition.html)
- [Hooks 深入](05-hooks-deeply.html)
- [性能优化](09-performance.html)
- [并发 React](10-concurrent-react.html)
- [测试与质量](11-testing-quality.html)
- [安全与维护](16-security-maintenance.html)
- [源码：协调](../source/05-reconciliation.html)
- [源码：Suspense 与 Transition](../source/10-suspense-transition.html)
