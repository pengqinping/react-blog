# React 交互 Demo 使用说明

这是一个**最小可运行的 React 19.2 + TypeScript + Vite 实验工程**，不是博客系统。14 个 TSX 组件通过统一入口切换，不需要路由、UI 库或后端服务。

## 一键运行

需要 Node.js 20.19+ 或 22.12+。

```bash
cd examples
npm install
npm run dev
```

打开终端显示的地址，默认是 `http://localhost:5173`。左侧切换实验，地址栏使用 `#counter`、`#fiber-tree` 等 hash，可直接刷新或分享某个实验。

其他命令：

```bash
npm run typecheck  # TypeScript 严格检查
npm run build      # 类型检查并生成 dist/
npm run preview    # 预览生产构建
```

## 移植到其他项目

每个 Demo 仍然是独立组件，只依赖 `react`，个别组件依赖 `react-dom`。把需要的 `.tsx` 文件复制到你的项目，再导入并渲染即可。

```tsx
import { CounterDemo } from './CounterDemo';

export default function App() {
  return <CounterDemo />;
}
```

版本说明：`Activity`、`useEffectEvent` 和 `use(Promise)` 示例需要 React 19.2。不要把高版本实验直接复制到 React 18 项目。

## 学习实验

| 文件 | 主题 | 类型 | 观察重点 |
| --- | --- | --- | --- |
| [CounterDemo.tsx](CounterDemo.tsx) | 状态快照与批处理 | 真实 React | 函数式更新、当前渲染闭包 |
| [ProfileFormDemo.tsx](ProfileFormDemo.tsx) | 受控表单与校验 | 真实 React | 输入状态、提交快照、错误提示 |
| [HookLabDemo.tsx](HookLabDemo.tsx) | Effect 与 Effect Event | 真实 React | 响应式依赖、最新值、连接重试 |
| [ContextCartDemo.tsx](ContextCartDemo.tsx) | Context 与派生状态 | 真实 React | 跨层共享、合计与优惠计算 |
| [AsyncUsersDemo.tsx](AsyncUsersDemo.tsx) | 请求竞态与取消 | 真实 React | 过期响应、AbortController、错误恢复 |
| [PerformanceDemo.tsx](PerformanceDemo.tsx) | memo 与渲染计数 | 真实 React | 比较成本、Profiler 配合、长列表 |
| [ConcurrentSearchDemo.tsx](ConcurrentSearchDemo.tsx) | 并发更新与 Activity | 真实 React | 紧急输入、非紧急筛选、状态保持 |

## 源码实验

| 文件 | 主题 | 类型 | 观察重点 |
| --- | --- | --- | --- |
| [SourceLabDemo.tsx](SourceLabDemo.tsx) | JSX Element 结构 | 简化模型 | `type`、`key`、`props`、`$$typeof` |
| [StateQueueDemo.tsx](StateQueueDemo.tsx) | Hook 更新队列 | 简化模型 | 环形队列、`baseState`、重放 |
| [FiberTreeDemo.tsx](FiberTreeDemo.tsx) | Fiber 遍历 | 简化模型 | `child/sibling/return`、begin/complete |
| [ReconcileKeysDemo.tsx](ReconcileKeysDemo.tsx) | Key 与节点复用 | 简化模型 | 稳定 key、索引 key、身份变化 |
| [CommitPhasesDemo.tsx](CommitPhasesDemo.tsx) | 提交阶段 | 简化模型 | mutation、layout、passive 顺序 |
| [SchedulerDemo.tsx](SchedulerDemo.tsx) | 优先级与切片 | 简化模型 | yield、抢占、恢复 |
| [SuspenseLabDemo.tsx](SuspenseLabDemo.tsx) | Suspense 重试 | 真实 React | 稳定 Promise、fallback、旧 UI、ErrorBoundary |

## 使用建议

- 先阅读组件顶部类型和状态，再点击操作。
- 每次只改一个参数，例如延迟、列表长度、更新顺序或 key。
- 模型实验用于建立直觉；涉及真实行为时，以 React 19.2 官方源码和文档为准。
- 示例中的网络请求均由本地 Promise 和定时器模拟，不会访问外部服务。
