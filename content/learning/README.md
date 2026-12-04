---
title: "React 学习路线：从入门到高级"
slug: "README"
order: 0
summary: "1. 你会学到：先给出可验证的目标。"
---

## 学习顺序与前置知识

| 顺序 | 主题 | 前置知识 | 核心产出 |
| --- | --- | --- | --- |
| 01 | [心智模型](01-mental-model.html) | HTML、基础 JavaScript | 理解声明式 UI、组件树、render 与 commit |
| 02 | [JSX 与 TypeScript](02-jsx-typescript.html) | 函数、对象、数组 | 搭建 Vite 项目并设计组件类型 |
| 03 | [组件与组合](03-components-composition.html) | props、children | 用组合替代继承与过度配置 |
| 04 | [状态、事件与表单](04-state-events-forms.html) | 不可变更新基础 | 实现受控表单与批处理 |
| 05 | [Hooks 深入](05-hooks-deeply.html) | 闭包、数组、Promise | 理解依赖、ref、Effect 与缓存 |
| 06 | [状态架构](06-state-architecture.html) | Context、reducer 概念 | 选择局部状态、共享状态与服务端状态 |
| 07 | [数据请求](07-data-fetching.html) | Promise、async/await | 处理竞态、取消、Suspense 与错误边界 |
| 08 | [路由与项目组织](08-routing-project.html) | 组件拆分 | 组织嵌套路由与功能模块 |
| 09 | [性能优化](09-performance.html) | 浏览器 Performance 基础 | 用 Profiler 定位并减少渲染工作 |
| 10 | [并发 React](10-concurrent-react.html) | 事件循环、Promise | 使用 Transition、Deferred 与 Activity |
| 11 | [测试与质量](11-testing-quality.html) | 基本 DOM 与语义化 HTML | 编写用户行为测试与可访问性检查 |
| 12 | [毕业项目](12-capstone.html) | 前 11 篇 | 完成任务看板的需求、实现、测试与复盘 |
| 13 | [React 19 Actions](13-react19-actions.html) | 表单与异步更新 | 使用 Action、乐观更新和 ref prop |
| 14 | [高级模式](14-advanced-patterns.html) | ErrorBoundary、Suspense | 掌握 Portal、外部 store、lazy 与组合模式 |
| 15 | [自定义 Hook](15-custom-hooks.html) | Hooks 规则 | 抽象可测试、无竞态的逻辑 |
| 16 | [安全与维护](16-security-maintenance.html) | HTTP、npm 基础 | 处理 XSS、hydration、升级与发布质量 |
| 17 | [生态与边界](17-ecosystem-boundaries.html) | React 基础架构 | 理解框架、状态库、RSC、Native 与编译器 |

## 每篇的统一结构

1. **你会学到**：先给出可验证的目标。
2. **成品先行**：先看最终结果或场景，建立目标感。
3. **分步演进**：从最小可运行版本起步，每步只引入一个新概念。
4. **问题驱动**：用 bug 或反例引出概念，再给出阶段代码快照。
5. **配套实验**：操作本地 Demo，先预测再验证。
6. **常见误区与小挑战**：挑战带验收标准，答案折叠，先自己想再展开。
7. **自测题与小结**：检验是否能解释，而不只是记得 API。

## 建议节奏

- 入门 01—04：每篇 30—45 分钟，边写边运行。
- 进阶 05—08：每篇 45—60 分钟，完成一次独立改造。
- 高级 09—12：每篇 60—90 分钟，保留性能与测试证据。
- 补全 13—17：按项目遇到的问题跳读，再用 API 清单核对。

完成后进入 [React 源码分析](../source/README.html)，把已经会用的 API 与运行时实现连接起来。
