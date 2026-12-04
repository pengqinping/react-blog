---
title: "生态边界：React 之外，哪些问题该由谁解决"
slug: "17-ecosystem-boundaries"
order: 17
level: 进阶
summary: "CSS、状态、请求、路由、测试各层的选型依据"
---

你会学到：

- CSS、状态、请求、路由、测试各层的选型依据
- 元框架、RSC 与 Server Function 的能力边界
- React Native 与其他渲染器共享什么、不共享什么
- React Compiler 与 View Transitions 在 19.2 基线上的成熟度

## 先看看你要做出来的东西

一个“选型卡片”：选择应用需求（静态 / 客户端 / 全栈），页面同步显示 CSS、状态、路由、测试和服务端方案的建议与理由。

| 选择 | 关注点 |
| --- | --- |
| 静态 | 服务端能力少，优先减少基础设施与首屏代码 |
| 客户端 | 交互复杂，但不需要把路由、缓存和 SSR 全交给元框架 |
| 全栈 | 服务端渲染和写操作是核心需求，框架约定换取交付效率 |

掌握 Hook 之后，选型很容易变成“哪个库更热门”。但 React 的职责是描述界面与协调更新，CSS、路由、请求缓存、服务端渲染和原生平台都需要不同抽象。选错一层，通常表现为业务代码不断补框架的缺口。本文以 React 19.2.0 为基线，目标是能解释“为什么选、何时不需要、升级时谁负责”，而不是维护一份永远过期的排行榜。

## 第 1 步：CSS 从约束出发

小项目用普通 CSS 加清晰命名就能获得很低的心智成本；CSS Modules 提供局部类名，适合担心样式冲突但不想要运行时方案的团队。CSS-in-JS 把样式贴近组件，动态主题方便，但需关注运行时成本、SSR 提取和组件库兼容。Utility CSS 加快一致布局，却要求团队建立设计 token 和使用规范，避免 JSX 被大量类名淹没。

选择时检查五项：是否 SSR、动态样式密度、团队维护成本、构建产物、设计系统约束。样式库版本必须兼容 React 与渲染环境。不要同时使用多套相互覆盖的样式策略；局部覆盖可以，全局命名空间必须有唯一所有者。状态切换样式优先类名或数据属性，不一定每次计算内联对象。

## 第 2 步：状态与请求先决定数据所有权

局部交互用 `useState`，复杂本地转移用 `useReducer`，跨层共享且变化不频繁的值可用 Context。Context 不替代高性能 store，Provider 值每次变化也会让消费者更新；应拆分上下文并保持值稳定。Redux、Zustand、Jotai 等库的区别主要在更新模型、模块化与调试方式，不在“谁能让你写对代码”。

服务端数据与客户端草稿不要混成一个 state。TanStack Query、SWR 一类请求库擅长缓存、失效、重试和请求去重；移动端、弱网和后台刷新需求尤其值得引入。简单页面用原生 `fetch` 加明确 loading/error 也完全合理。若采用 RSC，服务端数据读取由框架负责，但仍需客户端缓存交互数据。把请求结果复制进全局 store 会制造第二事实源。

## 第 3 步：路由与测试匹配运行环境

React Router 适合显式配置路由、嵌套布局和客户端导航；路由与 URL、浏览器历史深度耦合，不仅是匹配组件。元框架内置路由器能减少路由与数据加载的拼接，但也带来框架约定。静态内容很少时甚至不需要路由库；深链接、鉴权守卫、代码分割较多时再引入。

测试分层比选品牌更重要：纯函数用单元测试，组件交互用 Testing Library 配合 Vitest 或 Jest，浏览器行为与关键流程用 Playwright。Testing Library 的核心价值是查询可访问名称与角色，促使测试像用户一样操作。快照适合稳定小结构，不应成为所有组件的主要断言。MSW 可在测试边界模拟网络，但生产请求逻辑仍要单独验证。

## 第 4 步：元框架提供的是基础设施

Next.js 等元框架在 React 之上提供路由、构建、缓存、SSR/SSG、部署与数据约定。它们能显著减少基础设施拼接，但会把缓存、服务端请求、文件路由和部署平台纳入架构。选择时评估团队是否需要这些能力、是否接受约定、内容和数据来自哪里、迁移成本有多高。仅做纯客户端内部工具时，引入完整元框架可能过度工程化。

元框架版本对 React 有兼容矩阵，不应只把 `package.json` 里的 React 升到 19.2 就认为框架已支持。阅读官方兼容说明，在独立分支升级，测试 SSR、缓存失效和服务端 Action。博客系统只是元框架的一类应用，不是使用 React 的前提。

## 第 5 步：React Native 与其他渲染器

React Native 使用 React 的组件模型与状态协调，但宿主是 iOS/Android 原生视图，不是 DOM；`div`、CSS 和浏览器 API 不能直接搬过去。Expo 提供工具链与原生能力访问，适合快速交付，但原生模块、权限和后台行为仍需平台验证。React Three Fiber、react-pdf 等则把组件模型接入其他渲染环境。

共享逻辑可以跨平台，共享界面必须考虑输入方式、性能与可访问性差异。Web 组件库不能直接放进原生应用。React Web、React Native 等包通常需要匹配版本；把 DOM 假设藏在共享 Hook 中会阻碍复用。

## 第 6 步：RSC 与 Server Functions 的能力边界

RSC 允许部分组件在服务端执行并输出可序列化的界面描述，客户端只接收需要的交互代码与结果。它适合减少客户端 bundle、直接访问服务端数据，但需要支持 RSC 的框架、序列化协议和服务端运行环境。**普通 Vite SPA 不会因为安装 React 19.2 就自动获得 RSC**。

Server Function 是客户端可调用的服务端端点，适合写操作与受控的数据查询。它不是数据库存储过程，也不是安全沙箱：必须校验参数、鉴权、限流、防重放，并避免把密钥或任意对象传过边界。`'use client'` 是模块边界，不是权限边界；客户端组件仍可被用户控制。SSR 是服务端输出 HTML，RSC 是组件树在服务端计算，两者相关但不等同。

## 第 7 步：Compiler 与 View Transitions 的成熟度

以 React 19.2.0 发布基线为准，React Compiler 已是可选的正式工具，可通过构建插件增量启用，自动处理部分 memo 化工作；它不是 React DOM 内置运行时开关，也不保证修复所有性能问题。采用前先检查插件与 React、框架、编译工具版本，遵守 Hooks 规则，用真实剖析验证收益，并保留关闭开关的回滚路径。不要一边全量启用，一边盲目堆叠手工 `memo`。

`<ViewTransition>` 及相关事件、动画类型在该基线上仍属于 Canary/Experimental，不属于 React 19.2 稳定 API，不应作为默认生产方案。可在实验分支验证，并提供无动画降级、`prefers-reduced-motion` 处理及浏览器兼容策略。CSS 过渡、Web Animations API 或成熟动画库仍是稳妥选择。

`Activity` 与 `useEffectEvent` 在 19.2 已稳定，但仍需正确理解隐藏模式的 Effect 清理与 Effect Event 调用边界。Partial Pre-rendering 的 `prerender`/`resume` 能力虽随 19.2 提供，却需要服务器与 CDN 的状态管理方案，普通 SPA 不应直接照搬。成熟度判断必须落实到具体 API、框架和版本组合。

## 完整示例：把约束变成可见决策

下面是一个无第三方依赖的“选型卡片”，演示如何把团队约束变成可见决策，而不是把某个库写死进业务组件。

```tsx
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';

type Need = 'static' | 'client' | 'fullstack';

type Decision = {
  css: string;
  state: string;
  routing: string;
  testing: string;
  server: string;
  reason: string;
};

const decisions: Record<Need, Decision> = {
  static: {
    css: '普通 CSS / CSS Modules',
    state: 'useState / useReducer',
    routing: '按需引入 React Router',
    testing: 'Vitest + Testing Library',
    server: '静态托管即可',
    reason: '服务端能力少，优先减少基础设施与首屏代码。',
  },
  client: {
    css: '团队统一的 CSS 方案',
    state: 'Context + 请求缓存库（有缓存需求时）',
    routing: 'React Router',
    testing: 'Testing Library + Playwright',
    server: '独立 API，SPA 部署',
    reason: '交互复杂，但不需要把路由、缓存和 SSR 全部交给元框架。',
  },
  fullstack: {
    css: '支持 SSR 的 CSS 方案',
    state: '服务端数据与客户端交互状态分层',
    routing: '元框架内置路由',
    testing: '组件测试 + 浏览器 E2E + SSR 测试',
    server: '兼容 RSC 的元框架与 Server Functions',
    reason: '服务端渲染和写操作是核心需求，框架约定可以换取交付效率。',
  },
};

function DecisionCard({ decision }: { decision: Decision }) {
  const rows = Object.entries(decision).filter(([key]) => key !== 'reason') as
    [Exclude<keyof Decision, 'reason'>, string][];
  return (
    <section>
      <dl>
        {rows.map(([key, value]) => (
          <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <p>{decision.reason}</p>
    </section>
  );
}

export function App() {
  const [need, setNeed] = useState<Need>('client');
  const [onlyStable, setOnlyStable] = useState(true);
  const decision = useMemo(() => decisions[need], [need]);

  return (
    <main>
      <fieldset>
        <legend>应用需求</legend>
        {(['static', 'client', 'fullstack'] as Need[]).map(value => (
          <label key={value}>
            <input
              type="radio"
              name="need"
              checked={need === value}
              onChange={() => setNeed(value)}
            />
            {value}
          </label>
        ))}
      </fieldset>
      <label>
        <input
          type="checkbox"
          checked={onlyStable}
          onChange={event => setOnlyStable(event.target.checked)}
        />
        生产只使用稳定 API
      </label>
      <DecisionCard decision={decision} />
      <p>{onlyStable ? 'View Transitions：暂不启用' : 'View Transitions：仅实验分支'}</p>
      <small>React Compiler：按兼容矩阵逐模块启用，不替代性能测量。</small>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
```

这个例子不替你选库，而是把约束记录下来。真实选型表还应加入 React/框架兼容矩阵、SSR 要求、包体积、许可证、团队经验和退出方案。切换需求时决策与理由同步变化，避免工具选择脱离业务。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 因为 React 流行就同时引入元框架、全局 store、请求库和 CSS-in-JS | 每层都要证明必要性 |
| 认为 RSC 与 Server Functions 是 React 19.2 在所有环境中默认开启 | 需要框架、编译与服务端运行环境 |
| 把 Server Function 当安全边界 | 公开端点需鉴权与校验 |
| 把 React Compiler 当运行时开关 | 它是可选构建工具，需验证兼容与真实收益 |
| 在稳定项目中直接依赖 Canary 的 ViewTransition | 应采用稳定动画方案并提供降级 |
| 认为 React Native 是“Web 代码自动编译成 App” | 忽略 DOM 与原生平台差异 |

## 配套实验

1. 拿一个页面列出“状态、请求、路由、样式、测试”的所有者，检查是否存在两个事实源。
2. 用同一组件分别采用普通 CSS 与动态内联样式，在 SSR 构建中比较产物和主题切换成本。
3. 在空 SPA 与兼容 RSC 的框架中各检查一次 Server Function 的授权失败路径，确认错误可观察。
4. 在独立分支按框架兼容矩阵启用 React Compiler，记录构建耗时、bundle 与交互指标，练习一键关闭。
5. 用 Canary 构建验证 ViewTransition，同时准备关闭开关后的无动画流程，不把实验依赖合入默认生产分支。

## 小挑战

### 挑战 1：画出能力边界图

为一个真实项目画出“React 负责 / 框架负责 / 服务端负责”的三栏图。

<details>
<summary>参考思路</summary>

React 负责组件与更新协调；框架负责路由、构建、SSR/缓存；服务端负责鉴权、持久化、业务规则。出现两栏都写同一规则时，通常缺一个明确所有者。

</details>

### 挑战 2：评估一次 Compiler 启用

在独立分支启用 React Compiler，列出启用前后需要验证的四项指标。

<details>
<summary>参考思路</summary>

构建兼容与耗时、bundle 体积、交互延迟与 Profiler 数据、回滚开关。不要只凭“少了 useMemo”判断收益。

</details>

### 挑战 3：为 Native 复用做边界检查

检查一个共享 Hook 是否隐含 DOM 假设，并给出跨平台改造方案。

<details>
<summary>参考思路</summary>

查找 `window`、`document`、DOM 事件名、CSS 类和布局读取。把平台相关操作注入为适配器，共享层只保留状态与数据处理。

</details>

## 自测题

1. 为什么 Context 不能完全替代状态库？
2. 普通 Vite SPA 安装 React 19.2 后能直接用 RSC 吗？
3. React Compiler 在 19.2 基线中的正确定位是什么？
4. ViewTransition 能否作为 19.2 默认生产依赖？
5. React Native 与 React DOM 共享什么、不共享什么？

<details>
<summary>查看答案</summary>

1. Context 解决值传递，不内置细粒度订阅、事务或复杂更新模型；大型高频状态需要额外设计或专用库。
2. 不能。RSC 需要支持它的框架、编译与服务器运行环境，以及序列化和数据边界。
3. 可选的正式构建工具，可增量启用；需检查兼容性、遵守规则并验证真实性能，不是内置开关。
4. 不能。它在该基线仍属 Canary/Experimental，应采用稳定动画方案并提供降级。
5. 共享组件与状态模型，不共享 DOM、浏览器 API 和 Web 样式实现；平台能力需分别处理。

</details>

## 小结

React 只负责界面描述与更新协调：CSS、状态、请求、路由、测试、服务端渲染各有所有者，每层都要证明必要性。RSC 与 Server Functions 依赖框架与服务器环境，不是客户端安全边界；Compiler 可选增量启用，Canary API 不进入默认生产方案。

## 相关篇

- [组件设计：组合优于配置](03-components-composition.html)
- [状态架构](06-state-architecture.html)
- [数据请求](07-data-fetching.html)
- [路由与项目组织](08-routing-project.html)
- [性能优化](09-performance.html)
- [测试与质量](11-testing-quality.html)
- [安全与维护](16-security-maintenance.html)
- [源码：SSR 与 RSC](../source/11-ssr-rsc.html)
