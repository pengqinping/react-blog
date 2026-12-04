---
title: "DevTools 与真实项目调试：从一次 setState 追到 Reconciler"
slug: "12-devtools-debugging"
order: 12
level: 高级
summary: "分清源码调试链路与 DevTools 数据链路，知道它们可以互相印证但不能混同。"
---

## 你会学到

- 分清源码调试链路与 DevTools 数据链路，知道它们可以互相印证但不能混同。
- 说明 Vite 预构建、source map 与发布 map 各自解决哪一层映射。
- 读懂 `onCommitFiberRoot` 如何把已提交 Fiber 变成 Components/Profiler 数据。
- 建立一次 setState 的完整调试清单：版本、构建渠道、映射层、断点位置。

## 先看现象：调试器里找不到仓库里的那个文件

在 Sources 里搜索 `ReactDOMRoot.js` 一无所获，却看到 `node_modules/.vite/deps/react-dom_client.js`；Components 面板里显示的 Fiber 树，也不是 Elements 面板里的 DOM 节点。你面对的是两条独立链路。

### 从问题切入：调试器里为什么不是仓库里的 React 源码

应用执行的是 npm 包或 Vite 优化后的 JavaScript，不是直接执行 `/tmp/react-19.2-source` 里的 Flow 文件。即使函数名相同，浏览器 Sources 也可能显示 `node_modules/.vite/deps/react-dom_client.js`，而不是 `ReactDOMRoot.js`。React DevTools 又是一套跨上下文的观察系统：它通过全局 hook 读取 renderer 信息，再把数据送给独立前端，不等于浏览器自带的 Elements、Sources 或 Performance 面板。

因此调试前要回答三个问题：当前加载的是哪个版本、哪条构建渠道、哪一层映射？本文固定 React `v19.2.0`，对应提交 `ae74234e`。示例使用仓库已有的 [`../examples/CounterDemo.tsx`](../examples/CounterDemo.tsx)，把它挂到任意普通 Vite React 页面即可，不需要博客系统。

## 静态本地图

![React DevTools 调试链路](../diagrams/devtools-debugging.svg)

先记住两条独立链路。第一条是源码调试：TSX 经 Vite 转换，依赖经预构建或别名解析，浏览器借助 source map 还原位置。第二条是 DevTools 数据：页面 hook 接收 renderer 事件，backend 序列化 Fiber 操作，Bridge/Agent 发送给前端 Store，再驱动 Components、Profiler 等视图。source map 帮助“找到代码”，DevTools 帮助“观察 React 状态”；二者可以互相印证，但不能混为一谈。

## 真实源码函数与路径表

源码调试经 Vite 转换、预构建与 source map；DevTools 数据经全局 hook → renderer backend → Bridge/Agent → 前端 Store。先分清走哪条，再下断点。

| 路径 | 函数或入口 | 调试意义 |
| --- | --- | --- |
| `packages/react-devtools-extensions/src/contentScripts/installHook.js` | `installHook` | 在页面上下文安装全局 hook，并交换 profiling 设置 |
| `packages/react-devtools-shared/src/hook.js` | `onCommitFiberRoot`、`onPostCommitFiberRoot` | 把提交事件转给对应 renderer interface |
| `packages/react-devtools-shared/src/attachRenderer.js` | `attachRenderer` | 按能力区分 Flight、Fiber 与旧版 renderer |
| `packages/react-devtools-shared/src/backend/fiber/renderer.js` | `handleCommitFiberRoot`、`recordProfilingDurations` | 遍历已提交树，生成实例操作和性能数据 |
| `packages/react-devtools-shared/src/backend/index.js` | `initBackend` | 连接全局 hook 与 Agent |
| `packages/react-devtools-core/src/backend.js` | `initialize`、`connectToDevTools` | 非浏览器 renderer 的 hook 与 WebSocket 入口 |
| `packages/react-devtools-shared/src/symbolicateSource.js` | `symbolicateSource` | 拉取运行时代码及 map，反查组件源码位置 |
| `packages/react-devtools-shared/src/hooks/parseHookNames/loadSourceAndMetadata.js` | `extractAndLoadSourceMapJSON` | 为用户 Hook 名称解析内联或外部 map |
| `packages/react-dom/src/client/ReactDOMRoot.js` | `ReactDOMRoot.prototype.render` | `root.render` 到 `updateContainer` 的桥接 |
| `packages/react-reconciler/src/ReactFiberHooks.js` | `dispatchSetStateInternal` | 入队、急切计算与 bailout |
| `packages/react-reconciler/src/ReactFiberWorkLoop.js` | `scheduleUpdateOnFiber`、`commitRoot` | 安排 Lane 工作与提交根树 |

`react-devtools` 主要是独立 Electron 风格的 DevTools 应用；`react-devtools-extensions` 是浏览器扩展；`react-devtools-core` 提供 backend/standalone 低层入口，适合 React Native 等 renderer；`react-devtools-shared` 才包含 hook、bridge、backend、frontend 与解析逻辑。不要把扩展的 content script 当成 Reconciler：它只负责注入、通信与桥接。

### 三种连接方式与消息方向

浏览器扩展的 content script 不能直接持有页面对象。`installHook` 在页面上下文安装 hook，`prepareInjection` 通过 `postMessage` 与 background 交接；扩展 background 再维护 Bridge 与 Store，把操作转给面板。需要检查网络面板时，应搜索 WebSocket 或桥接相关消息，而不是寻找普通业务 HTTP 接口。

独立 `react-devtools-core` 模式则在宿主程序调用 `connectToDevTools`，由 backend 通过 WebSocket 连接 standalone frontend。根据 core README，连接函数必须在 React 导入之前、同一 JavaScript 上下文调用；standalone 默认监听 8097。React Native 或非浏览器环境尤其要遵守这个顺序，否则可能出现“程序已有 renderer，但工具没有组件树”的假象。

hook 与 backend 也不是同一个对象。hook 注册 renderer、暴露注入入口并分发 commit 回调；backend 订阅 renderer、operation 与 settings 事件，维护自己的连接；frontend 通过 Agent 获取快照和操作，Store 再投影成面板状态。排障时先确定消息在哪一段中断：页面没注入查 hook；快照缺失查 renderer/backend；面板不更新查 Agent、Bridge、Store。这个分层也解释了为什么 DevTools 对页面性能有测量开销，以及开发专用连接失败不应被误判成业务渲染失败。

## 精选短代码：一次提交如何到达 DevTools

这段只说明一件事：Components 面板消费的是提交后的 Fiber 信息，不是从 DOM 反推组件结构。

```js
function onCommitFiberRoot(rendererID, root, priorityLevel) {
  const rendererInterface = hook.rendererInterfaces.get(rendererID);
  if (rendererInterface != null) {
    rendererInterface.handleCommitFiberRoot(root, priorityLevel);
  }
}
```

`handleCommitFiberRoot` 读取 `root.current`，区分挂载、更新与卸载，再递归生成操作；开启 profiling 时还建立本次 commit 的元数据。`recordProfilingDurations` 从 Fiber 的 `actualDuration`、`treeBaseDuration` 计算数据，并用子节点耗时扣除得到 self duration。Components 面板不是直接查询 DOM 后猜测组件，而是消费这类已提交 Fiber 信息。

## 调用链

```text
CounterDemo 点击
  -> setCount(action)
  -> dispatchSetStateInternal
  -> enqueueConcurrentHookUpdate
  -> scheduleUpdateOnFiber
  -> performConcurrentWorkOnRoot / renderRootConcurrent
  -> commitRoot
  -> injectIntoDevTools(onCommitFiberRoot)
  -> hook.onCommitFiberRoot
  -> renderer.handleCommitFiberRoot
  -> Bridge -> Agent -> Store -> Components / Profiler

浏览器 Sources 是另一条路：
  CounterDemo.tsx / react-dom_client.js
  -> sourceMappingURL
  -> .map
  -> sources + sourcesContent + mappings
```

## source map 与原始源码定位

source map 不保存“下一步该读哪个函数”，它只把生成代码的位置映射回 sources。先在 Sources 搜索 `ReactDOMRoot.prototype.render`、`dispatchSetStateInternal` 或 `scheduleUpdateOnFiber`，再确认调用栈。点击 DevTools 的 “view source” 时，`symbolicateSource` 会获取运行时资源，寻找 `sourceMappingURL`，解析 map，最后处理绝对 URL、绝对路径与相对路径。Hook 名称解析还会读取扩展的 `x_google_ignoreList` 等 metadata，用于忽略 node_modules 或 React 内部帧。

React 官方 Rollup 构建还有一个关键限制：`scripts/rollup/build.js` 明确说明，发布的 map 只反映空白与符号重命名，不映射回 Closure 处理之前的源码。因此 npm 包里的 readable bundle、Vite 生成的 `.vite` bundle、仓库 Flow 源码是三个层次。看到 bundle 中与仓库近似的 `dispatchSetStateInternal` 后，仍应按函数名和分支语义回仓库核对，不能把某个生成文件行号冒充官方源码行号。

## 在真实 Vite 项目中给 react-dom 开 source map

最小配置同时照顾应用构建和开发依赖：

```js
// vite.config.js
import {defineConfig} from 'vite';

export default defineConfig({
  build: {
    sourcemap: true,
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-dom/client', 'scheduler'],
    esbuildOptions: {
      sourcemap: true,
    },
  },
});
```

`build.sourcemap: true` 生成生产构建的独立 map；`inline` 把 map 内联，`hidden` 生成文件但不保留注释，都不应把公开 map 当成业务安全措施。`optimizeDeps` 只作用于开发依赖优化；如果 React 被预构建，仅打开 `build.sourcemap` 不会自动给 `.vite/deps` 补上可读映射。改完配置应重启开发服务器，必要时执行 `vite --force` 清理旧缓存。

版本边界也要写明：Vite 8 的依赖优化已转向 Rolldown，当前文档中 `optimizeDeps.esbuildOptions` 被标记为弃用，且 Rolldown 的该配置不允许 `sourcemap`。所以上述写法适用于仍走 esbuild 依赖优化的 Vite 工程，不是跨版本万能模板。Vite 8 项目可把 React 固定 alias 到 npm 自带的开发 bundle，让 Sources 至少显示未混淆函数，再按函数名对照仓库；alias 是调试手段，不应提交成生产应用的永久补丁。

## 断点、条件断点与日志点

普通断点适合确认入口：在 `CounterDemo` 的 `changeBy` 暂停，单步进入 `setCount`，再进入 React dispatcher。条件断点适合缩小噪声，例如在组件 render 的 `const [count, setCount] = useState(0)` 所在行设置 `count === 2`；它只在当前作用域条件成立时暂停，不会改变状态。日志点不暂停执行，可在同一行记录 `{count, action}`，用于比较事件闭包快照和 render 快照。

不要一开始就在 `commitRoot` 下全局断点。热更新、StrictMode、DevTools 自身渲染和其他 root 都会触发 React。先限定业务文件、组件名或调用栈，再逐步进入内部函数。需要观察“是否执行 reducer”时，在 `dispatchSetStateInternal` 的急切计算与正常入队分支分别下断点；连续三次函数式更新可能依赖 render 阶段重放，不能只用第一次 eager state 推断最终值。

## Profiler 与 Performance Tracks

DevTools Profiler 展示一次录制的 commit、组件耗时与更新原因；Performance 面板的 React Tracks 更偏时间线，可观察 schedule、render、yield、commit、layout effects、passive effects 等阶段。录制前先 reload and profile，保证 profiling hook 和 renderer 从页面初始化就开启；中途打开 DevTools 可能已经错过初始 mount，也不一定能补齐所有数据。

`profilingHooks.js` 的 `markRenderStarted`、`markRenderYielded`、`markRenderStopped`、`markCommitStarted` 会记录阶段，并通过 User Timing marks 与 Chrome Performance 面板协作。Tracks 能回答“何时让出、何时提交”，Profiler flamegraph 更适合回答“哪个组件做了什么”。二者都不是业务 API 的端到端延迟；网络等待、数据获取和浏览器布局应结合 Network、Performance 的其他轨道一起看。生产 profiling 还需要对应 profiling 构建，不能假设普通生产包保留完整诊断能力。

## StrictMode 干扰与隔离

开发 StrictMode 会重复调用部分 render 与 effect 检查逻辑，所以函数体日志、effect 日志和断点命中次数都可能翻倍；这不代表生产提交了两次。DevTools hook 的 `setStrictMode` 还会临时包装 `group`、`info`、`log` 等 console 方法：默认把第二轮日志变暗，设置 `hideConsoleLogsInStrictMode` 后可隐藏。它不负责阻止 effect 执行，也不应被当成业务去重机制。

验证算法时保持 StrictMode 开启，确认副作用是否幂等；统计提交次数时以 DevTools commit 或 DOM 结果为准。需要减少重复命中，可只在调试副本中移除 `<StrictMode>`，但结论必须注明环境，并回到 StrictMode 再验证。另一个干扰源是 DevTools 自身也是 React 应用，过滤 Components 视图、限定调用栈能避免把工具更新误认为业务更新。

## 一次 setState 的调试清单

1. 固定版本与模式：Console 执行 `React.version`、`ReactDOM.version`，确认开发包和 Vite 缓存。
2. 在 `changeBy` 记录事件里的 `count`，在组件 render 记录新的 `count`，区分闭包快照与提交后快照。
3. 在 dispatcher 检查 `action` 是值还是函数，进入 `dispatchSetStateInternal` 观察 update 与 lane。
4. 若状态相同，检查 `Object.is` 对应的急切 bailout；若未 render，先怀疑没有调度工作，而不是 diff。
5. 进入 `scheduleUpdateOnFiber` 与 work loop，确认 Lane、同步或并发路径、是否 yield。
6. 在 `commitRoot` 和 `onCommitFiberRoot` 确认逻辑提交；再对照 DevTools 新树与浏览器 DOM。
7. 最后用 Profiler/Tracks 区分 render、commit 与 passive effect，避免把所有时间算到 setState 本身。

## 本地实验与调试验证步骤

先预测：关闭业务源码 map 后，Components 面板是否还能显示 Fiber 树？实际关掉再比较 Sources 与 Components。

把 `CounterDemo` 放进已有 Vite 页面，点击“连续 +3”，预测事件日志里的 `before` 保持旧值，而最终输出增加三。Sources 同时打开业务 TSX 和 `dispatchSetStateInternal`：在业务 setter 处观察三次调用，在 render 阶段观察 reducer 重放。改配置并强制重启后，检查 Network 中 map 请求是否成功、Sources 是否出现原始 TSX；若仍是 `.vite` 生成文件，记录实际 URL、检查缓存与 alias，而不是反复刷新碰运气。

录制 Performance：先清空控制台，reload and profile，等待页面稳定，只点击一次“+1”，停止录制。标出 schedule 到 render、render 内 yield、commit 到 layout/passive effects 的区间。然后在 Profiler 中查看该次 commit 的 updater 与耗时。若 StrictMode 下看到额外 render 或 effect，按“开发检查重复”解释，不把次数直接等同生产工作量。

## 问题：调试器里为什么不是仓库里的 React 源码

应用执行的是 npm 包或 Vite 优化后的 JavaScript，不是直接执行 `/tmp/react-19.2-source` 里的 Flow 文件。即使函数名相同，浏览器 Sources 也可能显示 `node_modules/.vite/deps/react-dom_client.js`，而不是 `ReactDOMRoot.js`。React DevTools 又是一套跨上下文的观察系统：它通过全局 hook 读取 renderer 信息，再把数据送给独立前端，不等于浏览器自带的 Elements、Sources 或 Performance 面板。

因此调试前要回答三个问题：当前加载的是哪个版本、哪条构建渠道、哪一层映射？本文固定 React `v19.2.0`，对应提交 `ae74234e`。示例使用仓库已有的 [`../examples/CounterDemo.tsx`](../examples/CounterDemo.tsx)，把它挂到任意普通 Vite React 页面即可，不需要博客系统。

## 常见误区

- **DevTools 能显示组件，就说明 source map 正确。** Fiber 观察与源码映射是不同机制。
- **打开 build.sourcemap 就能断点 npm React 内部。** 开发依赖预构建有独立配置和缓存。
- **map 一定回到 Flow 原文件。** 官方发布 map 明确不覆盖 Closure 之前的全部变换。
- **Profiler 耗时等于用户等待时间。** 它主要测 React 工作，不包含完整网络与业务异步链。
- **StrictMode 双日志就是双提交。** 很多重复发生在 render/effect 检查阶段。
- **日志点能解决所有问题。** 它不暂停时无法检查中间对象和调用栈，应改用条件断点。

## 小挑战

<details>
<summary>挑战 1：为什么 React 官方 source map 仍可能落到生成的 bundle？</summary>

**验收标准**：能说明发布 map 只映射空白与符号重命名，不保证跨 Closure 回到仓库源码。

**参考答案**：官方发布的 map 服务于压缩后的 bundle 定位，不做跨 Closure 的还原；要回到仓库里的 Flow 源码，还需要构建时的原始映射与正确的源码版本。

</details>

<details>
<summary>挑战 2：一次点击后 DOM 变了但 Components 没更新，先查什么？</summary>

**验收标准**：能按「当前 commit → renderer 连接与 hook 事件 → bridge/filter」的顺序排查，而不是先改业务 setState。

**参考答案**：先确认是否发生了新的 commit、DevTools 是否连到对应 renderer 并收到 hook 事件，再检查 bridge 与过滤条件。DOM 变化本身不足以证明 Components 面板应当同步更新。

</details>

## 自测题（先自己想，再展开答案）

<details>
<summary>分别关闭业务源码 map 与依赖 map，比较 Sources 和 Components 面板。</summary>

**题目**：分别关闭业务源码 map 与依赖 map，比较 Sources 和 Components 面板。

**答案**：源码定位会退化，但 Fiber 面板仍可能正常，因为二者链路独立。

</details>


<details>
<summary>给 `dispatchSetStateInternal` 设置仅命中业务 root 调用栈的条件断点，记录一次普…</summary>

**题目**：给 `dispatchSetStateInternal` 设置仅命中业务 root 调用栈的条件断点，记录一次普通赋值和一次函数式更新的 action 类型。

**答案**：两者都创建 update；函数式 action 的求值时机与队列状态有关，不能一概说“立即执行”。

</details>


<details>
<summary>为什么 React 官方 map 仍可能落到生成 bundle？</summary>

**题目**：为什么 React 官方 map 仍可能落到生成 bundle？

**答案**：发布 map 只映射空白和符号重命名，不保证跨 Closure 回到仓库源码。

</details>


<details>
<summary>Performance Tracks 与 Profiler flamegraph 如何分工？</summary>

**题目**：Performance Tracks 与 Profiler flamegraph 如何分工？

**答案**：前者看阶段和时间线，后者看组件树与耗时构成，应结合 Network 等其他轨道。

</details>


<details>
<summary>DevTools 的 `hideConsoleLogsInStrictMode` 会阻止 effect 吗？</summary>

**题目**：DevTools 的 `hideConsoleLogsInStrictMode` 会阻止 effect 吗？

**答案**：不会，它只影响 console 显示。

</details>


<details>
<summary>一次点击后 DOM 已变但 Components 没更新，先查什么？</summary>

**题目**：一次点击后 DOM 已变但 Components 没更新，先查什么？

**答案**：先确认当前 commit、renderer 连接和 hook 事件，再查 bridge/filter，不应立即改业务 setState。

</details>

## 小结

- 浏览器执行的是 npm 包或 Vite 优化产物，不是仓库里的 Flow 源文件。
- source map 帮助找到代码，DevTools 帮助观察 React 状态；两条链路独立。
- Components/Profiler 消费 `onCommitFiberRoot` 提供的已提交 Fiber 信息与耗时数据。
- 调试前先固定版本、构建渠道与映射层，避免新旧预构建文件混用。

## 源码延伸阅读

- [DevTools 扩展 hook 注入](https://github.com/facebook/react/blob/v19.2.0/packages/react-devtools-extensions/src/contentScripts/installHook.js)
- [全局 hook 提交事件](https://github.com/facebook/react/blob/v19.2.0/packages/react-devtools-shared/src/hook.js)
- [Fiber backend](https://github.com/facebook/react/blob/v19.2.0/packages/react-devtools-shared/src/backend/fiber/renderer.js)
- [源码位置 symbolication](https://github.com/facebook/react/blob/v19.2.0/packages/react-devtools-shared/src/symbolicateSource.js)
- [性能轨道 hooks](https://github.com/facebook/react/blob/v19.2.0/packages/react-devtools-shared/src/backend/profilingHooks.js)
- [setState 入队](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberHooks.js)
- [官方 Rollup 构建](https://github.com/facebook/react/blob/v19.2.0/scripts/rollup/build.js)
- [Vite 依赖优化配置](https://vite.dev/config/dep-optimization-options)
- [Vite 构建配置](https://vite.dev/config/build-options)
