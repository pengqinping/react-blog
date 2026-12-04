---
title: "构建产物与 Renderer 边界：同一 Reconciler，不同宿主"
slug: "13-build-renderer-boundaries"
order: 13
level: 高级
summary: "用 bundles → inlinedHostConfigs → forks → host config 的路径定位「正在构建什么」。"
---

## 你会学到

- 用 bundles → inlinedHostConfigs → forks → host config 的路径定位「正在构建什么」。
- 解释为什么默认 `ReactFiberConfig.js` 抛错是保护措施而非 bug。
- 对比 DOM、Fabric 与 ART 在共同协调概念之外的平台操作差异。
- 确认 Flight/Fizz 不属于普通 Reconciler 的提交阶段。

## 先看现象：一个会抛错的占位文件，却支撑着所有渲染器

打开 `ReactFiberConfig.js` 只看到「必须由具体 renderer shim」的抛错，但 DOM、React Native 与 ART 都跑着同一套 `workLoop`；`createInstance` 在 DOM 里创建元素，在 Fabric 里生成 native payload。构建期的 fork 替换解释了这件事。

### 从问题切入：react-dom、React Native 与 React ART 为什么不各写一套 Fiber

React 把“如何安排组件工作”和“如何操作具体平台”分开。Fiber、Lane、Hooks 更新队列、render/commit 工作循环属于通用协调内核；创建节点、插入子树、更新属性、处理事件与 hydration 属于 renderer 的 host config。阅读源码时若不知道构建期 fork，就会误以为 `ReactFiberConfig.js` 是唯一实现，或者把 `createInstance` 直接理解为 `document.createElement`。

本文固定 React `v19.2.0`，提交 `ae74234e`，只讨论普通浏览器客户端 renderer、自定义 renderer 与测试 renderer 的边界，并再次确认 Flight/Fizz 不是普通 Reconciler 内部阶段。配套实验优先使用现有 [`../examples/CounterDemo.tsx`](../examples/CounterDemo.tsx)；ReactNoop 实验放在 React 源码自己的测试 harness 中，不依赖博客系统。

## 静态本地图

![React 构建与 renderer 边界](../diagrams/build-renderer-boundaries.svg)

可以把仓库看成“一个算法源、多个构建目标”：入口与 bundle type 决定输出给谁，forks 决定替换哪些模块，host config 决定怎样落地。server/client 条件导出进一步区分执行环境；Fizz 与 Flight 则各有请求、任务和协议生命周期，不应画成 `commitRoot` 前后的普通分支。

## 真实源码函数与路径表

按 bundles → inlinedHostConfigs 查 shortName → forks 找替换文件 → 具体 host config 的顺序读；先确定构建目标，再读接口落地。

| 路径 | 函数或入口 | 边界职责 |
| --- | --- | --- |
| `scripts/rollup/bundles.js` | `bundles`、`bundleTypes`、`moduleTypes` | 定义入口、输出渠道与 renderer/reconciler 分类 |
| `scripts/rollup/forks.js` | `ReactFiberConfig` fork 规则 | 按入口寻找对应 host config shim |
| `scripts/shared/inlinedHostConfigs.js` | `inlinedHostConfigs` | 把入口映射到 dom、native、fabric、art、test、custom |
| `scripts/rollup/build.js` | Rollup/Closure 构建管线 | 生成开发、生产、profiling 等产物 |
| `packages/react-reconciler/src/ReactFiberConfig.js` | 抛错占位 | 未被 shim 时立即失败，避免静默使用空宿主 |
| `packages/react-reconciler/src/forks/ReactFiberConfig.custom.js` | `$$$config` 导出 | 把第三方传入的 HostConfig 接到 reconciler 模块接口 |
| `packages/react-dom-bindings/src/client/ReactFiberConfigDOM.js` | `createInstance`、`commitUpdate` | DOM 节点、属性、事件、hydration 等能力 |
| `packages/react-native-renderer/src/ReactFiberConfigFabric.js` | `createInstance`、clone 系列 | Fabric shadow node 与持久化更新 |
| `packages/react-art/src/ReactFiberConfigART.js` | `createInstance`、`applyNodeProps` | ART 图形节点与 Canvas/VML/SVG 后端 |
| `packages/react-noop-renderer/src/createReactNoop.js` | `createReactNoop` | 用内存对象模拟宿主，验证协调语义 |
| `packages/react-server/src/ReactFizzServer.js` | `createRequest`、`startWork` | HTML/streaming SSR 的独立任务系统 |
| `packages/react-server/src/ReactFlightServer.js` | `createRequest`、`renderModelDestructive` | RSC 模型序列化与模块引用 |

## 精选短代码：同一个接口，不同落地

forks 在构建期按 shortName 找替换文件，不是运行时 if/else；默认占位抛错是防止误用的保护措施。

```js
// DOM：按 namespace 创建节点
domElement = ownerDocument.createElementNS(SVG_NAMESPACE, type);

// Fabric：取得 view config，创建 native shadow node
const node = createNode(
  tag,
  viewConfig.uiViewClassName,
  rootContainerInstance.containerTag,
  updatePayload,
  internalInstanceHandle,
);

// ART：按组件类型创建图形实例
case TYPES.SHAPE:
  instance = Mode.Shape();
  instance._applyProps = applyShapeProps;
```

这不是三个 Reconciler。三份 host config 都满足 reconciler 所需接口，所以 begin/complete work、Lane、Suspense 和 commit 协调可以复用。平台差异被压缩到“实例是什么、怎样创建、怎样提交”；但 Suspense 呈现、事件模型、资源加载和 hydration 是否可用，仍取决于宿主能力。

## Rollup bundles：先确定“正在构建什么”

`bundles.js` 不是一份运行时 import 清单，而是构建配置。一个 bundle 描述 `entry`、可用的 `bundleTypes`、`moduleType`、`global`、externals、压缩和包装策略。`react-dom`、`react-dom/client`、`react-dom/profiling` 都是不同入口；`react-art`、`react-native-renderer`、`react-native-renderer/fabric` 也分别构建。相同源码经过不同入口与渠道，可以得到浏览器脚本、Node CJS、UMD、RN 或 profiling 产物。

`moduleTypes` 的区分尤其重要：`ISOMORPHIC` 是 React 核心；`RENDERER` 会把 reconciler 内联进具体 renderer；`RECONCILER` 是独立 reconciler 包；还有操作特定 renderer 内部能力的 utils。于是 `react-dom/client` 的 bundle 里带着 DOM 版 reconciler，不意味着网页运行时还要再加载一份独立 `react-reconciler`。反之，自定义 renderer 调用 `Reconciler(HostConfig)` 时，消费的是独立 reconciler 包。

`bundleTypes` 表示环境与发布渠道，不是应用业务配置。`NODE_DEV`、`NODE_PROD`、`NODE_PROFILING`、`RN_OSS_DEV`、`FB_WWW_DEV` 等会共同影响 feature flags、externals、格式与文件名。看到一个源码分支时，必须同时确认当前 bundle type；不能仅凭 `__DEV__` 字样断言 npm 消费环境一定走它。

## forks：构建期替换，而不是运行时 if/else

```js
const foundFork = findNearestExistingForkFile(
  './packages/react-reconciler/src/forks/ReactFiberConfig.',
  rendererInfo.shortName,
  '.js',
);
```

`inlinedHostConfigs.js` 先把入口关联到 `shortName`，forks 再寻找对应文件。例如 dom 找到 `ReactFiberConfig.dom.js`，它转导出 DOM host config；fabric 找到 `ReactFiberConfig.fabric.js`，转导出 `ReactFiberConfigFabric`。Jest 与 Flow 也遵循类似替换约定。因此仓库默认占位文件抛出 “This module must be shimmed by a specific renderer” 是保护措施，不是待修复的 bug。

调用链可概括为：

```text
bundle entry
  -> inlinedHostConfigs 查 shortName
  -> forks 找 ReactFiberConfig.<shortName>.js
  -> renderer 的 HostConfig 模块导出
  -> reconciler 中的 createInstance/commitUpdate 等调用

第三方 react-reconciler
  -> ReactFiberConfig.custom.js
  -> $$$config.createInstance / $$$config.appendChild ...
  -> Reconciler(HostConfig) 的闭包参数
```

## 开发与生产构建

开发与生产的差异不仅是压缩。构建管线会依据 bundle type 选择入口、条件替换、feature flags、错误码与包装方式；开发 JSX runtime 还会保留更丰富的组件来源信息。生产构建的 Closure 阶段即使先保留函数名，后续仍可能再次混淆；官方 `build.js` 还明确说明发布 source map 只覆盖空白与符号重命名，不会完整回到 Closure 之前。

包入口也有开发/生产选择。以 `react-dom` 的 package exports 为例，`./client` 的默认入口是 `client.js`，`./server` 又按 node、browser、edge、worker 等条件分流；`react-server` 条件还有独立入口。调试 npm 包时看到的是这些入口最终选中的 bundle，不是 Vite 直接读取 `src`。不要通过修改 `node_modules` 验证源码行为；应固定版本，按公开入口与构建渠道分析。

## react-reconciler 的 host config 契约

HostConfig 按能力分成几组。核心创建接口包括 `createInstance`、`createTextInstance`、`appendInitialChild`、`finalizeInitialChildren`、`shouldSetTextContent`，它们回答“新节点长什么样”。`getRootHostContext`、`getChildHostContext` 传递平台上下文，例如 DOM 用 namespace 区分 HTML、SVG、MathML，Fabric 用 `isInAPParentText` 一类信息约束文本宿主。

mutation 能力包括 `appendChild`、`insertBefore`、`removeChild`、`commitUpdate`、`commitTextUpdate`、`hideInstance`；persistent 能力则改为 `cloneInstance`、child set、`finalizeContainerChildren`、`replaceContainerChildren`。DOM 与 ART 声明 `supportsMutation: true`；Fabric 通过 `ReactFiberConfigWithNoMutation` 关闭 mutation，并实现 persistent 路径。二者不是“新旧 API 名称不同”这么简单，而是提交策略不同。

还有 `prepareForCommit`/`resetAfterCommit`、`preparePortalMount`、超时与微任务、事件优先级、ref 使用的 `getPublicInstance`、hydration、resources、singletons、test selectors 等可选能力。不支持的能力由 `ReactFiberConfigWithNoPersistence`、`WithNoHydration`、`WithNoResources` 等模块统一提供会抛错的 shim。因此“实现一个 createInstance 就能做 renderer”只适合最小演示，远不是完整契约。

创建阶段也不能随意碰已挂载树。README 明确 `createInstance`、`appendInitialChild` 可修改正在构建的新节点，但不应修改其他已连接节点或注册父树事件；必须等节点确定上屏的工作应放 `commitMount`。这个约束保证 render 可被丢弃或重试，不会提前污染宿主。

## React Native 与 React ART 边界

React Native 不是“把 div 换成 View”的 DOM renderer。`ReactFabric.js` 用 `containerTag` 建立 root，调用 reconciler 的 `createContainer` 与 `updateContainer`；host config 通过 RN 私有接口取得 view config、属性 payload、public instance 与 Fabric UI manager。Node、事件和生命周期由原生桥及 renderer 共同处理。经典 Native 与 Fabric 还是不同入口，后者采用 persistent 更新，不能照搬 DOM 的 mutation 调试方法。

React ART 则把元素映射到 Surface、Group、Shape、Text 等图形节点。`ReactART.js` 创建 ART 容器后使用 `updateContainerSync` 与 `flushSyncWork`，让子树与父生命周期同步提交；`ReactFiberConfigART.js` 的 `applyNodeProps` 处理 transform、fill、stroke、事件订阅与可见性。ART 源码注释还允许切到 DOM mode 调试 SVG，但那是 ART 后端选择，不表示 ART 就是 react-dom。

## shared/shared 与 server/client 分叉

`packages/shared` 放的是跨包共享语义，例如 ReactTypes、ReactSymbols、ReactVersion、feature flags，不是“所有 renderer 共用所有实现”。shared 文件本身也会 fork：`ReactFeatureFlags` 有 native-fb、native-oss、www、test-renderer 等变体；默认 `ReactFeatureFlags.js` 又是另一套配置。构建入口决定采用哪套 flags，因此实验代码必须固定 release channel。

server/client 分叉发生在两个层次。第一层是包 exports 的条件解析，例如 `react-dom` 的 `react-server` 与 Node/browser 条件；第二层是 bundle 定义中的 `condition`，例如 React Server 版本与 `react-server-dom-*` 的 Flight server/client。打包器必须按目标环境生成正确模块图，运行时不能靠一个普通 `if` 把服务端文件变安全。

`shared/ReactSharedInternals.js` 只暴露 dispatcher、版本等内部协作字段，并不意味着可以在业务代码里依赖其结构。研究 shared 与 src 分叉时，应先确认当前 import 最终解析到哪个文件，再讨论行为；否则很容易把 test flag 或 FB 专用分支写成 OSS 默认结论。

## ReactNoop：没有屏幕，但运行真实 Reconciler

`ReactNoop.js` 把 `createReactNoop(ReactFiberReconciler, true)` 的接口导出，`useMutation` 为 true；persistent 版本传 false。`createReactNoop` 在内存中维护 `rootID`、`children`、`pendingChildren` 与 host instance，创建 reconciler 后暴露 `createRoot`、`render`、`flushSync`、`flushPassiveEffects`、`getChildrenAsJSX`、`dumpTree` 等测试工具。

它的价值是隔离 DOM：可以直接检查 commit 后的宿主树、pending 树、yield 日志与 host update 计数，又仍走真实 Fiber、Lane 和更新队列。`startTrackingHostCounters`/`stopTrackingHostCounters` 能统计宿主更新或 clone 次数，帮助验证 bailout 是否真的减少宿主工作。ReactNoop 不是浏览器、不是 DOM 模拟器，也不是生产 UI renderer；无法用它验证布局、绘制或真实浏览器事件。

## Flight/Fizz 再确认：不属于普通 Reconciler

普通 Reconciler 的路径是元素更新进入 Fiber，经 render/commit 调用 host config。Fizz 则从 `renderToPipeableStream`/`renderToReadableStream` 创建 request，管理 render tasks、pinged tasks、Suspense segments 与 completed queues，最后由 `ReactFizzConfigDOM` 输出 HTML 和 completion instructions。`startWork` 不是 `performConcurrentWorkOnRoot` 的别名，Fizz 也不以客户端 `commitRoot` 产生服务器 DOM。

Flight 从 `createRequest(model, clientManifest)` 开始，`renderElement`/`renderModelDestructive` 求值 Server Component，把 Client Reference 转为模块元数据，并以 model/error/module 等 row/chunk 输出。客户端 `createFromReadableStream` 与 `processFullStringRow` 解析协议，`resolveModule` 加载真实客户端模块。它输出的是 React 模型，不是 HTML，也不在服务端跑普通客户端 commit。

`ReactFiberConfig`、`ReactServerStreamConfig`、`ReactFizzConfig`、`ReactFlightServerConfig`、`ReactFlightClientConfig` 在 forks 中是不同替换点，正说明它们不是同一接口的不同名字。Fizz 与 Flight 可以组合，hydration 之后也可能进入普通 Reconciler；但跨过边界后要重新说明入口、数据格式与生命周期。

## 本地可运行实验

先预测 dom-browser 会落到哪个 config 文件，再沿 bundles → shortName → forks 的路径验证。

实验一不需要新工程：在现有 Vite React 页面挂载 `CounterDemo`，打开 DevTools，确认 `root.render` 进入 `updateContainer`，最终在 DOM host config 的 `createInstance`/`commitUpdate` 落地。把连续三次 `+1` 与单独三次点击对比，记录 render 次数、宿主文本更新和最终 DOM；再用 ReactNoop 做同样的状态语义实验，比较“协调结果”而不要比较像素布局。

实验二在 React 源码测试 harness 中运行，先进入 `/tmp/react-19.2-source` 并安装仓库依赖，然后执行现有测试：

```sh
yarn test ReactHooksWithNoopRenderer --runInBand
```

最小测试片段可参照仓库 `ReactHooksWithNoopRenderer-test.js` 的写法，注意使用测试环境提供的 `act` 与 `waitForAll`，不要从普通 Vite 页面导入内部 Noop：

```jsx
let setCount;
function Counter() {
  const [count, updateCount] = useState(0);
  setCount = updateCount;
  return <span prop={count} />;
}
const root = ReactNoop.createRoot();
root.render(<Counter />);
await waitForAll(['Counter:0']);
await act(() => {
  setCount(c => c + 1);
  setCount(c => c + 1);
});
expect(root).toMatchRenderedOutput(<span prop={2} />);
```

实验三从 bundles 反查产物：选择 `react-dom/client`、`react-native-renderer/fabric`、`react-art` 三个入口，在 `bundles.js` 找 bundle type 与 externals，再在 `inlinedHostConfigs.js` 找 shortName，最后落到对应 `ReactFiberConfig.*.js`。这张路径表比背包名更能抵抗版本变化。

## 调试验证步骤

自定义 renderer 调试时，先打印 HostConfig 的 `rendererVersion`、`rendererPackageName`、`supportsMutation`、`supportsPersistence`，确认 reconciler 选择了哪组接口。若在 mutation renderer 调用 `cloneInstance` 却得到 “does not support persistence”，检查能力声明与 commit 实现是否混搭；若创建成功但更新不落地，检查 mutation/persistent 两套接口是否完整，而不是先改 Fiber diff。

DOM 实验中断点 `createInstance` 时观察 `rootContainerInstance` 与 `hostContext`；切到 SVG 再运行，比较 namespace 和 `createElementNS` 分支。Fabric 阅读则跟踪 view config、update payload 与 clone 后的 shadow node。ART 可临时使用源码支持的 DOM mode 观察 SVG，但应注明这改变了后端，不能据此推断 Canvas 像素结果。

验证 Flight/Fizz 时从各自 request 函数开始，检查函数名与协议。Fizz 搜索 boundary/segment instruction；Flight 搜索 model/module row。若断点落在 `commitRoot`，说明已经进入客户端渲染或水合阶段，不是服务器协议生成阶段。

## 常见误区

- **每个平台都有独立 Fiber 算法。** 错，平台差异主要在 host config 与提交模式。
- **react-dom bundle 外还会自动加载 react-reconciler。** 错，RENDERER 通常内联 reconciler。
- **ReactFiberConfig.js 的抛错说明 React 坏了。** 它正是防止忘记构建期 shim 的护栏。
- **实现 createInstance 就完成 renderer。** 创建、提交、事件、优先级、hydration 等能力都必须匹配。
- **Fabric 与 DOM 都叫 appendChild。** Fabric 主要走 persistent clone/child set，不是直接 DOM mutation。
- **shared 文件没有分叉。** feature flags 等 shared 模块也有 renderer/release channel 变体。
- **Flight/Fizz 是 Reconciler 的 server 模式。** 它们有独立 request、任务与协议，只有后续客户端阶段才接入普通 Reconciler。

## 小挑战

<details>
<summary>挑战 1：第三方 renderer 为什么不用修改默认的 `ReactFiberConfig.js`？</summary>

**验收标准**：能指出 npm 版 reconciler 使用 `ReactFiberConfig.custom.js`，把传入的 HostConfig 映射为内部模块导出。

**参考答案**：仓库构建用 fork 替换占位文件；第三方 renderer 消费的 reconciler 包则通过 `custom.js` 把宿主传入的 HostConfig 接到内部接口，因此不需要改动默认文件。

</details>

<details>
<summary>挑战 2：`supportsMutation` 与 `supportsPersistence` 为什么要互斥选择？</summary>

**验收标准**：能说明二者对应不同的宿主提交算法，同时提供或都不提供会让 commit 调用不匹配的接口。

**参考答案**：它们声明宿主支持的提交方式：mutation 直接修改已有实例，persistence 通过克隆/替换实例。commit 会据此选择调用路径，因此必须明确且互斥地声明。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>从 `react-dom/client` 入口画出 bundles → inlinedHostConfigs →…</summary>

**题目**：从 `react-dom/client` 入口画出 bundles → inlinedHostConfigs → forks → DOM config 的完整路径。

**答案**：先定位 `RENDERER` bundle，再找 `dom-browser` shortName，最后通过 `ReactFiberConfig.dom.js` 转导出 `ReactFiberConfigDOM`。

</details>


<details>
<summary>比较 ART 的 `applyNodeProps` 与 DOM 的 `commitUpdate`，列出三者都依赖…</summary>

**题目**：比较 ART 的 `applyNodeProps` 与 DOM 的 `commitUpdate`，列出三者都依赖的协调概念和各自平台操作。

**答案**：共同依赖 Fiber 更新与提交调度；DOM 操作元素属性，Fabric 生成 native payload/clone shadow node，ART 更新图形 transform、fill、stroke 与订阅。

</details>


<details>
<summary>为什么第三方 renderer 不用修改默认 `ReactFiberConfig.js`？</summary>

**题目**：为什么第三方 renderer 不用修改默认 `ReactFiberConfig.js`？

**答案**：npm reconciler 使用 `ReactFiberConfig.custom.js`，把传入 HostConfig 映射为 reconciler 内部模块导出。

</details>


<details>
<summary>`supportsMutation` 与 `supportsPersistence` 为什么应互斥选择？</summary>

**题目**：`supportsMutation` 与 `supportsPersistence` 为什么应互斥选择？

**答案**：它们对应不同的宿主提交算法；同时提供或缺失会让 commit 调用不匹配的接口。

</details>


<details>
<summary>ReactNoop 的 host counter 能证明什么？</summary>

**题目**：ReactNoop 的 host counter 能证明什么？

**答案**：证明协调过程产生多少次模拟宿主更新或 clone，不能证明真实 DOM、浏览器布局或原生线程性能。

</details>


<details>
<summary>Flight 的 `resolveModule` 为什么不是 `createInstance`？</summary>

**题目**：Flight 的 `resolveModule` 为什么不是 `createInstance`？

**答案**：它解析客户端模块引用并取得真实模块；`createInstance` 是之后客户端 renderer 创建宿主实例的 host config 接口。

</details>

## 小结

- 一个协调内核源，多个构建目标；入口与 bundle type 决定输出给谁。
- forks 在构建期替换 `ReactFiberConfig`，不是运行时分支。
- host config 决定节点创建、属性更新、事件与 hydration 如何落到具体平台。
- Fizz 与 Flight 有各自的请求/任务/协议生命周期，不属于普通 Reconciler 提交阶段。

## 源码延伸阅读

- [Rollup bundle 定义](https://github.com/facebook/react/blob/v19.2.0/scripts/rollup/bundles.js)
- [Rollup forks](https://github.com/facebook/react/blob/v19.2.0/scripts/rollup/forks.js)
- [内联 host config 入口映射](https://github.com/facebook/react/blob/v19.2.0/scripts/shared/inlinedHostConfigs.js)
- [包入口与条件导出处理](https://github.com/facebook/react/blob/v19.2.0/scripts/rollup/packaging.js)
- [react-dom 条件导出](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom/package.json)
- [reconciler 占位 config](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberConfig.js)
- [第三方 HostConfig shim](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/forks/ReactFiberConfig.custom.js)
- [DOM host config](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom-bindings/src/client/ReactFiberConfigDOM.js)
- [Fabric host config](https://github.com/facebook/react/blob/v19.2.0/packages/react-native-renderer/src/ReactFiberConfigFabric.js)
- [ART host config](https://github.com/facebook/react/blob/v19.2.0/packages/react-art/src/ReactFiberConfigART.js)
- [ReactNoop 实现](https://github.com/facebook/react/blob/v19.2.0/packages/react-noop-renderer/src/createReactNoop.js)
- [ReactNoop Hooks 测试 harness](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/__tests__/ReactHooksWithNoopRenderer-test.js)
- [Fizz server](https://github.com/facebook/react/blob/v19.2.0/packages/react-server/src/ReactFizzServer.js)
- [Flight server](https://github.com/facebook/react/blob/v19.2.0/packages/react-server/src/ReactFlightServer.js)
