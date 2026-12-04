// 站点配置：改这里就能改整站外观与结构
export default {
  site: {
    title: "React 从入门到源码",
    subtitle: "17 篇使用与工程实践 + 14 篇源码分析，沿一次更新读懂 React",
    description: "一套覆盖 React 使用、组件设计、工程实践、并发原理与源码实现的 Markdown 学习资料，固定 React v19.2.0 源码基线。",
    logo: "R",
    footer: [
      "React 从入门到源码 · Markdown 原文与交互 Demo 均可离线阅读",
      "源码结论固定 React v19.2.0 / ae74234e",
    ],
    lang: "zh-CN",
  },

  // GitHub Pages 从 main 分支 /docs 发布时最省事
  outDir: "docs",
  assetsDir: "blog/assets",
  demosDir: "site-assets/demos",

  // 文章的相对图片链接保持不变，图片目录按原层级复制进产物
  imageRewrite: [],
  copyDirs: [
    { from: "diagrams", to: "diagrams", ext: [".svg"] },
    { from: "site-assets/examples", to: "examples", ext: [".tsx", ".md"] },
  ],

  levelColors: {
    基础: "green",
    进阶: "blue",
    高级: "purple",
  },

  collections: [
    {
      id: "learning",
      title: "使用与工程",
      navLabel: "入门教程",
      pageTitle: "React 使用与工程实践",
      subtitle: "从 JSX、状态与 Hooks 到 Actions、性能与工程化",
      intro: "17 篇文章按「成品先行 → 最小起步 → 问题驱动 → 验证闭环」组织，每篇都配可操作的实验与折叠答案。",
      dir: "content/learning",
      badge: { type: "level" },
      tocLevels: [2, 3],
      nextLink: { collection: "source", label: "进入源码分析 →" },
    },
    {
      id: "source",
      title: "源码解析",
      navLabel: "源码解析",
      pageTitle: "React 源码分析：沿一次更新深入运行时",
      subtitle: "固定 React v19.2.0，从 Element 追到构建与 Renderer 边界",
      intro: "14 篇文章以「先看现象 → 定位源码路径 → 精选短代码 → 断点验证」为线索，保留完整知识点与官方链接。",
      dir: "content/source",
      badge: { type: "fixed", text: "v19.2.0", style: "dark" },
      tocLevels: [2, 3],
    },
    {
      id: "guide",
      title: "路线地图",
      navLabel: "路线地图",
      pageTitle: "学习路线与知识地图",
      subtitle: "先修要求、阅读顺序与知识点速查",
      intro: "从这里确认学习顺序，或用知识点清单查漏补缺。",
      dir: "content/guide",
      cardBadge: null,
      tocLevels: [2],
      cardLabel: "查看 →",
    },
  ],
};
