---
title: "React 源码分析路线：沿一次更新深入运行时"
slug: "README"
order: 0
summary: "所有源码结论固定到官方标签 v19.2.0，提交 ae74234eae6ebd62f19190731278e20bc1c37d51。文中路径均相"
---

## 版本基线

所有源码结论固定到官方标签 **`v19.2.0`**，提交 **`ae74234eae6ebd62f19190731278e20bc1c37d51`**。文中路径均相对 React 仓库根目录；不要用当前主分支的新实现解释这个版本。

## 前置知识

- ES Module、npm `exports` 与构建入口。
- 树、链表、栈、队列与深度优先遍历。
- JavaScript 闭包、事件循环、Promise 与位运算。
- 先能使用组件、state、Effect、Context 和 Suspense。

## 阅读顺序

| 顺序 | 主题 | 要回答的问题 |
| --- | --- | --- |
| 00 | [源码地图](00-source-map.html) | React 有哪些包，入口与依赖如何分层？ |
| 01 | [JSX 与 Element](01-element-jsx.html) | JSX 怎样变成元素描述？Element 与 Fiber 有何不同？ |
| 02 | [更新入口](02-update-entry.html) | 一次 `setState` 怎样进入 root 和调度器？ |
| 03 | [Fiber](03-fiber-tree.html) | 工作单元有哪些字段，三指针如何遍历？ |
| 04 | [工作循环](04-work-loop.html) | `beginWork`、`completeWork`、bailout 如何协作？ |
| 05 | [协调与 Key](05-reconciliation.html) | React 如何复用、新建和删除节点？ |
| 06 | [Hooks 与状态队列](06-hooks-state.html) | Hook 链表、Update 队列和重渲染如何形成？ |
| 07 | [副作用与提交](07-effects-commit.html) | DOM mutation、layout、passive 为何分阶段？ |
| 08 | [Context 与 Ref](08-context-ref.html) | Provider 如何传播，ref 何时挂载？ |
| 09 | [Lane 与 Scheduler](09-lanes-scheduler.html) | 优先级、抢占、时间切片如何实现？ |
| 10 | [Suspense 与 Transition](10-suspense-transition.html) | Promise 暂停、fallback、重试与旧界面保留如何发生？ |
| 11 | [SSR 与 RSC](11-ssr-rsc.html) | Fizz、Flight、hydrate 与 RSC payload 的边界是什么？ |
| 12 | [DevTools 与调试](12-devtools-debugging.html) | 怎样在真实项目里观察并调试内部流程？ |
| 13 | [构建与 Renderer](13-build-renderer-boundaries.html) | DOM、Native、ART、Noop 如何共享 Reconciler？ |

## 每篇的统一结构

- **你会学到**：3～5 条可验证的目标，先建立预期。
- **先看现象**：用一个可观察的调试或运行结果提出问题，再带着问题进入源码。
- **静态架构图与源码路径表**：先看分层，再沿下钻路径定位函数，不逐行通读大文件。
- **精选短代码**：每段只回答一个具体问题，并说明读这段时该忽略什么。
- **调用链与阶段说明**：Mermaid 或文本流程图，区分 render、commit 与宿主能力。
- **配套 [Demo](../examples/README.md) 与断点验证**：先写下预测，再用教学模型和真实 dev server 核对。
- **常见误解、小挑战、自测题与小结**：挑战带验收标准，答案折叠，先自己想再展开。
- **源码延伸阅读**：固定 `v19.2.0` 标签的 GitHub 链接。

## 阅读原则

1. **先定位，再下钻**：先确认入口和调用链，不从一个巨大的文件逐行硬读。
2. **区分模型与实现**：教学模型用于验证数据结构；真实 React 实验用于验证可观察行为。
3. **区分阶段**：render 可重试，commit 同步应用；SSR/Fizz 与 RSC/Flight 不是普通 commit 分支。
4. **区分构建渠道**：开发包、生产包、profiling 包和自定义 renderer 的产物不能混为一谈。
5. **用固定标签核对**：涉及版本差异时，以 `v19.2.0` 源码为准。
