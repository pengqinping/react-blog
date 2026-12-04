# React 从入门到源码：完整知识合集

一套以 Markdown 为主体的学习资料，覆盖 React 使用、组件设计、工程实践、并发原理和源码实现，并附带一套零依赖静态站构建脚本；`examples` 是独立的最小 React 实验工程，可单独运行，也可复制进你自己的知识库或文档站。

- **在线阅读**：[https://pengqinping.github.io/react-blog/](https://pengqinping.github.io/react-blog/)
- **源码仓库**：[https://github.com/pengqinping/react-blog](https://github.com/pengqinping/react-blog)
- **发布方式**：GitHub Pages，`main` 分支的 `/docs` 目录（站点使用全相对路径，支持项目站子路径）

![React 完整知识地图](diagrams/knowledge-map.svg)

## 内容规模

- **17 篇学习文章**：从 JSX、状态与 Hooks，到 Actions、性能、安全、生态边界和毕业项目。
- **14 篇源码文章**：从 Element 与更新入口，到 Fiber、调度、SSR/RSC、DevTools 和构建边界。
- **14 个 TSX Demo**：可直接复制进普通 React 项目；真实 React 实验与简化教学模型明确区分。
- **15 张本地 SVG 示意图**：无外链图床，支持离线阅读。

## 先修要求与学习顺序

| 阶段 | 前置知识 | 建议顺序 | 完成标准 |
| --- | --- | --- | --- |
| 入门 | HTML、CSS、JavaScript 函数与数组 | [学习路线](01-react-learning/README.md) 01—04 | 能独立实现组件、受控表单与不可变状态更新 |
| 进阶 | 会用 `useState`、能读懂 props 与事件 | 05—08 | 能设计 Hooks、状态归属、请求状态和路由结构 |
| 高级 | 理解 Promise、闭包、浏览器事件循环 | 09—12 | 能测量性能、处理并发、编写行为测试并完成项目 |
| API 补全 | 已能完成常规业务页面 | 13—15 | 掌握 Actions、高级模式与自定义 Hook |
| 工程化 | 了解 npm、HTTP 基础与构建工具 | 16—17 | 能处理安全、升级、代码分割与生态选型 |
| 源码 | ES Module、树/链表、栈、位运算基础 | [源码路线](02-react-source/README.md) 00—13 | 能沿一次更新解释 render/commit、Lane、Scheduler 和宿主边界 |

源码部分统一固定到 **React `v19.2.0`，commit `ae74234e`**。这是一条可复现的学习基线，不把后续版本或 Canary 行为混入结论。

## 目录结构

```text
.
├── 00-knowledge-map.md           # 全知识点清单与 API 速查
├── 01-react-learning/            # 17 篇使用与工程文章（原始 Markdown）
├── 02-react-source/              # 14 篇源码分析文章（原始 Markdown）
├── examples/                     # 14 个独立 TSX Demo 与 Vite 实验工程
├── diagrams/                     # 本地 SVG 架构图与流程图
├── content/                      # 由原始 Markdown 生成的带 frontmatter 文章
├── blog/                         # 零依赖静态站构建器与同步脚本
├── site-assets/demos/            # 14 个离线打包的独立 Demo 页面
├── docs/                         # 构建产物，GitHub Pages 直接发布此目录
└── README.md
```

## 推荐使用方法

1. 按顺序阅读主题文章，先看“问题与心智模型”，不要从 API 背诵开始。
2. 打开文章链接的 [Demo](examples/README.md)，先预测结果，再操作并修改一个参数。
3. 完成文末练习与自测题，再用 [知识点清单](00-knowledge-map.md) 查漏补缺。
4. 学习使用层后进入源码层，沿着“一次更新如何进入 React”建立完整调用链。
5. 最后用毕业项目把路由、状态、请求、性能、测试与可访问性串起来。

## Demo 如何运行

`examples` 已包含 React 19.2、TypeScript 和 Vite 配置，并提供 14 个实验的统一切换入口：

```bash
cd examples
npm install
npm run dev
```

默认访问 `http://localhost:5173`。每个 Demo 也可单独复制到其他 React 项目，详细说明见 [examples/README.md](examples/README.md)。

## 构建静态站

站点配置在 `blog.config.mjs`，构建产物在 `docs/`，仓库已开启 GitHub Pages：推送到 `main` 后由 Pages 自动从 `/docs` 发布，约 1 分钟内可在[线上地址](https://pengqinping.github.io/react-blog/)看到更新。文章与 Demo 的重新生成流程：

```bash
# 1. 把 examples 下的 14 个 TSX Demo 打包成独立 HTML（React 19.2 与样式全部本地化）
cd examples && npx vite build --config vite.demo.config.ts && cd ..

# 2. 从原始 Markdown 同步到 content/：补 frontmatter、重写站内链接、绑定对应 Demo
python3 blog/prepare-content.py

# 3. 构建站点并校验相对链接
node blog/build.mjs
node blog/check-links.mjs docs
```

本地预览：`python3 -m http.server 8080 --directory docs`。新增文章写进 `01-react-learning/` 或 `02-react-source/` 后跑第 2、3 步；新增 Demo 先在 `examples/gen-demo-pages.py` 的 `DEMOS` 列表登记，再跑第 1 步。

## 发布到 GitHub Pages

仓库 `pengqinping/react-blog` 已在 Settings → Pages 中配置为 `main` 分支的 `/docs` 目录；`docs/.nojekyll` 保证静态文件不经 Jekyll 处理。日常发布顺序：

```bash
# 修改文章或 Demo 后，先按上一节重建并校验 docs/
git add docs/ content/ site-assets/ examples/ blog/ README.md
git commit -m "更新 React 博客内容与站点"
git push origin main
```

推送后 Pages 自动重新部署，线上地址不变。若只调整文案或配置，也可只提交对应文件；只要线上内容变化，就必须把重新生成的 `docs/` 一起提交。

## 覆盖边界

- 覆盖现代 React 的核心使用方式、内部渲染管线、浏览器 SSR/RSC 概念和常见工程问题。
- RSC、Server Components、部分预渲染等能力依赖框架与构建协议；普通 `createRoot` 项目不会自动获得这些能力。
- React Compiler 是可选工具；View Transitions 等未在 19.2 稳定基线中开放的 API 不作为默认生产方案。
- 源码 Demo 是帮助理解数据结构和流程的模型，不会冒充 React 私有实现。

## 官方参考

- [React 学习文档](https://react.dev/learn)
- [React API 参考](https://react.dev/reference/react)
- [React 19.2 发布说明](https://react.dev/blog/2025/10/01/react-19-2)
- [React v19.2.0 源码](https://github.com/facebook/react/tree/v19.2.0)
