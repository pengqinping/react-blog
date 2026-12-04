---
title: "React 源码地图：先定位，再下钻"
slug: "00-source-map"
order: 0
level: 基础
summary: "用四层边界解释：为什么 createElement 的入口在 react，Fiber 的实现却在 react-reconciler。"
demo: demos/demo-source-lab.html
demoTitle: "JSX Element 观察器"
---

## 你会学到

- 用四层边界解释：为什么 `createElement` 的入口在 `react`，Fiber 的实现却在 `react-reconciler`。
- 从 `root.render` 跟到 `updateContainer`，识别「薄入口」与「厚实现」的分工。
- 用 `exports`、`forks.js` 和 `__DEV__` 判断你读的分支是否真的在运行。
- 掌握「现象 → 稳定函数名 → 调用者 → host config」的源码下钻路径。

## 先看现象：你在 DevTools 里追不到源码里的那个函数

在 DevTools 里给 `createFiber` 打断点，调用栈里没有 `react-dom` 的实现；打开默认的 `ReactFiberConfig.js`，又只看到一句抛错。这不是找错了文件——你正站在通用内核与平台宿主的边界上。本章先解决「该去哪个包找」，而不是急着读算法。

## 阅读前

第一次打开 React 仓库，很容易在 `react-dom`、`react-reconciler`、`shared` 和构建脚本之间迷路：同样是 `createElement`，为什么入口在 `react`；同样是 `createFiber`，实现却不在 `react-dom`？本章先建立地图，不急着逐行读算法。

阅读前需要知道 ES 模块的 `import/export`、npm 包的 `exports` 字段，以及“核心库”和“渲染器”的边界。你应当能把一次浏览器渲染分成三层：React 描述更新并管理 Fiber；reconciler 计算工作树；renderer 把结果变成具体平台的实例。这里的“平台”可以是 DOM，也可以是测试渲染器或其他宿主。

本文固定官方标签 `v19.2.0`，对应提交 `ae74234e`。后面所有路径都相对于仓库根目录；不要用主分支的新实现解释这个版本的行为。

## 架构图：四层协作，而不是一个巨型函数

![React 19.2.0 包级源码地图](../diagrams/source-map.svg)

| 层 | 主要包 | 应承担的职责 |
| --- | --- | --- |
| 公共 API 与元素描述 | `react` | JSX runtime、Element、Hooks API、Context 等 |
| 通用协调内核 | `react-reconciler` | Fiber、Lane、render/commit 工作循环 |
| 平台宿主能力 | `react-dom-bindings`、`react-dom` | DOM 属性、事件、节点创建与提交 |
| 时间协作 | `scheduler` | 回调排队、优先级、让出执行权 |

普通应用直接依赖 `react` 与 `react-dom`。`react-reconciler` 的包版本是 `0.33.0`，主要供自定义渲染器使用，并不意味着每个网页应用都要单独安装它。`react-dom` 与 reconciler 都依赖 `scheduler`，但调度器并不理解 Fiber；它只接收带优先级的回调。

## 真实源码路径和函数表

把这张表当路标：先确认入口属于哪一层，再跨层追调用。不要从 `react` 包一路通读到 `react-dom`。

| 相对路径 | 函数或入口 | 职责 |
| --- | --- | --- |
| `packages/react/index.development.js` | 模块导出 | 开发构建公开 API，并暴露部分开发工具接口 |
| `packages/react/index.js` | 模块导出 | 生产构建公共入口 |
| `packages/react/src/ReactClient.js` | `createElement`、`useState` 等导出来源 | 组织用户可见 API |
| `packages/react-dom/src/client/ReactDOMClient.js` | `createRoot`、`hydrateRoot` | DOM 客户端入口 |
| `packages/react-dom/src/client/ReactDOMRoot.js` | `ReactDOMRoot.prototype.render` | 把根节点元素交给通用更新入口 |
| `packages/react-reconciler/src/ReactFiberReconciler.js` | `createContainer`、`updateContainer` | 创建逻辑根并排入根更新 |
| `packages/react-reconciler/src/ReactFiberConfig.js` | 占位模块 | 要求构建期替换为具体 renderer 的 host config |
| `packages/react-dom-bindings/src/client/ReactFiberConfigDOM.js` | host config 汇总 | 向 reconciler 注入 DOM 节点、属性等能力 |
| `scripts/rollup/forks.js` | renderer fork 规则 | 为不同 renderer 替换 `ReactFiberConfig` |
| `scripts/rollup/bundles.js` | bundle 入口定义 | 描述 JSX runtime、DOM client 等构建产物 |
| `packages/scheduler/src/forks/Scheduler.js` | `workLoop` | 在截止时间内执行调度任务并让出 |

`react-reconciler` 本身不能凭空操作网页。它的默认 `ReactFiberConfig.js` 会明确抛出“必须由具体 renderer shim”的错误。构建系统依据目标 renderer 选择 DOM host config，从而把同一套通用协调代码打包成不同平台实现。这个细节解释了为什么读 reconciler 时会不断看到宿主能力接口。

## 精选短代码：DOM Root 只负责桥接

读这段只回答一个问题：DOM 包在这一刻交出了什么？答案是元素、内部根和回调——没有 Fiber 算法。

源文件：`packages/react-dom/src/client/ReactDOMRoot.js`

```js
ReactDOMRoot.prototype.render = function (children) {
  const root = this._internalRoot;
  if (root !== null) {
    updateContainer(children, root, null, null);
  }
};
```

这段代码不是“递归生成页面”，而是把应用元素、内部根和回调信息交给 `updateContainer`。`react-dom` 是外壳与平台适配层，Fiber 调度逻辑位于 reconciler。继续追踪时，应从这个桥接函数进入 `ReactFiberReconciler.js`，而不是在 DOM 包里寻找整棵工作树。

同样，`packages/react/jsx-runtime.js` 只转发 `jsx/jsxs`，生产与开发构建使用不同 runtime 文件。包根目录的入口很薄，厚实现通常在 `src` 中。

## 调用链与流程图

```mermaid
flowchart TD
  A[应用 JSX 与 React API] --> B[react 公共入口]
  B --> C[react-reconciler 更新与 Fiber]
  C --> D[ReactFiberConfig 宿主接口]
  D --> E[react-dom-bindings DOM 能力]
  E --> F[react-dom 客户端产物]
  C --> G[scheduler 回调]
  G --> H[执行或让出工作循环]
```

开发服务器通常使用开发构建：保留校验、警告与更多调试信息，Hooks 和 JSX 也有专门开发分支。生产构建去掉这些开发路径，压缩并优化导出。不要把 `process.env.NODE_ENV` 当成业务代码可随意切换的运行时开关；构建工具会在打包阶段选择对应入口与替换条件。Vite 的依赖预构建、浏览器的 source map 又会在产物与仓库源码之间增加一层映射。

## 包依赖与 exports：先看公开边界

`packages/react/package.json` 的版本是 19.2.0，`exports` 同时映射包根入口、`./jsx-runtime`、`./jsx-dev-runtime` 和若干 server 子路径。包根入口负责公共 API，JSX runtime 子路径负责自动转换，server 路径则通向另一套服务端渲染实现。阅读 `<div />` 时应进入 jsx-runtime，阅读 `createRoot` 时应进入 `react-dom/client`，不能因为都叫 React 就假设它们共享同一入口。

`react-dom` 依赖 `scheduler ^0.27.0`，并以 `react ^19.2.0` 为 peer dependency；reconciler 也依赖 scheduler、以 react 为 peer dependency。这个关系说明：DOM renderer 与协调内核可以分别发布、组合构建，但必须保持 React 版本兼容。`react-reconciler/package.json` 的 0.33.0 是仓库内部包版本，不是网页应用需要额外锁定的 React 版本号。

`exports` 还是浏览器解析模块时的边界。业务代码通常不能随意导入 `react-reconciler/src/...`，那些路径服务于仓库构建和工具集成。源码研究可以阅读内部文件，但生产代码应依赖公开 API。混淆这两件事，容易得到在本地源码里成立、在 npm 包消费环境却无法导入的结论。

## 一套可重复的源码下钻方法

面对一个现象，先写下可观察结果，再找稳定函数名。例如“根更新没有立即执行组件”，可依次搜索 `render`、`updateContainer`、`enqueueUpdate`、`scheduleUpdateOnFiber`。每一步只回答三个问题：参数从哪里来，返回值交给谁，哪个分支解释当前现象。不要一开始就通读数千行文件。

找到函数声明后，还要确认它的调用者和导出方式。有些函数在文件底部统一导出，有些通过模块对象或工厂函数生成；构建脚本也可能替换整个模块。阅读 `ReactFiberConfig.js` 时，如果不知道 forks.js 的替换规则，就会把它当成唯一运行时实现。正确顺序是：公共入口 → 更新或渲染入口 → 通用协调函数 → host config 替换规则。

遇到 `__DEV__`、`enableXxx` 或 `disableLegacyMode` 时，先确认 feature flag 的默认值和构建渠道，再判断分支是否可达。不同 bundle 可能选择不同入口与替换值，所以源码中的一个分支不保证出现在当前开发服务器里。把“分支存在”误写成“当前版本默认行为”，是源码阅读最常见的偏差之一。

## 开发与生产构建对照

| 观察点 | 开发构建 | 生产构建 |
| --- | --- | --- |
| React 入口 | `index.development.js` 等开发入口 | `index.js` 等生产入口 |
| JSX runtime | `jsx-dev-runtime`，校验与调试信息更多 | `jsx-runtime`，创建路径更精简 |
| 内部条件 | 保留 `__DEV__` 校验路径 | 构建时移除开发路径 |
| Element | 有 owner、调试字段并通常冻结 | 没有相同调试结构 |
| 源码定位 | source map 与函数名通常更友好 | 可能压缩、混淆或内联 |

这张表是阅读路标，不是要求开发者修改构建产物。验证时应固定当前 React 包版本、Vite 模式和浏览器缓存状态；否则新旧预构建文件混用会让断点落在意外位置。

## 浏览器、服务端与自定义渲染器

`react-dom/client` 处理浏览器客户端根；服务端 API 位于其他导出路径，目标是把数据转成输出，而不是直接执行同一套客户端 DOM 提交。自定义 renderer 则复用 reconciler，通过 host config 描述自己的实例、属性和容器。三者共享元素与协调概念，但生命周期入口和宿主能力不同。

本章后续章节都聚焦客户端 DOM。理解这条边界后，看到 `createInstance` 不应立刻等同于 `document.createElement`；应继续追到具体 renderer 的 host config，才能确认实际平台操作。

## 配套教学 demo：操作与预测

先写下预测：点击按钮后，调用栈会先经过 `react-dom` 的 render 桥接，还是直接进入 `react-reconciler`？再打开 Demo 与断点验证。

打开 `../examples/SourceLabDemo.tsx`，选择 Element 与 JSX Runtime 面板。点击或切换一个元素描述，预测 `type`、`key`、`props` 和 `$$typeof` 中哪些来自源码运行时，哪些只是演示数据。你应看到：元素是普通描述对象，当前屏幕 DOM 不等于这个对象。

这个 demo 是结构观察模型，不是 React 源码实现。它可以帮助你建立“API → 描述 → 更新 → 协调”的方位感，但不能用来推断真实构建产物、Hooks 调度或 DOM 提交顺序。

## 用 dev server breakpoint/console 验证

启动项目的 `npm run dev` 后，在浏览器 DevTools 的 Sources 面板搜索 `ReactDOMRoot`，在开发版 `render` 或 `createRoot` 处下断点。刷新页面并点击触发更新的按钮，观察调用是否停在根更新桥接处。若只看到压缩或改名后的代码，开启 source map，或搜索 `updateContainer`、`createContainer` 等稳定函数名。

在 Console 中检查 Element 的 `$$typeof` 与 `Object.isFrozen(element)`。开发构建通常会冻结 Element 和 props；生产构建不应期待同样的开发字段与冻结行为。注意：项目通过 Vite 加载的是已构建的 React 包，不是直接执行 `/tmp/react-19.2-source` 中的 Flow 源码，因此调试器文件名可能来自 `node_modules/.vite`。

## 常见误解

- **React 等于 `react-dom`。** 错。DOM 只是 reconciler 的一个宿主目标。
- **scheduler 决定组件状态。** 错。它执行回调，Lane 和更新队列才描述 React 工作的优先级与状态。
- **包入口就是算法所在位置。** 薄入口主要用于公开 API 和选择构建，核心实现往往在 `src`。
- **开发与生产只是代码是否压缩。** 还有校验、警告、开发 runtime 和调试字段等行为差异。

## 小挑战

<details>
<summary>挑战 1：追进 `updateContainer` 时，为什么说参数 `container` 不是浏览器里的 DOM 容器？</summary>

**验收标准**：能指出 `container` 是含 FiberRoot 信息的内部对象，`container.current` 指向已提交的 HostRoot Fiber，而真正的 DOM 节点由 host config 保存。

**参考答案**：`container` 来自 `createContainer`/`createFiberRoot`，它的 `current` 是 HostRoot Fiber；DOM 容器引用交给 FiberRoot 与 host config 管理。把两者混同，就会在 DOM 包里错误地寻找整棵工作树。

</details>

<details>
<summary>挑战 2：源码里有一个 `__DEV__` 分支，你如何在当前 dev server 判断它是否可达？</summary>

**验收标准**：能列出三个检查点：feature flag 默认值、构建渠道、Vite 预构建产物与 source map，而不是仅凭「源码里有这个 if」。

**参考答案**：先查 flag 默认值与 bundle 配置，再确认当前加载的是哪个入口；开发入口保留校验路径，生产入口在构建时移除。浏览器命中的常常是 `node_modules/.vite` 中的产物，需用 source map 回到模块。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>从 `root.render(element)` 出发，下一步应搜索哪个函数？</summary>

**题目**：从 `root.render(element)` 出发，下一步应搜索哪个函数？

**答案**：`updateContainer`，位于 `ReactFiberReconciler.js`。

</details>

<details>
<summary>为什么默认 `ReactFiberConfig.js` 不能直接创建 DOM 节点？</summary>

**题目**：为什么默认 `ReactFiberConfig.js` 不能直接创建 DOM 节点？

**答案**：reconciler 是通用内核，DOM 能力由构建期注入的 DOM host config 提供。

</details>

<details>
<summary>生产环境能否依赖 `element._owner` 调试更新来源？</summary>

**题目**：生产环境能否依赖 `element._owner` 调试更新来源？

**答案**：不能，它是开发相关信息，生产语义不应依赖它。

</details>

<details>
<summary>自定义 renderer 必须自己写 Fiber 树遍历吗？</summary>

**题目**：自定义 renderer 必须自己写 Fiber 树遍历吗？

**答案**：通常不必；它实现 host config 接口，复用 reconciler 的工作循环。

</details>

## 小结

- `react` 提供公共 API 与元素描述，`react-reconciler` 管 Fiber 和调度，`react-dom-bindings` 注入宿主能力，`scheduler` 只排队回调。
- 包入口很薄，厚实现在 `src`；默认 `ReactFiberConfig.js` 会在构建期被具体 renderer 替换。
- `exports` 是公开边界：源码研究可以读内部文件，业务代码只应依赖公开导出。
- 下钻时每次只问三件事：参数从哪来、返回值交给谁、哪个分支解释当前现象。

## 源码延伸阅读

- [react 公共入口与 ReactClient](https://github.com/facebook/react/blob/v19.2.0/packages/react/src/ReactClient.js)
- [DOM Root 桥接](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom/src/client/ReactDOMRoot.js)
- [通用 reconciler 导出](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberReconciler.js)
- [DOM host config](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom-bindings/src/client/ReactFiberConfigDOM.js)
- [Rollup renderer fork 规则](https://github.com/facebook/react/blob/v19.2.0/scripts/rollup/forks.js)
- [Rollup bundle 入口](https://github.com/facebook/react/blob/v19.2.0/scripts/rollup/bundles.js)
- [Scheduler 工作循环](https://github.com/facebook/react/blob/v19.2.0/packages/scheduler/src/forks/Scheduler.js)
