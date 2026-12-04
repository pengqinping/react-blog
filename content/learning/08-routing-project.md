---
title: "路由与项目组织：把功能接起来"
slug: "08-routing-project"
order: 8
level: 进阶
summary: "嵌套路由如何用 Outlet 复用布局，而不是复制页面代码"
---

你会学到：

- 嵌套路由如何用 `Outlet` 复用布局，而不是复制页面代码
- 路由级懒加载如何按访问边界拆分代码
- `errorElement` 与 `*` 有什么区别，错误恢复范围怎么定
- 为什么业务组件应留在 feature 目录，哪些代码才能上移到共享层

## 先看看你要做出来的东西

一个小课程站，有四个可访问出口：

| URL | 看到的内容 |
| --- | --- |
| `/` | 首页，共享主导航，不加载课程页代码 |
| `/courses` | 课程列表，主导航 + 课程区导航 |
| `/courses/hooks` | 课程详情，两层导航都在，可直接刷新 |
| `/does-not-exist` | 404 页面，仍在主导航布局内 |

路由不仅是 URL 到组件的映射，还决定布局复用、代码分包、数据加载和错误恢复范围。本篇使用 React 19.2.0、TypeScript 与 React Router 的数据路由 API。

![路由、功能与共享层示意图](../diagrams/react-architecture.svg)

## 第 1 步：建立最小路由骨架

`createBrowserRouter` 创建数据路由，`RouterProvider` 把它接入 React。父路由渲染 `<Outlet />`，匹配的子路由从出口显示。

```tsx
// src/App.tsx
import {
  createBrowserRouter,
  isRouteErrorResponse,
  Link,
  NavLink,
  Outlet,
  RouterProvider,
  useNavigation,
  useRouteError,
} from 'react-router-dom';

function RootLayout() {
  const navigation = useNavigation();
  return (
    <div>
      <nav>
        <NavLink to="/">首页</NavLink>
        <NavLink to="/courses">课程</NavLink>
      </nav>
      {navigation.state === 'loading' && <p role="status">正在打开页面…</p>}
      <main><Outlet /></main>
    </div>
  );
}

function CoursesLayout() {
  return (
    <section>
      <h2>课程中心</h2>
      <nav><NavLink to="/courses">全部课程</NavLink></nav>
      <Outlet />
    </section>
  );
}

function HomePage() {
  return <h1>欢迎学习 React</h1>;
}

function NotFoundPage() {
  return (
    <section>
      <h1>404：页面不存在</h1>
      <p>地址可能已变化，或者课程尚未发布。</p>
      <Link to="/">返回首页</Link>
    </section>
  );
}

function RouteErrorPage() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? error.statusText || `请求失败：${error.status}`
    : error instanceof Error ? error.message : '发生了未知错误';

  return (
    <section role="alert">
      <h1>页面暂时无法显示</h1>
      <p>{message}</p>
      <Link to="/">返回首页</Link>
    </section>
  );
}

const router = createBrowserRouter([
  {
    path: '/',
    Component: RootLayout,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, Component: HomePage },
      {
        path: 'courses',
        Component: CoursesLayout,
        children: [
          { index: true, Component: CoursesPage },
          { path: ':courseId', Component: CourseDetailPage },
        ],
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
```

入口文件只负责挂载，不重复创建路由：

```tsx
// src/main.tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
```

子路径写成相对形式；绝对子路由若以 `/` 开头，通常必须从父路径完整拼接。`index` 路由对应 `/courses`，`:courseId` 对应 `/courses/hooks`。未知路径由同一布局中的 `*` 捕获，所以 404 仍可看到主导航。

## 第 2 步：按访问边界懒加载

上一版把两个页面静态导入了。改成路由级 `lazy`，Vite 会据此生成独立 chunk：首页无需下载课程详情代码，进入课程区时才加载对应模块。

```tsx
{
  index: true,
  lazy: async () => {
    const { default: CoursesPage } = await import('./pages/CoursesPage');
    return { Component: CoursesPage };
  },
},
{
  path: ':courseId',
  lazy: async () => {
    const { default: CourseDetailPage } = await import('./features/courses/CourseDetailPage');
    return { Component: CourseDetailPage };
  },
},
```

下面两个文件补全导入的页面：

```tsx
// src/pages/CoursesPage.tsx
import { Link } from 'react-router-dom';

const courses = [
  { id: 'hooks', title: 'Hooks 进阶', summary: 'Effect、ref 与性能边界' },
  { id: 'router', title: 'React Router', summary: '嵌套布局与项目结构' },
];

export default function CoursesPage() {
  return (
    <section>
      <h1>课程列表</h1>
      {courses.map(course => (
        <article key={course.id}>
          <h2><Link to={`/courses/${course.id}`}>{course.title}</Link></h2>
          <p>{course.summary}</p>
        </article>
      ))}
    </section>
  );
}
```

```tsx
// src/features/courses/CourseDetailPage.tsx
import { Link, useParams } from 'react-router-dom';

const courses = [
  { id: 'hooks', title: 'Hooks 进阶', description: '掌握响应式同步与依赖边界。' },
  { id: 'router', title: 'React Router', description: '用嵌套布局组织多页面应用。' },
];

export default function CourseDetailPage() {
  const { courseId } = useParams();
  const course = courses.find(item => item.id === courseId);

  if (!course) {
    return (
      <section>
        <h1>课程不存在</h1>
        <Link to="/courses">返回课程列表</Link>
      </section>
    );
  }

  return (
    <article>
      <h1>{course.title}</h1>
      <p>{course.description}</p>
      <Link to="/courses">返回课程列表</Link>
    </article>
  );
}
```

这个示例为了独立运行使用模块内课程数据。真实项目可把数据访问放进同功能的 `api.ts`，由路由 loader 或数据层调用。懒加载解决的是代码分配，不会自动提供缓存、预加载或请求去重。

## 第 3 步：用 loader 连接路由与数据

路由数据可以在导航开始后获取，不必等页面组件挂载再用 Effect 发请求。路由对象的 `loader` 接收 `{ params, request }`，结果由 `useLoaderData` 读取；写操作使用 `action` 与表单机制。把数据需求声明在路由边界，有利于并行加载、错误归属和预取。

例如课程详情可把列表查询移到 `loader`，组件只消费已解析的数据。若 loader 抛出 `Response`，`errorElement` 可用 `isRouteErrorResponse` 判断状态码；若返回 `new Response('Not Found', { status: 404 })`，就能表达资源不存在。不要把“找不到课程”只写成成功页面，否则 URL、监控和数据语义都会含混。

> **注意**
> 纯客户端应用用 Browser 路由时，服务器需要把未知前端路径回退到 `index.html`，否则刷新 `/courses/hooks` 会出现服务器 404。部署在子目录时，还要配置 basename 和静态资源基础路径。

## 第 4 步：错误与 404 是不同出口

`errorElement` 捕获匹配路由及其子路由在渲染、loader 等数据路由流程中的错误；`*` 处理 URL 没有匹配项。错误边界应放在能恢复的范围：课程区失败可以保留主导航，某个详情失败也可以只替换详情出口。

错误页应提供可理解的消息、返回路径和必要重试，不要直接展示堆栈。开发环境可将详情写入控制台或监控服务。404 页面也应帮助用户继续浏览，而不是只显示一行“Not Found”。SPA 的客户端 404 不一定产生 HTTP 404 状态；需要正确状态码和搜索引擎语义时，应使用服务端渲染或预渲染方案。

页面能打开只是起点，还要处理返回、滚动、标题、权限和部署：

- 列表进入详情后，用户期望浏览器返回时恢复滚动位置。数据路由可用 `ScrollRestoration`，但筛选与分页仍应进入 URL，否则看到的内容可能已经不同。
- `Link` 用于导航到另一个 URL，`button` 用于提交、展开或执行命令。不要把业务操作伪装成链接，也不要在链接里嵌套按钮。
- 权限校验放在 loader 或服务端。未登录访问受保护页面时重定向到登录页并携带安全返回地址；只允许跳转站内路径，避免开放重定向。接口仍必须自行验证身份。
- 进入详情后更新文档标题，必要时把焦点移到新页面主标题；不要每次输入查询词都抢走焦点。

## 第 5 步：按功能组织目录

与其把所有组件放进 `components/`、所有函数放进 `utils/`，不如让功能内聚：

```text
src/
  app/                 # 应用装配、路由、全局 Provider
  components/          # 真正跨功能复用的基础组件
  features/
    courses/
      api.ts           # 课程请求与类型
      CourseDetailPage.tsx
      CourseCard.tsx
      courses.test.ts
    cart/
      CartProvider.tsx
      CartPage.tsx
  pages/               # 少量跨功能页面装配
  styles/              # 全局样式与设计令牌
```

`app` 可以依赖 feature，feature 不应反向导入 `app` 的私有装配；同级 feature 通过明确公开接口协作，避免循环引用。组件只有被多个功能稳定复用时才上移到 `components/`，否则留在功能内。`utils` 只放无业务含义的通用工具，不要把“课程折扣计算”伪装成通用函数。

目录还应体现数据方向：路由装配依赖页面，页面依赖功能组件，功能组件依赖自己的数据接口；底层工具不应导入上层页面。重构现有项目时，先选一个边界清晰的功能把页面、请求、类型和测试集中起来，再让路由只保留导入与组合，移动后立即运行类型检查和测试。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 在渲染中根据 `window.location.pathname` 手写条件路由 | 用路由库声明路径、布局与出口 |
| 把整个应用放进一个 lazy chunk | 按访问边界拆分，首屏只下载需要的代码 |
| 让嵌套子路由路径与父路径重复 | 子路径用相对形式，避免完整路径重复 |
| 业务组件全堆到全局 components | 留在 feature 内更能表达归属、降低耦合 |
| 用错误页掩盖 loader 的数据错误 | 错误归属到能恢复的路由范围，保留上下文 |

## 配套验证：依次访问四个出口

按上文创建文件后启动项目：

1. 访问 `/`，确认首页不加载课程页 chunk。
2. 进入 `/courses`，观察列表懒加载与课程区布局。
3. 打开 `/courses/hooks`，确认两层导航同时存在且 URL 可刷新。
4. 访问 `/does-not-exist`，确认 404 位于主导航内。
5. 临时让课程数据加载失败，检查错误页是否保留导航且没有白屏。
6. 在 Network 面板比较首屏与课程详情请求的 JS 文件。

## 小挑战

### 挑战 1：增加课时路由

增加 `/courses/:courseId/lessons/:lessonId`，让课程与课时共享同一布局。验收标准：两个动态参数都能读取，直接刷新页面正常。

<details>
<summary>参考思路</summary>

在 `courses` 路由下再嵌套一层 `lessons/:lessonId`，页面用 `useParams()` 同时读取 `courseId` 与 `lessonId`。布局留在 `CoursesLayout`，不要复制导航。

</details>

### 挑战 2：用 loader 模拟三种响应

为课程详情增加 loader，分别模拟 200、404、500。验收标准：404 显示“课程不存在”并提供返回路径，500 进入 `errorElement` 且不白屏。

<details>
<summary>参考思路</summary>

loader 中用 `throw new Response('Not Found', { status: 404 })` 表达资源不存在；其他异常直接抛出。`errorElement` 用 `isRouteErrorResponse` 区分状态码与未知错误。

</details>

### 挑战 3：拆分购物车功能目录

把购物车按 `api`、页面、组件、测试拆分，列出允许依赖和禁止依赖的模块。

<details>
<summary>参考思路</summary>

`features/cart/` 内部可依赖自己的 `api.ts` 和组件，可依赖 `components/` 的基础组件；不可依赖 `features/courses/` 的私有文件，也不可反向导入 `app/` 的路由装配。跨功能协作通过明确导出的接口。

</details>

## 自测题

1. 为什么嵌套路由需要 `Outlet`？
2. 路由懒加载优化了什么？
3. `*` 路由与 `errorElement` 有什么区别？
4. 为什么业务组件不宜全部放进全局 `components`？
5. 客户端 404 页能保证服务器返回 HTTP 404 吗？

<details>
<summary>查看答案</summary>

1. `Outlet` 是父布局渲染匹配子路由的出口，使布局复用而不复制页面代码。
2. 按访问边界拆分 JavaScript，减少首屏不需要下载和解析的代码；它不自动优化接口性能。
3. 前者处理没有 URL 匹配，后者处理匹配流程中的异常；两者可以同时存在。
4. 全局目录会鼓励无关功能互相依赖；留在 feature 内更能表达归属并降低耦合。
5. 不能。SPA 回退通常返回 HTML；正确状态码需要服务端渲染、预渲染或服务器路由配合。

</details>

## 小结

路由负责把 URL、布局、代码分包、数据加载和错误恢复放进同一张地图。嵌套布局用 `Outlet` 复用，懒加载按访问边界拆分，`*` 与 `errorElement` 分工，功能目录保持内聚。目录结构是沟通工具，不是越深越好；小项目不必为每个文件建立五层文件夹。

上一篇 [数据请求](07-data-fetching.html) 处理了服务端状态。下一篇 [性能优化](09-performance.html) 讨论如何用测量证据驱动优化，而不是凭感觉加 `memo`。
