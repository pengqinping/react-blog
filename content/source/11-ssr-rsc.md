---
title: "SSR、Streaming 与 RSC 边界"
slug: "11-ssr-rsc"
order: 11
level: 高级
summary: "区分 Fizz 的 HTML/streaming 目标与 Flight 的 RSC 模型载荷目标。"
---

## 你会学到

- 区分 Fizz 的 HTML/streaming 目标与 Flight 的 RSC 模型载荷目标。
- 解释 shell ready 与 all ready、boundary/segment 指令的关系。
- 读懂 Client Reference 从服务端到 client manifest 与 module row 的路径。
- 避免把 RSC 当成 Reconciler 里的一个开关或普通 Hook。

## 先看现象：同样的组件，服务端却吐出两种完全不同的协议

对同一棵组件树，SSR 响应里出现 `<!--$?-->`、`$RC(...)`、`$RS(...)` 这类 HTML 注释与指令；RSC 响应里则是一行行 row、模块引用与 props。两者都在服务端执行，却不是同一套系统。

### 从问题切入：SSR 与 RSC 都在服务端运行，为什么是两套系统

SSR 要生成 HTML，并让浏览器中的 React 复用已有 DOM；RSC 要生成一种可跨网络解析的 React 模型载荷，其中 Server Component 被求值，Client Component 以模块引用保留。它们可以组合，但协议、入口与责任不同。

React 19.2 中，DOM SSR/streaming 由 Fizz 实现，核心在 `react-server/src/ReactFizzServer.js` 与 DOM host config；RSC 由 Flight 实现，核心在 `ReactFlightServer.js` 与 `react-client/src/ReactFlightClient.js`。RSC 不是 Reconciler 内置的普通 Hook，也不是在现有组件里加一个开关就自动获得。它依赖编译期指令、服务端/客户端条件导出、bundler manifest 与运行时 stream 解析。

本章先建立 Fizz 的 shell—boundary—segment—hydration 链，再建立 Flight 的 model—row—module 链，最后明确二者的边界和工具要求。

## 静态架构图

```text
SSR / Fizz
renderToPipeableStream / renderToReadableStream
  -> createRequest -> startWork -> performWork
  -> renderSuspenseBoundary
       fallback segment + content segment
  -> flushCompletedQueues
       root + boundary comments + completion instructions
  -> 浏览器增量解析 HTML
  -> hydrateRoot
       tryToClaimNextHydratableInstance / Text / Suspense
       mismatch -> client render 恢复

RSC / Flight
Server Component tree
  -> createRequest(model, clientManifest)
  -> renderElement / renderModelDestructive
       Server Function 求值
       Client Reference 序列化为模块元数据
       Promise / Lazy / 对象 -> row/chunk
  -> startFlowing
  -> createFromReadableStream / createFromFetch
  -> processBinaryChunk -> processFullStringRow
  -> resolveModule / resolveModel -> React element tree
```

Fizz 的“streaming”是把 HTML 与替换指令按完成顺序发给浏览器；Flight 的“streaming”是把带 id/tag 的模型 chunk 按依赖完成顺序发给客户端。二者都可能使用 Suspense，但 chunk 格式并不相同。

## 真实源码函数表

Fizz 走 `ReactFizzServer` + DOM host config；Flight 走 `ReactFlightServer` + `ReactFlightClient`。不要把它们画成 `commitRoot` 前后的普通分支。

| 函数 | 所在文件 | 责任 |
| --- | --- | --- |
| `renderToPipeableStream` | `packages/react-dom/src/server/ReactDOMFizzServerNode.js` | Node 入口，创建 request、startWork、连接 Writable |
| `renderToReadableStream` | 同上 | Web Streams 入口，shell ready 后返回 ReadableStream |
| `createRequest / performWork` | `packages/react-server/src/ReactFizzServer.js` | 管理 render tasks、retry pinged tasks、flush completed queues |
| `renderSuspenseBoundary` | 同上 | 为 fallback/content 建 segment，同步尝试 content，挂起则稍后重试 |
| `flushCompletedQueues` | 同上 | 按 root、client-rendered、completed、partial boundary 顺序输出 |
| `writeStartPendingSuspenseBoundary` | `packages/react-dom-bindings/src/server/ReactFizzConfigDOM.js` | 输出带 boundary id 的占位标记 |
| `writeCompletedSegmentInstruction` | 同上 | 输出把延迟 segment 插入占位位置的指令 |
| `writeCompletedBoundaryInstruction` | 同上 | 输出替换整个 boundary 的完成指令 |
| `tryToClaimNextHydratableInstance` | `packages/react-reconciler/src/ReactFiberHydrationContext.js` | 校验并认领服务端 DOM 节点 |
| `retrySuspenseComponentWithoutHydrating` | `packages/react-reconciler/src/ReactFiberBeginWork.js` | hydration mismatch 后恢复客户端渲染 |
| `createRequest` | `packages/react-server/src/ReactFlightServer.js` | 用 model 与 client manifest 创建 Flight request |
| `renderElement / renderModelDestructive` | 同上 | 求值 Server Component，递归序列化 Client 模型 |
| `serializeThenable / emitModelChunk` | 同上 | 将 Promise 与模型输出成 id:JSON row |
| `createFromReadableStream` | `packages/react-server-dom-webpack/src/client/ReactFlightDOMClientBrowser.js` | 读取 Web Stream 并返回 root thenable |
| `processFullStringRow / resolveModule` | `packages/react-client/src/ReactFlightClient.js` | 按 row tag 初始化 model、module、error、stream 等 chunk |
| `resolveClientReferenceMetadata` | `packages/react-server-dom-webpack/src/server/ReactFlightServerConfigWebpackBundler.js` | 用 client manifest 解析模块 id、chunks 与导出名 |

## 精选短代码与调用链

三类写入指令分别对应 pending boundary、完成的 boundary 与完成的 segment；记住 shell ready 不等于 all ready。

Fizz 的 Node 入口不是把整棵树先转成字符串再返回。`renderToPipeableStream` 创建 request、调用 `startWork`，返回带 `pipe` 与 `abort` 的对象；`pipe` 设置 destination，处理 drain/error/close。`renderToReadableStream` 则在 `onShellReady` 时创建 Web ReadableStream，并通过 pull 启动 `startFlowing`。shell ready 不等于 all ready。

`renderSuspenseBoundary` 为每个边界创建 fallback segment 与 content segment。普通 render 先同步尝试 content：成功就省略 fallback；挂起或错误时才安排 fallback，并保留 content task 等待 ping。prerender 路径相反，会先渲染 fallback，再异步渲染 content。不要把 prerender 与面向实时请求的 streaming 混成同一顺序。

Fizz 的输出由 DOM host config 完成：

```js
writeStartPendingSuspenseBoundary(...); // <!--$?-->
writeCompletedBoundaryInstruction(...); // $RC(...)
writeCompletedSegmentInstruction(...);  // $RS(...)
```

这里注释只示意类别，真实函数还可能使用 script 格式、external runtime 或 data 格式。`flushCompletedQueues` 的优先顺序很有意义：先 root，再已输出的 client-rendered boundaries，再完整完成的 boundaries，最后 partial boundaries；destination 返回 false 时保留未完成项，等待 drain。

Flight 的基本 row 由 `emitModelChunk` 形成：

```js
const row = id.toString(16) + ':' + json + '\n';
```

id 是十六进制 chunk 标识，冒号后是 JSON 或带 tag 的内容。`renderElement` 对普通函数且不是 Client Reference 的情况调用 `renderFunctionComponent`，这表示 Server Component 求值；Client Reference 最终走 `renderClientElement`，以 element 数组中的模块引用交给客户端解析。ref 在 Server Component 路径会被拒绝。

Promise 通过 `serializeThenable` 分配 task id；pending 时先发引用，fulfilled 后重试并输出结果 row，rejected 则输出 error chunk。大对象可能 outline/defer，客户端可用 `$L...` lazy 引用或普通 id 引用。`processFullStringRow` 用 `I` 初始化 module、`H` 处理 hint、`E` 处理 error、`R/r` 开始 stream、`C` 停止 stream，其余默认按 JSON model 解析。

## Mermaid 流程图

```mermaid
flowchart TD
  A[服务端 React tree] --> B{目标是 HTML 还是 RSC model}
  B -->|HTML| C[Fizz createRequest/startWork]
  C --> D[同步 shell + Suspense segments]
  D --> E[flush root 与可完成 boundaries]
  E --> F[浏览器增量获得 HTML]
  F --> G[hydrateRoot 认领 DOM]
  G --> H{结构/属性匹配}
  H -->|是| I[挂事件并继续水合]
  H -->|否| J[恢复 client render]
  B -->|RSC model| K[Flight createRequest + clientManifest]
  K --> L[render Server Components]
  L --> M[Client Reference -> module metadata]
  M --> N[emitModelChunk / Promise rows]
  N --> O[createFromReadableStream]
  O --> P[processFullStringRow]
  P --> Q[resolveModule + resolveModel]
  Q --> R[客户端 React tree]
```

hydration mismatch 不是“React 把整页重新渲染”的唯一策略；`throwOnHydrationMismatch` 抛出内部控制流，边界可以 `retrySuspenseComponentWithoutHydrating` 转为客户端渲染。源码注释把它视为 recoverable error，说明 UI 可能仍正确，但服务端复用的性能收益已经损失。

Fizz 的 request 还管理 abortableTasks、pingedTasks、completedBoundaries、partialBoundaries 等集合。Promise 完成后并不是直接调用用户 render，而是 ping task、进入 performWork，再决定哪些 segment 可 flush。`flushCompletedQueues` 写满一个 item 后会等待 destination drain，避免无节制堆积。这个背压视角说明 streaming 不是“把结果数组一次性 join”，而是生产者与可写流之间的持续协作。

hydration 与 streaming 也要分开计时。HTML 可以先到达并显示 fallback，边界内容稍后通过 completion instruction 补齐；React 脚本加载后开始水合，遇到尚未完成的边界会按 dehydrated Suspense 状态等待或安排工作。因此“浏览器看见内容”“React 认领 DOM”“组件开始交互”可能不是同一时刻。性能分析应分别记录 HTML 到达、脚本执行、水合与交互就绪，而不是只用一个 load 事件概括。

## 调试验证方法

Fizz 从 `startWork` 入手：它用 microtask 执行 `performWork`，另用 scheduleWork 做状态转换与 early preloads。`performWork` 重试 pingedTasks，随后 `flushCompletedQueues`。`flushCompletedQueues` 在 pendingRootTasks 非零时不输出 root；shell 完成后写 root，再处理边界队列。这个顺序解释了为什么 onShellReady 可以早于所有 Suspense 内容完成。

接着读 `ReactFizzConfigDOM.js` 的 boundary 与 segment instruction。pending boundary 需要 id；完成 boundary 与完成 segment 使用不同指令：前者替换整个边界，后者把内容放进指定 segment placeholder。源码还会记录已发送哪些 instruction 函数，首次发送完整实现，后续复用。调试网络响应时应搜索注释与 `$RC/$RS` 等类别，而不是假设内容一定以单个 script 到达。

hydration 读 `ReactFiberHydrationContext.js` 的 `tryToClaimNextHydratableInstance`、`tryToClaimNextHydratableTextInstance`、`claimNextHydratableSuspenseInstance`。它们沿 server DOM 游标认领节点并校验类型、props 或文本；不匹配时调用 `throwOnHydrationMismatch`。`mountDehydratedSuspenseComponent` 对已显示正确内容的边界安排 OffscreenLane，对需要客户端渲染的 fallback 安排 Default/DefaultHydrationLane。水合不是一次性开关，而是有 Lane 与边界状态的过程。

Flight 从 `createRequest` 与 `startWork` 开始，进入 `renderModelDestructive`。重点检查 element、Client Reference、thenable、plain object 与 array 分支。Server Component 在服务端执行；Client Component 不把函数源码发送给客户端，而是通过 bundler 元数据引用模块。Map、Set、Date、BigInt、typed array、stream 等有专门编码；普通 class 或带方法对象会被拒绝。

webpack 配置的 `resolveClientReferenceMetadata` 用 `$$id` 查 `ClientManifest`，得到 module id、chunks 与 export name，并处理 async module。找不到模块会抛出 “Could not find the module ... in the React Client Manifest”。客户端 `resolveModule` 再通过 bundler 的 `resolveClientReference`、preload 与 chunk 等待机制取得真实模块。缺 manifest、版本错配或条件导出错误都会在这里暴露，而不是靠 Reconciler 自动修复。

## 配套实验操作：Fizz 与 Flight 分开验证

先预测 streaming 响应里 root、pending boundary、completed boundary/segment 的出现顺序，再用 curl 保存一次响应逐项标注。

本页系列没有独立 demo，使用两个最小工程，避免把协议混在一起。SSR 实验用 Node 服务调用 `renderToPipeableStream`，页面包含一个延迟 Promise 支撑的 Suspense 子树。用 curl 持续读取响应，记录 root HTML 何时到达、fallback 与 boundary 注释何时到达、完成指令何时替换；浏览器打开后再用 DevTools 查看 hydration。比较没有 Suspense 边界与有边界时的首字节时间。

Flight 实验需要真正支持 RSC 的 bundler/框架，而不是把 `react-server-dom-webpack/client` 塞进普通 Vite SPA。用一个支持 React Server Components 的框架模板，创建 Server Component 与 `'use client'` 子组件，查看构建产物中的 server/client 条件导出与 client manifest。再延迟 Server Component 的数据，观察 Flight stream 的 model row 是否在 Promise 完成后追加。不要手写 row 当作生产协议。

## 配套实验操作：Fizz 与 Flight 分开验证

本页系列没有独立 demo，使用两个最小工程，避免把协议混在一起。SSR 实验用 Node 服务调用 `renderToPipeableStream`，页面包含一个延迟 Promise 支撑的 Suspense 子树。用 curl 持续读取响应，记录 root HTML 何时到达、fallback 与 boundary 注释何时到达、完成指令何时替换；浏览器打开后再用 DevTools 查看 hydration。比较没有 Suspense 边界与有边界时的首字节时间。

Flight 实验需要真正支持 RSC 的 bundler/框架，而不是把 `react-server-dom-webpack/client` 塞进普通 Vite SPA。用一个支持 React Server Components 的框架模板，创建 Server Component 与 `'use client'` 子组件，查看构建产物中的 server/client 条件导出与 client manifest。再延迟 Server Component 的数据，观察 Flight stream 的 model row 是否在 Promise 完成后追加。不要手写 row 当作生产协议。

## 常见误解

Flight 的 row 例子只能帮助理解结构，不应被当作稳定手工协议。`emitModelChunk` 输出普通 JSON row，但 module、error、hint、stream 等使用 tag；大文本、二进制与 lazy/outlined 对象还有专门路径。客户端 `processBinaryChunk` 维护 `_rowState/_rowID/_rowTag/_rowLength`，说明网络 chunk 与逻辑 row 不保证一一对应。一个 TCP/Web Stream chunk 可以包含多个 row，一个 row 也可能跨多个 chunk。手工按换行 split 再 JSON.parse 会漏掉长度前缀与二进制情况。

RSC 的指令同样需要区分编译期与运行时。`'use client'` 标记模块边界，`'use server'` 标记 Server Function 来源；它们不是 Reconciler 在 render 中检查的普通 props。bundler 必须生成正确的 Client Reference、Server Reference 与条件导出，运行时才能把模块元数据解析为真实函数。若同一文件错误地同时引入服务端专用依赖与客户端状态 API，问题通常在模块图构建阶段暴露，而不是靠 Suspense 修复。

Fizz 与 Flight 组合时也要保持层次清楚：Flight 可以先产出 RSC model，框架再将其用于 SSR；也可以让 Client Component 在浏览器渲染。服务端 HTML 与 RSC payload 是两条相关但不同的数据路径，可能有各自的缓存、错误与取消策略。不要把 Fizz 的 `$RC/$RS` 指令误认为 Flight row，也不要把 Flight 的 module row 当作 HTML script 插入页面。

**误解一：RSC 是 Reconciler 内置普通 API。** 它是独立 Flight 协议与编译/模块边界，Server Component 在服务端求值，Client Reference 由 bundler 解析。

**误解二：SSR 等于 RSC。** Fizz 输出 HTML 与 completion instructions；Flight 输出模型 row/chunk。二者可组合，但不能互换。

**误解三：Server Component 只是渲染更快的组件。** 它改变代码执行位置、依赖与 bundle 边界；是否更快取决于数据访问、缓存与网络，不是组件类型保证。

**误解四：hydrateRoot 会重新创建全部 DOM。** 匹配时 React 认领已有节点并绑定行为；mismatch 时相关子树可能转为客户端渲染。

**误解五：onShellReady 表示所有数据完成。** 它只表示 shell 可发送；allReady 与 Suspense 内容完成是另一状态。

**误解六：Flight payload 可以直接 JSON.parse 整个响应。** 它是按 id/tag 分行的流协议，可能包含二进制、module、error、promise/lazy 引用，必须用配套 client 解析。

**误解七：Server Component 可以把任意函数或 ref 传给 Client Component。** ref 在 Server Component 路径被拒绝；普通函数也不能作为可序列化值，Server Action 是专门的 reference 机制。

## 小挑战

<details>
<summary>挑战 1：SSR 与 RSC 都在服务端运行，为什么不能合成一套？</summary>

**验收标准**：能说明 Fizz 产出可复用 HTML 并配合水合，Flight 产出可跨网络解析的 React 模型，其中 Client Component 保留为模块引用。

**参考答案**：目标不同：Fizz 生成 HTML 与流式指令，让浏览器复用已有 DOM；Flight 序列化组件模型，Server Component 被求值、Client Component 以模块引用保留，并由客户端运行时重建。协议与生命周期因此不同。

</details>

<details>
<summary>挑战 2：Suspense 子树出错和 shell 本身出错，结果一样吗？</summary>

**验收标准**：能区分 recoverable error 的 client render instruction 与 shell 失败的 `onShellError`，并知道 abort 不等于直接关闭 destination。

**参考答案**：不一样。子树失败可发送 client render instruction 让浏览器接管；shell 失败触发 `onShellError`。`abort` 会让 request 进入 aborting，按未完成任务的 chunk 规则收尾后再按宿主配置关闭连接。

</details>

## 自测题（先自己想，再展开答案）

观察 Fizz 响应时，还应区分 recoverable error 与 fatal error。某个 Suspense 子树失败可以发送 client render instruction，让浏览器接管；shell 本身失败则触发 onShellError，Node pipeable 与 Web readable 的公开返回行为不同。`abort` 也不是简单关闭 destination：request 会进入 aborting，未完成任务产生 halt/error/abort chunk，已 flowing 的流再按宿主配置关闭。调试取消行为时要同时看服务端 request 与客户端连接。

练习 Flight 阅读时，可从一个简单 Client Component 开始，确认 element 数组、module metadata 与 props 如何出现在不同 row；再增加 Promise 与 outlined 大对象，观察 lazy id 何时补齐。不要直接复用内部 `$` 编码写业务组件，这些细节只用于理解协议。生产接口始终是框架提供的 render/createFrom 入口，以及 bundler 生成的模块映射。

练习：用 curl 保存一次 Fizz streaming 响应，标出 root、pending boundary、completed boundary/segment 指令出现顺序；再在浏览器中制造一个 hydration mismatch，观察相关子树如何恢复。另用一个 RSC 框架模板，追踪 Client Reference 从 Server Component 到 client manifest、module row、客户端 preload 的路径，画出代码执行边界。

<details>
<summary>Fizz 的 shell 与 boundary 完成指令有何区别？</summary>

**题目**：Fizz 的 shell 与 boundary 完成指令有何区别？

**答案**：shell/root 让初始文档可发送；boundary/segment 指令在占位后追加或替换延迟内容，支持增量解析。

</details>


<details>
<summary>为什么 hydration mismatch 不直接等于白屏？</summary>

**题目**：为什么 hydration mismatch 不直接等于白屏？

**答案**：源码把它作为 recoverable error，相关边界可转为客户端 render 恢复 UI。

</details>


<details>
<summary>Flight 的 `I` row 为什么需要 bundler config？</summary>

**题目**：Flight 的 `I` row 为什么需要 bundler config？

**答案**：它包含 Client Reference 元数据，客户端必须按 manifest/module loader 解析并预加载真实模块。

</details>


<details>
<summary>Promise 在 Flight 中为什么先发送 id 引用？</summary>

**题目**：Promise 在 Flight 中为什么先发送 id 引用？

**答案**：pending 结果尚不可用，先建立可追踪 chunk；fulfilled/rejected 后再输出 model/error row。

</details>


<details>
<summary>普通 Vite SPA 为什么不能只靠 import RSC client 包获得 RSC？</summary>

**题目**：普通 Vite SPA 为什么不能只靠 import RSC client 包获得 RSC？

**答案**：还缺 Server Component 编译求值、server/client 条件导出、manifest 与服务端请求协议，运行时 client 包只负责解析。

</details>

## 小结

- Fizz 负责 DOM SSR/streaming，Flight 负责 RSC 模型载荷；两者可组合但不是同一协议。
- Fizz 的 segment 与 boundary 指令支持增量发送；shell ready 只代表初始文档可发送。
- Flight 的 row 携带模型、模块引用与延迟解析的 lazy 引用，依赖 bundler manifest。
- RSC 不是 Reconciler 内置 Hook，也不是在现有组件上加一个开关。

## 延伸源码

Fizz 从 [ReactDOMFizzServerNode.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom/src/server/ReactDOMFizzServerNode.js) 的 `renderToPipeableStream/renderToReadableStream` 进入 [ReactFizzServer.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-server/src/ReactFizzServer.js) 的 `createRequest`、`renderSuspenseBoundary`、`performWork`、`flushCompletedQueues`；输出格式读 [ReactFizzConfigDOM.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-dom-bindings/src/server/ReactFizzConfigDOM.js)，水合读 [ReactFiberHydrationContext.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberHydrationContext.js)。

Flight 从 [ReactFlightServer.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-server/src/ReactFlightServer.js) 的 `renderElement`、`renderModelDestructive`、`serializeThenable`、`emitModelChunk` 进入 [ReactFlightClient.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-client/src/ReactFlightClient.js) 的 `processFullStringRow`、`resolveModule`、`parseModelString`。bundler 边界读 [ReactFlightServerConfigWebpackBundler.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-server-dom-webpack/src/server/ReactFlightServerConfigWebpackBundler.js)，web entry 读 [ReactFlightDOMServerNode.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-server-dom-webpack/src/server/ReactFlightDOMServerNode.js) 与 [ReactFlightDOMClientBrowser.js](https://github.com/facebook/react/blob/v19.2.0/packages/react-server-dom-webpack/src/client/ReactFlightDOMClientBrowser.js)。

继续追踪时，把 Fizz request 与 Flight request 的状态字段并排比较：它们都有任务、flush 与 abort 概念，但输出格式和模块边界不同。能解释同一次框架请求如何生成 HTML 与 RSC 两种流，才算真正把 SSR 与 RSC 的分工落实到调用链，而不是停留在 API 名称对比。
