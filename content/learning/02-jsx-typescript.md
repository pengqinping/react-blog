---
title: "JSX、TypeScript 与工程环境"
slug: "02-jsx-typescript"
order: 2
level: 基础
summary: "JSX 编译后到底是什么，浏览器为什么看不到 type 和 <App />"
demo: demos/demo-profile-form.html
demoTitle: "受控表单与校验"
---

你会学到：

- JSX 编译后到底是什么，浏览器为什么看不到 `type` 和 `<App />`
- 用 Vite 建立固定的 React 19.2.0 最小工程
- 用类型描述 props、事件和状态边界，而不是到处写 `any`
- 事件处理函数如何把用户输入写回 state

## 先看看你要做出来的东西

一个资料设置页：上方标题，中间一个受控姓名输入框，下方实时显示输入长度。

```tsx
import { useState } from 'react';

export default function App() {
  const [name, setName] = useState('');

  return (
    <main>
      <h1>资料设置</h1>
      <label htmlFor="name">姓名</label>
      <input
        id="name"
        value={name}
        onChange={event => setName(event.currentTarget.value)}
      />
      <p>你输入了 {name.length} 个字符</p>
    </main>
  );
}
```

输入 `小明`，下方立刻显示“你输入了 2 个字符”。这段代码里藏着三个要拆开的问题：浏览器怎么读懂尖括号？TypeScript 的类型去哪了？输入事件为什么能改变下方文字？

## 第 1 步：建立最小工程

下面命令创建一个 TypeScript + Vite 项目，并固定本系列使用的 React 版本。请逐个执行，不要覆盖已有项目目录。

```bash
npm create vite@7.2.2 profile-lab -- --template react-ts
cd profile-lab
npm install
npm install react@19.2.0 react-dom@19.2.0
npm install -D @types/react@19.2.2 @types/react-dom@19.2.2
npm run dev
```

`react` 提供组件、Hook 和元素运行时，`react-dom` 负责浏览器渲染。`@types` 只供 TypeScript 检查使用，不会打进浏览器包。打开终端显示的本地地址，修改 `src/App.tsx` 保存，页面就会更新；这套热更新体验来自 Vite，不是 JSX 本身拥有的能力。

正式构建时运行 `npm run build`。构建会先做类型检查，再生成静态资源。类型检查通过不等于业务逻辑正确，运行时仍可能收到不符合假设的数据。

## 第 2 步：`<h1>` 为什么能出现在 JavaScript 里？

从一个最小的 TSX 模块开始：

```tsx
type GreetingProps = {
  name: string;
};

export function Greeting({ name }: GreetingProps) {
  return <h1>你好，{name}</h1>;
}
```

浏览器并不认识这段源码。Vite 的 React 插件使用自动 JSX runtime，概念上会把它转换成：

```tsx
import { jsx as _jsx } from 'react/jsx-runtime';

export function Greeting({ name }: { name: string }) {
  return _jsx('h1', { children: ['你好，', name] });
}
```

`'h1'` 是原生标签的类型，`name` 进入 children，最终得到一个普通的 React 元素对象。这个对象包含“类型、props、key”等描述信息，不是 DOM 节点。真实编译器还会处理开发信息、source map 等细节，这里只展示核心思想。

把三层分开看：你写下的 TSX 是**源码**；编译产物是** JavaScript**，包含元素创建调用与业务逻辑，但不再有类型注解；浏览器**运行时**执行这些 JavaScript，创建 DOM 并等待用户事件。TypeScript 在生成代码之前检查源码，但不进入最终页面替你做运行时验证。

> **注意**
> 自动 runtime 下新组件通常不用 `import React from 'react'`，但使用 `useState` 等 Hook 时仍需从 `react` 导入。`jsx: "react-jsx"` 是现代 Vite 模板的常见配置；老的 `jsx: "react"` 期待 `React.createElement`。不要在同一项目里混用两套假设。

多个静态子节点时，自动 runtime 可能使用 `jsxs`；单个或不定的子节点可能使用 `jsx`。你不需要手写这些函数。

## 第 3 步：把 HTML 粘进 JSX 会发生什么？

JSX 看起来像 HTML，但规则更严格。试着把一段普通 HTML 直接粘进组件：

```tsx
export default function TodoList() {
  return (
    <h1>待办</h1>
    <img src="/avatar.png" class="photo">
  );
}
```

这会报两个错：相邻顶层元素必须包在一个根节点里；`class` 在 JSX 中要写成 `className`。修正后：

```tsx
export default function TodoList() {
  return (
    <>
      <h1>待办</h1>
      <img className="photo" src="/avatar.png" alt="头像" />
    </>
  );
}
```

`<>...</>` 是 Fragment 的简写，它不会添加额外的 DOM 节点。不要为了“包一层”随手加 `div`，那可能破坏 CSS 布局。

花括号里可以放 JavaScript 表达式：变量、函数调用、条件表达式、数组。不能直接写 `if` 语句或普通 `for` 循环；可以先在花括号外计算，也可以在表达式里用 `map`：

```tsx
export function FeatureList() {
  const isLoggedIn = true;
  const features = ['受控输入', '组合'];

  return (
    <>
      {isLoggedIn && <p>欢迎回来</p>}
      <ul>
        {features.map(feature => <li key={feature}>{feature}</li>)}
      </ul>
    </>
  );
}
```

JSX 属性并不完全照抄 HTML：`class` → `className`，`for` → `htmlFor`，`style` 用对象，事件用 `onClick`、`onChange` 这样的 camelCase 名称。`aria-label` 等可访问性属性可以直接使用。

## 第 4 步：用类型描述组件边界

组件最容易出问题的地方是边界：按钮可能传错数字，数组可能意外为空，事件回调参数可能不一致。先写外部输入的类型，再实现内部逻辑。

```tsx
import type { ChangeEvent, ReactNode } from 'react';

type NameFieldProps = {
  name: string;
  onNameChange: (nextName: string) => void;
  hint?: ReactNode;
};

export function NameField({ name, onNameChange, hint }: NameFieldProps) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onNameChange(event.currentTarget.value);
  }

  return (
    <div>
      <label htmlFor="name">姓名</label>
      <input
        id="name"
        value={name}
        onChange={handleChange}
        autoComplete="name"
      />
      {hint && <small>{hint}</small>}
    </div>
  );
}
```

`ChangeEvent<HTMLInputElement>` 告诉 TypeScript：事件来自输入框，`currentTarget.value` 是字符串。`onNameChange` 只描述子组件能向上通知什么，不让子组件直接拥有姓名状态。`ReactNode` 能表达文本、元素、数组等可渲染内容，比 `any` 更准确。

> **深入一点**
> `useState('')` 会把 state 推断为字符串；若初值无法表达完整结构，就显式标注，例如 `useState<ProfileDraft | null>(null)`。遇到 `unknown` 的外部数据，先验证再使用，不要为了消除报错写 `as any`。`interface` 与 `type` 都能描述 props，真正重要的是名称是否表达业务含义、可选字段是否准确。

## 第 5 步：事件把输入写回 state

原生 DOM 常用 `button.onclick = function () {}`；React 用 `onClick={handleClick}` 传函数。写成字符串 `"handleClick()"` 不会建立正确的函数引用。把第 4 步的 `NameField` 接到父组件上：

```tsx
import { useState } from 'react';
import { NameField } from './NameField';

export default function App() {
  const [name, setName] = useState('');

  return (
    <main>
      <h1>资料设置</h1>
      <NameField name={name} onNameChange={setName} />
      <p>你输入了 {name.length} 个字符</p>
    </main>
  );
}
```

输入时，浏览器先改变输入框的临时值，React 的 `onChange` 处理函数读取新值并安排 state 更新。下一次 render 中，`value={name}` 与界面重新保持一致。React 在根容器上委托处理许多事件，并提供跨浏览器一致的合成事件接口。

需要阻止链接跳转或表单刷新时，在处理函数中调用 `event.preventDefault()`，不要 `return false`。事件对象不是普通业务数据，不建议长期存入 state；提取需要的字段即可。

> **注意**
> 只写 `value={name}` 而不写 `onChange`，输入框会变成只读：值被 state 固定，却没有处理函数把新值写回去。这是最常见的“输入框不能打字”错误。

## 常见误区

| 误区 | 实际规则 |
| --- | --- |
| 浏览器直接执行 TSX | 构建工具先转换 JSX、移除类型，再输出 JavaScript |
| TypeScript 会验证接口返回值 | 类型检查只覆盖编译期可见的信息，运行时仍需校验不可信数据 |
| 所有组件都必须导入 React | 自动 runtime 下不需要；使用 Hook 时导入对应 Hook |
| `onChange` 与原生 change 完全相同 | 对文本输入，React 通常在每次输入值时触发 |
| style 可以直接写 CSS 字符串 | React style 是属性对象，多个单词属性使用 camelCase |
| 用 `any` 让代码通过就算完成类型设计 | 应明确 props、状态和事件边界，保留真正的检查能力 |

## 配套实验：观察类型边界背后的行为

1. 打开[资料表单 Demo](../examples/ProfileFormDemo.tsx)，点击“姓名”输入框，输入 `Ab`，再删除 `b`。观察输入框始终能编辑、光标不会莫名跳到开头，说明值由 state 持续驱动。
2. 把姓名改成一个汉字，邮箱填 `ming@example.com`，点击“验证并提交”。预测仍提示“姓名至少需要 2 个字符”：TypeScript 能保证它是字符串，却不能保证业务长度。
3. 把邮箱改成 `123` 再提交。即使 `type="email"`，Demo 使用 `noValidate`，所以由 React 校验逻辑给出格式错误，而不是依赖浏览器默认弹窗。
4. 填入有效姓名与邮箱并提交，再修改姓名但不提交。预测输入框变化，旧提交快照不变；这能区分当前草稿与已经提交的数据。

## 小挑战

### 挑战 1：给输入框加长度限制

给 `NameField` 增加可选 `maxLength`，把它传给原生 input。验收标准：不传时行为不变；传 `12` 时最多输入 12 个字符，类型检查不报错。

<details>
<summary>参考答案</summary>

```tsx
type NameFieldProps = {
  name: string;
  onNameChange: (nextName: string) => void;
  maxLength?: number;
};

<input id="name" value={name} maxLength={maxLength} onChange={handleChange} />
```

可选属性用 `?`，原生 input 也接受 `number` 类型的 `maxLength`。

</details>

### 挑战 2：用联合类型限定角色

新增只读的 `ProfileBadge`，用 props 接收 `name` 和 `role`，其中 `role` 只允许 `'student' | 'teacher'`。验收标准：传入 `'admin'` 时编辑器报错。

<details>
<summary>参考答案</summary>

```tsx
type ProfileBadgeProps = {
  name: string;
  role: 'student' | 'teacher';
};

export function ProfileBadge({ name, role }: ProfileBadgeProps) {
  return <span>{name} · {role === 'student' ? '学生' : '老师'}</span>;
}
```

联合类型把允许值限制在编译期，比运行时判断更早发现问题。

</details>

### 挑战 3：修好一个不能打字的输入框

下面是错的：`value` 有，输入框却无法编辑。指出原因并修复。

```tsx
<input id="name" value={name} />
```

<details>
<summary>参考答案</summary>

```tsx
<input
  id="name"
  value={name}
  onChange={event => setName(event.currentTarget.value)}
/>
```

受控输入需要闭环：`value` 让画面来自 state，`onChange` 把用户输入写回 state。缺任何一边，界面与数据都会断开。

</details>

## 自测题

1. JSX 最终交给浏览器的是什么？
2. 为什么 `<input value={name} />` 没有 `onChange` 时难以编辑？
3. `ReactNode` 与 `any` 有什么区别？
4. 自动 JSX runtime 有什么好处？

<details>
<summary>查看答案</summary>

1. 经过编译的 JavaScript。JSX 被转换为 React 元素创建调用，浏览器执行得到的代码并渲染 DOM。
2. 它是受控输入，value 固定来自 state；没有处理函数安排新状态，React 会把值恢复为原来的快照。
3. `ReactNode` 精确描述可渲染内容，保留检查；`any` 关闭检查，会让很多错误推迟到运行时。
4. 组件不必为了创建元素而导入 React，编译器根据配置调用 `jsx` 或 `jsxs`，代码更简洁。

</details>

## 小结

把三层分开：JSX 是描述界面的语法，TypeScript 是开发期检查工具，Vite 是转换、开发和构建工具。浏览器最终只执行构建后的 JavaScript。事件处理函数连接用户动作与状态更新，props 类型则把组件约定写清楚。

上一篇可复习[组件与状态的心智模型](01-mental-model.html)。下一篇进入[组件设计：组合优于配置与继承](03-components-composition.html)，学习如何拆出边界清晰、容易组合的组件。
