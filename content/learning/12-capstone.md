---
title: "毕业项目：做一个可维护的 React 应用"
slug: "12-capstone"
order: 12
level: 高级
summary: "怎样用分阶段验收冻结 MVP 范围，而不是先做拖拽再补基础"
---

你会学到：

- 怎样用分阶段验收冻结 MVP 范围，而不是先做拖拽再补基础
- 如何定义“事实只有一份”的数据模型与状态边界
- 怎样把 repository、reducer、路由和测试放进清晰的依赖方向
- 用什么证据证明项目完成：用户故事、异常路径、键盘操作和生产冒烟

## 先看看你要做出来的东西

一个本地“任务看板”：创建任务、编辑标题与描述、在“待办/进行中/完成”间移动、按关键词筛选、刷新后恢复数据。默认使用内存数据源加 localStorage 适配，不调用任何虚构接口；之后再替换成你真实拥有的服务。

| 阶段 | 验收产出 |
| --- | --- |
| 静态骨架 | 路由、三列布局、任务卡片、空状态；窄屏无横向溢出 |
| 本地数据闭环 | 新增、编辑、删除、移动；刷新恢复；空标题被拒绝 |
| 请求与异常 | 加载骨架、失败重试、旧响应不覆盖新结果、离开路由忽略过期写入 |
| 体验与质量 | 搜索、键盘移动、Transition、行为测试、lint/test/build 全绿 |

目标不是功能最多，而是核心闭环稳定。先冻结第一版范围，再开始写组件。第五阶段才是可选加分：任务详情路由、拖拽、截止日期、批量操作。不要把拖拽放在 MVP 前面——指针、键盘和触摸三套交互会显著放大状态设计难度。

## 第 1 步：数据模型——先定义事实，再定义界面

任务状态是事实，列只是状态的投影。不要把“卡片位于哪一列”同时存成两份数据，否则移动后极易不一致。排序用显式 `position`，时间使用 ISO 字符串，ID 在创建时生成，不让数组下标承担身份。

```ts
export type Status = 'todo' | 'doing' | 'done';
export type Priority = 'low' | 'medium' | 'high';

export type Task = {
  id: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type BoardSnapshot = {
  tasks: Task[];
  revision: number;
};

export type NewTask = Pick<Task, 'title' | 'description' | 'priority' | 'status'>;
export type TaskPatch = Partial<Pick<Task, 'title' | 'description' | 'status' | 'priority' | 'position'>>;

export const STATUS_LABELS: Record<Status, string> = {
  todo: '待办', doing: '进行中', done: '完成',
};

export function validateTitle(title: string): string | null {
  const clean = title.trim();
  if (!clean) return '任务名称不能为空';
  if (clean.length > 80) return '任务名称不能超过 80 个字符';
  return null;
}
```

`revision` 用于识别陈旧写入。本地单用户应用不必实现复杂分布式冲突，但应建立“读取快照—提交变更—携带 revision—服务端拒绝过期版本”的意识。若未来接入多人协作，再把任务级版本、操作 ID 与冲突合并策略加入模型。

## 第 2 步：目录与依赖方向

```text
src/
  app/                 # 应用入口、Provider、路由
  features/board/
    components/        # Column、TaskCard、TaskEditor
    pages/BoardPage.tsx
    board.slice.ts     # reducer 与纯状态转移
    board.selectors.ts # 派生筛选、分组、统计
    board.types.ts     # Task、Snapshot 与业务类型
    useBoard.ts        # 协调 repository 与本地状态
  features/tasks/
    components/TaskDetail.tsx
    pages/TaskPage.tsx
  features/settings/
    pages/SettingsPage.tsx
  services/
    board.repository.ts
    memory-board.repository.ts
    storage.ts
  components/          # Button、Dialog、Toast 等通用 UI
  lib/                 # 校验、ID、错误分类
tests/
  unit/
  integration/
```

依赖方向建议是：页面调用 feature Hook，Hook 调用 repository；repository 不认识 React，reducer 不认识 DOM 与网络。通用组件不反向导入业务页面。这样测试 reducer 不需要 render，测试 repository 不需要浏览器，替换真实 API 时页面也无需重写。

## 第 3 步：每份状态只有一个家

| 状态 | 归属 | 理由 |
| --- | --- | --- |
| 任务列表、revision | 服务端/持久化数据层 | 可被多个页面读取，需要缓存与失效 |
| 当前筛选、搜索输入 | BoardPage 或 URL query | 属于当前视图，不应污染任务实体 |
| 弹窗是否打开 | 打开弹窗的局部组件 | 生命周期短，关闭后无需保留 |
| 表单草稿 | TaskEditor | 避免每次按键重算全看板 |
| 保存中、错误、撤销提示 | `useBoard` 或请求层 | 一次操作的状态，集中处理竞态 |
| 全局主题、用户身份 | 少量 Context 或框架方案 | 真正跨树共享，需拆分避免无关更新 |

派生数据不要重复存 state：每列任务、未完成数量、筛选结果都从 `tasks` 计算。选择器可以按需 memo，但先保持正确与简单。编辑草稿也不要每次 `onChange` 都写完整列表；点击保存时生成不可变 patch，再通过 action 提交。

reducer action 可以包括 `loaded`、`createRequested`、`createSucceeded`、`createFailed`、`moved`、`deleted`、`rolledBack`。是否使用乐观更新由业务风险决定：本地拖动可乐观移动并显示 pending；删除重要数据应二次确认。无论哪种策略，失败时都要恢复快照并说明原因，不能只弹一个无法行动的 toast。

## 第 4 步：请求层——可取消的内存实现

repository 只返回业务 Promise，组件不直接操作 localStorage。下面实现完整的内存版本，支持 abort、延迟、revision 冲突与不可变快照。

```ts
import type { BoardSnapshot, NewTask, Status, Task, TaskPatch } from '../features/board/types';

type Listener = () => void;
const clone = <T,>(value: T): T => structuredClone(value);

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  });
}

export interface BoardRepository {
  load(signal?: AbortSignal): Promise<BoardSnapshot>;
  create(input: NewTask, expectedRevision: number, signal?: AbortSignal): Promise<BoardSnapshot>;
  update(id: string, patch: TaskPatch, expectedRevision: number, signal?: AbortSignal): Promise<BoardSnapshot>;
  remove(id: string, expectedRevision: number, signal?: AbortSignal): Promise<BoardSnapshot>;
  subscribe(listener: Listener): () => void;
}

export function createMemoryBoardRepository(seed: Task[] = []): BoardRepository {
  let snapshot: BoardSnapshot = { tasks: clone(seed), revision: 0 };
  const listeners = new Set<Listener>();
  const emit = () => listeners.forEach(listener => listener());
  const commit = (next: Task[]) => {
    snapshot = { tasks: next, revision: snapshot.revision + 1 };
    emit();
    return clone(snapshot);
  };
  const assertRevision = (expected: number) => {
    if (expected !== snapshot.revision) throw new Error('REVISION_CONFLICT');
  };

  return {
    async load(signal) {
      await wait(180, signal);
      return clone(snapshot);
    },
    async create(input, expectedRevision, signal) {
      await wait(140, signal);
      assertRevision(expectedRevision);
      const now = new Date().toISOString();
      const task: Task = {
        ...input,
        title: input.title.trim(),
        id: crypto.randomUUID(),
        position: snapshot.tasks.filter(item => item.status === input.status).length,
        createdAt: now,
        updatedAt: now,
      };
      return commit([...snapshot.tasks, task]);
    },
    async update(id, patch, expectedRevision, signal) {
      await wait(140, signal);
      assertRevision(expectedRevision);
      return commit(snapshot.tasks.map(task => task.id === id
        ? { ...task, ...patch, updatedAt: new Date().toISOString() }
        : task));
    },
    async remove(id, expectedRevision, signal) {
      await wait(140, signal);
      assertRevision(expectedRevision);
      return commit(snapshot.tasks.filter(task => task.id !== id));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function movePatch(status: Status): TaskPatch {
  return { status };
}
```

应用层仍要防止过期响应：筛选搜索可能触发多次读取，创建后旧 `load` 才返回，都会制造回退。给每次操作递增 request ID，或携带发起时 revision；只有仍有效的请求可提交 state。取消能减少浪费，但不能替代过期检查，因为 Promise 的 resolve 与 abort 可能竞争。

持久化适配器在成功快照后写入 localStorage，并校验读取结果。写盘失败应提示用户“本次修改尚未保存”，不能假装成功。内存 mock 与 localStorage 适配可以组合：repository 负责事实与 revision，storage 负责序列化；测试通过依赖注入替换它们。

## 第 5 步：路由——页面是边界，不是组件堆

看板页、设置页与任务详情各自懒加载。搜索和筛选可以放 URL query，便于刷新与分享；详情使用 `/tasks/:taskId`，未知 ID 展示空状态而不是崩溃。Suspense 边界靠近真正异步的页面区域，ErrorBoundary 靠近路由或功能边界，并至少提供“重试”和“返回看板”。

```tsx
import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppLayout, RouteError, NotFound } from './app';

const BoardPage = lazy(() => import('./features/board/pages/BoardPage'));
const TaskPage = lazy(() => import('./features/tasks/pages/TaskPage'));
const SettingsPage = lazy(() => import('./features/settings/pages/SettingsPage'));

const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <BoardPage /> },
      { path: 'tasks/:taskId', element: <TaskPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return (
    <Suspense fallback={<p role="status">正在加载页面…</p>}>
      <RouterProvider router={router} />
    </Suspense>
  );
}
```

真实部署时，静态服务器需把前端路由回退到 `index.html`；构建产物中的资源路径也要按部署位置验证。不要为了一个页面引入复杂路由，但随着详情、设置等边界出现，路由能让数据加载和错误恢复更清楚。

## 第 6 步：性能预算先于优化

首版允许一次渲染几百个卡片，不提前虚拟化。若确实需要上千项，先服务端分页或窗口化，再考虑 `memo`。搜索输入使用即时值，结果使用 `useDeferredValue`；昂贵筛选与视图切换使用 `startTransition`，保留旧列表并显示 pending。本地数据通常不需要请求防抖，但计算量很大时仍要降低派生成本。

建立三个预算：输入到下一次绘制保持流畅，不使用开发模式绝对耗时作为上线门槛；一次看板更新不产生重复 Effect 请求；普通 300 任务场景 DOM 数量与内存可解释。用 Profiler 记录提交，用 Chrome Performance Tracks 看 Blocking/Transition 与 Components 火焰图。优化后复测同一脚本，不根据“感觉快了”验收。

Activity 可用于频繁切换的详情编辑页：保留草稿和 DOM，同时断开订阅。但隐藏的大看板会占内存，不适合所有路由；详情数据若包含敏感信息或已失效实体，也应显式刷新而不是永久保存旧快照。

## 第 7 步：两周计划与验收清单

第一周完成骨架与数据闭环，第二周完成质量与交付。每天结束前运行测试并提交可运行状态；不要把最后一天留给集成。

| 天 | 工作 | 验收产出 |
| --- | --- | --- |
| 1 | 冻结需求、画页面与状态流 | 用户故事、线框、模型 |
| 2 | 路由、布局、空状态 | 三个页面可访问 |
| 3 | reducer 与纯函数测试 | 新增/移动/删除正确 |
| 4 | repository、内存 mock、存储适配 | 延迟、取消、冲突测试 |
| 5 | 创建编辑表单与错误反馈 | 端到端添加任务 |
| 6 | 搜索、筛选、URL 参数 | 刷新恢复视图 |
| 7 | 异步竞态与撤销 | 旧响应不覆盖新状态 |
| 8 | Transition、deferred、必要 memo | 输入响应与录制基线 |
| 9 | 键盘操作与语义完善 | 全流程无鼠标可用 |
| 10 | 行为测试、StrictMode 清理 | 关键路径测试通过 |
| 11 | 生产构建与预览冒烟 | lint/test/build 全绿 |
| 12 | 性能复测与修复 | 前后数据对比 |
| 13 | 边界、空数据、异常注入 | 清单逐项打勾 |
| 14 | 交付说明与复盘 | 演示、已知限制、后续项 |

功能测试至少覆盖：空标题校验、80 字边界、新增后出现在正确列、编辑后刷新保留、移动到完成再返回、删除后计数更新、无匹配结果、未知任务 ID、repository 冲突、请求失败重试、旧请求晚到、路由懒加载、页面刷新与 localStorage 损坏。交互测试覆盖键盘打开菜单、方向键移动、Escape 退出、焦点归还、表单 Enter 提交、状态消息播报。性能检查记录设备、任务量、构建模式与五次中位数。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 先做拖拽，再补键盘 | 先确定统一的移动 action 和状态模型，再选择交互载体 |
| 组件里直接读写 localStorage | 存储细节藏在适配器，页面只接收业务结果 |
| 把派生列表、筛选和总数都存 state | 它们会漂移，应从 `tasks` 计算 |
| async 函数就是数据层 | 明确取消、冲突、错误分类和缓存生命周期才是边界 |
| 优化越多越专业 | 没有测量与复杂度的收益就是债务 |

## 小挑战

### 挑战 1：画出创建任务的状态流

画出创建任务从表单到持久化的状态流，标出所有 pending 与失败分支。

<details>
<summary>参考思路</summary>

草稿 → 校验 → `createRequested`（按钮禁用）→ repository `create` → `createSucceeded` 更新快照，或 `createFailed` 保留草稿并显示错误。冲突走 revision 拒绝分支，需要刷新快照或提示用户。

</details>

### 挑战 2：纯函数测试 reducer

为 reducer 写五个纯函数测试，不渲染任何组件。

<details>
<summary>参考思路</summary>

覆盖新增、同列追加位置、移动到新列、数量/位置边界、删除后总数变化。所有断言直接比较返回的 state，不需要 DOM。

</details>

### 挑战 3：旧更新晚到

用两个可控 Promise 测试旧更新晚到，证明新快照不被覆盖。

<details>
<summary>参考思路</summary>

先发起请求 A 再发起 B，让 B 先 resolve、A 后 resolve。断言界面显示 B 的结果；若 A 的写入发生，说明请求序号或 revision 检查失效。

</details>

## 自测题

1. 为什么任务状态应存一份，而三列列表作为派生数据？
2. `revision` 冲突在本地应用中有何价值？
3. `AbortController` 为什么不能完全代替过期响应检查？
4. 搜索状态放 URL query 与放组件 state 各有什么权衡？
5. 毕业项目“完成”的最小证据是什么？

<details>
<summary>查看答案</summary>

1. 避免实体状态与列位置两份事实不一致，列只是按 `status` 分组。
2. 识别基于旧快照的写入，防止覆盖新修改，并为未来协作冲突建立边界。
3. Promise 可能已 resolve 或忽略取消，仍需 request ID/revision 判断结果是否仍有效。
4. URL 便于刷新、分享和导航返回，组件 state 更简单但通常不持久；按是否需要可恢复视图决定。
5. 核心用户故事可操作、异常与键盘路径经过验证、自动化检查和生产冒烟通过，并记录性能与已知限制。

</details>

## 官方参考

- [useReducer](https://react.dev/reference/react/useReducer)
- [useDeferredValue](https://react.dev/reference/react/useDeferredValue)
- [startTransition](https://react.dev/reference/react/startTransition)
- [Activity](https://react.dev/reference/react/Activity)
- [React 19.2 发布说明](https://react.dev/blog/2025/10/01/react-19-2)

## 小结

毕业项目不是把前十一章代码拼在一起，而是做出一套能解释、能验证、能维护的方案。事实只有一份，依赖方向清晰，异常有恢复路径，键盘与自动化验证覆盖核心风险。完成标准是用户故事可操作、状态边界说得清、异常不丢数据、生产构建可部署。

本篇是使用层的收尾。接下来进入[源码分析路线](../source/README.html)，把已经会用的 API 与运行时实现连接起来。也可以返回[学习路线](README.html)重新检查知识点清单。
