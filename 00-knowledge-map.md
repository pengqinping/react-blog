# React 完整知识点清单

这份清单把“要学什么”与“到哪里学”放在一起。勾选标准不是看过，而是能解释原理、独立写 demo、说出常见误区。版本基线为 React 19.2.0。

## 1. JavaScript 与浏览器基础

- [ ] 函数、闭包、`this`、原型与类的基本区别
- [ ] 数组/对象的不可变更新与浅比较
- [ ] Promise、`async/await`、thenable 与错误传播
- [ ] 事件循环、宏任务、微任务与浏览器绘制
- [ ] DOM 树、事件冒泡/捕获、默认行为与可访问性
- [ ] ES Module、npm、包版本与锁文件

对应文章：[状态、事件与表单](01-react-learning/04-state-events-forms.md)、[数据请求](01-react-learning/07-data-fetching.md)、[安全与维护](01-react-learning/16-security-maintenance.md)。

## 2. JSX、元素与组件

- [ ] JSX 是语法糖，不是字符串模板
- [ ] `jsx/jsxs/jsxDEV` 与自动 JSX runtime
- [ ] React Element 的 `type/key/props/$$typeof`
- [ ] Element 是描述，不是 DOM，也不是 Fiber
- [ ] 函数组件、类组件与组件生命周期迁移
- [ ] props 只读、`children`、插槽与组合
- [ ] Fragment、Portal、条件渲染与列表
- [ ] 稳定 key、节点身份与状态保留
- [ ] TypeScript props、事件、children、ref 类型
- [ ] `memo`、`PureComponent` 与 `lazy`

对应文章：[JSX 与 TypeScript](01-react-learning/02-jsx-typescript.md)、[组件与组合](01-react-learning/03-components-composition.md)、[高级模式](01-react-learning/14-advanced-patterns.md)。源码：[Element](02-react-source/01-element-jsx.md)、[协调](02-react-source/05-reconciliation.md)。

## 3. State、事件与表单

- [ ] `useState` 的初始值与惰性初始化
- [ ] state 快照与闭包
- [ ] 函数式更新与基于最新队列计算
- [ ] 事件批处理、多个状态更新与合并
- [ ] 受控/非受控输入、表单校验
- [ ] `useReducer`、action 与 reducer 纯函数
- [ ] 状态提升与状态归属
- [ ] Context 的适用边界与重渲染影响
- [ ] URL 状态、派生状态与服务端状态分层

对应文章：[状态、事件与表单](01-react-learning/04-state-events-forms.md)、[状态架构](01-react-learning/06-state-architecture.md)、[React 19 Actions](01-react-learning/13-react19-actions.md)。

## 4. Hooks 与副作用

- [ ] Rules of Hooks：只在组件或自定义 Hook 顶层调用
- [ ] Hook 顺序、Fiber `memoizedState` 链表
- [ ] `useEffect`、依赖数组与清理函数
- [ ] 陈旧闭包与最新值问题
- [ ] `useLayoutEffect` 与 DOM 测量
- [ ] `useEffectEvent`：Effect 中的非响应式事件逻辑
- [ ] `useRef`、DOM ref、回调 ref 与 ref 清理
- [ ] React 19 ref as prop 与 `forwardRef` 兼容路径
- [ ] `useMemo`、`useCallback` 的成本与边界
- [ ] `useId`、SSR 身份与可访问性关联
- [ ] `useInsertionEffect` 与 CSS-in-JS 注入
- [ ] `useSyncExternalStore` 与稳定快照
- [ ] 自定义 Hook 的抽象标准、依赖设计与测试

对应文章：[Hooks 深入](01-react-learning/05-hooks-deeply.md)、[高级模式](01-react-learning/14-advanced-patterns.md)、[自定义 Hook](01-react-learning/15-custom-hooks.md)。源码：[Hooks 与状态队列](02-react-source/06-hooks-state.md)、[副作用与提交](02-react-source/07-effects-commit.md)。

## 5. 渲染、协调与提交

- [ ] render 与 commit 的职责分离
- [ ] render 必须纯净，可重试、可重复执行
- [ ] `StrictMode` 的开发期重复检查
- [ ] Element 树到 Fiber 树的转换
- [ ] Fiber 的 `tag/flags/lanes/memoizedState/updateQueue`
- [ ] `child/sibling/return` 三指针遍历
- [ ] current 与 workInProgress 双缓存
- [ ] `beginWork`、`completeWork` 与 effect 标记
- [ ] bailout 与子树复用条件
- [ ] 单节点/多节点协调、稳定 key、删除与放置
- [ ] mutation、layout、passive 三阶段提交
- [ ] ref 挂载、Effect 创建与清理顺序

对应源码：[更新入口](02-react-source/02-update-entry.md)、[Fiber](02-react-source/03-fiber-tree.md)、[工作循环](02-react-source/04-work-loop.md)、[协调](02-react-source/05-reconciliation.md)、[提交](02-react-source/07-effects-commit.md)。

## 6. 异步、Suspense 与错误恢复

- [ ] 请求的 pending/success/error 状态建模
- [ ] 过期响应、竞态、取消与清理
- [ ] 稳定 Promise 与请求缓存
- [ ] `use(Promise)` 与 thenable
- [ ] Suspense boundary、fallback 与重试
- [ ] ErrorBoundary 的捕获范围与恢复
- [ ] 旧界面保留与避免闪烁
- [ ] 加载态、空态、错误态的 UX 设计
- [ ] 客户端状态与服务端缓存分离

对应文章：[数据请求](01-react-learning/07-data-fetching.md)、[高级模式](01-react-learning/14-advanced-patterns.md)。源码：[Suspense 与 Transition](02-react-source/10-suspense-transition.md)。实验：[AsyncUsersDemo](examples/AsyncUsersDemo.tsx)、[SuspenseLabDemo](examples/SuspenseLabDemo.tsx)。

## 7. React 19 Actions 与表单增强

- [ ] `<form action={fn}>` 与提交顺序
- [ ] `useActionState` 的状态、错误与 pending
- [ ] `useFormStatus` 的嵌套表单上下文
- [ ] `useOptimistic` 的乐观更新与回滚
- [ ] Action 与普通异步事件处理的区别
- [ ] 自动重置、受控输入与默认值
- [ ] `useEffectEvent` 在 Actions/Effect 中的定位

对应文章：[React 19 Actions](01-react-learning/13-react19-actions.md)。

## 8. 并发、调度与性能

- [ ] 浏览器主线程、长任务与输入响应
- [ ] `startTransition` 与非紧急更新
- [ ] `useTransition` 的 `isPending`
- [ ] `useDeferredValue` 与后台结果
- [ ] `Activity` visible/hidden、状态保持与 Effect 卸载
- [ ] Lane 位掩码、优先级与 entangled lanes
- [ ] Scheduler 优先级队列、`shouldYield`、`MessageChannel`
- [ ] 可中断 render、抢占与恢复
- [ ] React DevTools Profiler
- [ ] Chrome Performance 与 React 19.2 Performance Tracks
- [ ] `memo`、稳定 props、Context 穿透
- [ ] 虚拟列表、分页、代码分割与懒加载
- [ ] 性能基线、预算与回归验证

对应文章：[性能优化](01-react-learning/09-performance.md)、[并发 React](01-react-learning/10-concurrent-react.md)。源码：[Lane 与 Scheduler](02-react-source/09-lanes-scheduler.md)、[DevTools 调试](02-react-source/12-devtools-debugging.md)。

## 9. 路由、状态库与项目架构

- [ ] SPA 路由、嵌套布局与动态参数
- [ ] 懒加载路由、加载态、404 与错误边界
- [ ] URL 作为可分享状态
- [ ] 按功能组织模块与依赖方向
- [ ] 局部状态、Context、外部 store 与请求缓存
- [ ] 服务端状态与客户端交互状态分离
- [ ] CSS 方案、测试库、路由库与数据库选型
- [ ] 大型项目中的组件边界与接口设计

对应文章：[路由与项目组织](01-react-learning/08-routing-project.md)、[状态架构](01-react-learning/06-state-architecture.md)、[生态与边界](01-react-learning/17-ecosystem-boundaries.md)。

## 10. 测试、可访问性与质量

- [ ] Testing Library 的“用户如何操作”思路
- [ ] 角色查询、文本查询与测试优先级
- [ ] 用户事件、异步等待与 mock 边界
- [ ] 组件测试、集成测试与端到端测试
- [ ] label、键盘操作、焦点、语义与 `aria-live`
- [ ] 严格模式下的重复 Effect 与资源清理
- [ ] TypeScript、ESLint、测试与生产构建闭环
- [ ] 错误监控、日志、性能预算与发布检查

对应文章：[测试与质量](01-react-learning/11-testing-quality.md)、[安全与维护](01-react-learning/16-security-maintenance.md)。

## 11. 安全、SSR 与平台边界

- [ ] JSX 转义与 `dangerouslySetInnerHTML` 风险
- [ ] `javascript:` URL、属性注入与不可信内容
- [ ] CSRF、认证与 Actions 的服务端校验
- [ ] SSR HTML、流式输出与 hydration
- [ ] hydration mismatch 与 `useId` 一致性
- [ ] RSC payload、Server/Client Component 边界
- [ ] `cache/cacheSignal` 的 RSC 请求生命周期
- [ ] Fizz 与 Flight 不是普通 Reconciler 阶段
- [ ] DOM、React Native、ART 与测试 renderer
- [ ] 构建期 fork 与 host config
- [ ] React Compiler、View Transitions 等能力的成熟度

对应文章：[安全与维护](01-react-learning/16-security-maintenance.md)、[生态与边界](01-react-learning/17-ecosystem-boundaries.md)。源码：[SSR 与 RSC](02-react-source/11-ssr-rsc.md)、[构建与 Renderer](02-react-source/13-build-renderer-boundaries.md)。

## 12. 核心 API 速查

### 组件与元素

| API | 用途 | 关键提醒 |
| --- | --- | --- |
| `createElement` | 创建元素描述 | 现代代码通常直接写 JSX |
| `isValidElement` | 检查元素对象 | 不是检查组件是否可渲染 |
| `cloneElement` | 克隆并覆盖 props | 容易隐藏数据流，谨慎使用 |
| `Fragment` | 无额外 DOM 节点的分组 | 列表 Fragment 也需要稳定 key |
| `Component` / `PureComponent` | 类组件与浅比较 | 新代码优先函数组件与 Hooks |
| `memo` | 跳过 props 未变化时的渲染 | 比较本身有成本，不保证全部复用 |
| `lazy` | 动态加载组件 | 与 Suspense 和错误边界配合 |
| `forwardRef` | 旧式 ref 转发 | React 19 新组件优先 ref as prop |
| `Suspense` | 声明加载边界 | 不捕获普通错误，Promise reject 交给 ErrorBoundary |
| `Activity` | 控制 visible/hidden 活动 | hidden 卸载 Effect 并延迟更新，同时保留状态 |
| `StrictMode` | 开发期严格检查 | 不是生产环境额外执行开关 |

### Hooks

| API | 用途 | 关键提醒 |
| --- | --- | --- |
| `useState` | 局部状态 | setState 不修改当前渲染变量 |
| `useReducer` | 显式状态转移 | reducer 必须纯净 |
| `useContext` | 读取 Context | Provider 值变化会影响消费者 |
| `useRef` | 保存可变引用 | 读 ref 不应作为渲染输出依据 |
| `useEffect` | 与外部系统同步 | 依赖完整，返回清理函数 |
| `useLayoutEffect` | DOM 更新后同步测量 | 可能阻塞绘制，避免滥用 |
| `useEffectEvent` | Effect 中的非响应式事件逻辑 | 不加入依赖数组，不能隐藏真实依赖 |
| `useInsertionEffect` | DOM 注入前插入样式 | 仅 CSS-in-JS 等特定场景 |
| `useMemo` | 缓存计算结果 | 输入稳定且计算昂贵时才有价值 |
| `useCallback` | 缓存函数身份 | 配合 memo 或稳定依赖使用 |
| `useId` | 稳定可访问性 id | 不是列表 key 或业务主键 |
| `useSyncExternalStore` | 订阅外部 store | snapshot 必须稳定且一致 |
| `useTransition` | 非紧急更新与 pending | 不把同步 DOM 写入 transition |
| `useDeferredValue` | 延迟派生的展示值 | 不缓存 Promise，也不替代请求层 |
| `use` | 在渲染中读取 promise/context | Promise 需稳定，不能条件调用 |
| `useActionState` | Action 状态与错误 | 与 form action 配合 |
| `useFormStatus` | 读取嵌套表单状态 | 必须位于对应 form 的子组件 |
| `useOptimistic` | 乐观 UI | 异步结束后需协调真实状态 |
| `cache` | RSC 请求记忆化 | 不是浏览器通用 HTTP 缓存 |
| `cacheSignal` | 观察 RSC cache 生命周期 | 仅 RSC，配合 `cache` 使用 |

### React DOM 与 Server

| API | 用途 | 关键提醒 |
| --- | --- | --- |
| `createRoot` | 创建客户端根 | 不再使用旧 `ReactDOM.render` 风格 |
| `hydrateRoot` | 水合服务端 HTML | 初始结构需尽量一致 |
| `createPortal` | 渲染到其他 DOM 容器 | 事件仍沿 React 树冒泡 |
| `flushSync` | 强制同步刷新 | 会损害并发性，慎用 |
| `renderToPipeableStream` | Node 流式 SSR | Node 环境优先 Node Streams |
| `renderToReadableStream` | Web Streams SSR | 注意运行环境与压缩策略 |
| `prerender` / `resume` | 预渲染与恢复 | React 19.2 SSR 能力，依赖服务端集成 |

## 13. 自测标准

能独立回答以下问题，才算完成本合集的主线学习：

1. 为什么 `setState` 后当前函数里的变量没有立刻变化？
2. 为什么 Effect 依赖不能随意省略？`useEffectEvent` 解决的是什么问题？
3. 什么时候应该提升状态，什么时候应该使用 Context？
4. 为什么 key 影响状态，而随机 key 会造成频繁重建？
5. render 为什么可以中断，commit 为什么强调同步一致性？
6. `startTransition` 怎样改善输入响应？它不能优化什么？
7. Suspense 如何处理 Promise？Promise 拒绝又由谁处理？
8. Lane 与 Scheduler 的职责有什么不同？
9. SSR 和 RSC 分别解决什么问题？为什么不能混为一谈？
10. 如何用一次真实性能报告证明优化有效，而不是凭感觉加 `memo`？

学习路线入口：[01-react-learning/README.md](01-react-learning/README.md)。源码路线入口：[02-react-source/README.md](02-react-source/README.md)。
