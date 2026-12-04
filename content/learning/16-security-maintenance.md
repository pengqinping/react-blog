---
title: "安全与维护：让 React 应用经得住升级和真实流量"
slug: "16-security-maintenance"
order: 16
level: 进阶
summary: "React 默认转义覆盖了什么，危险 URL 与原始 HTML 为什么仍需治理"
---

你会学到：

- React 默认转义覆盖了什么，危险 URL 与原始 HTML 为什么仍需治理
- Actions 不是权限边界，写操作为什么还要 CSRF、鉴权与幂等
- SSR/hydration 首屏一致性的常见破坏源
- 错误监控、性能预算和 React 18 → 19.2 的升级顺序

## 先看看你要做出来的东西

一个演示页面，把安全边界变成可见行为：

| 输入/操作 | 结果 |
| --- | --- |
| `javascript:alert(1)` 作为链接 | 渲染为普通文本，不生成 `href` |
| `<img src=x onerror=...>` 作为富文本 | 危险标签被移除，只保留白名单内容 |
| 提交表单 | 携带 CSRF token，失败不显示为成功 |
| 模块渲染抛错 | 显示“模块加载失败”，并上报 release 信息 |
| 点击“加载面板” | 延迟加载代码，Suspense 显示等待提示 |

“页面能跑”与“应用可维护”之间隔着很多非功能工作：不可信内容会不会执行、写操作是否可重放、SSR 是否一致、线上错误能否定位、升级是否破坏旧假设。React 负责渲染与交互，不会替应用完成鉴权、CSRF、内容治理或性能治理。本文以 React 19.2.0 为基线。

## 第 1 步：先识别信任边界

JSX 中的文本默认按文本转义，`<img src={userValue}>` 不会因此自动变成安全 URL。`dangerouslySetInnerHTML` 会把字符串当 HTML 插入，是明确的高风险出口，只应用于经过可靠净化或完全可信的内容。不要用正则删几个危险标签就宣称完成净化：HTML 解析规则复杂，属性、SVG、URL scheme 和嵌套结构都可能绕过简化规则。

```tsx
function safeHref(value: string): string | undefined {
  try {
    const url = new URL(value, window.location.origin);
    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:') {
      return url.href;
    }
  } catch {
    // 非法 URL 不渲染为链接。
  }
  return undefined;
}

function SafeLink({ href, children }: { href: string; children: ReactNode }) {
  const safe = safeHref(href);
  return safe ? <a href={safe}>{children}</a> : <span>{children}</span>;
}
```

生产方案应使用维护良好的净化库，按业务设置标签和属性白名单，并在服务端内容进入系统时处理。客户端防御与 CSP 是额外层，不能替代净化。对 Markdown 先解析再净化，同时限制链接协议、图片域名与原始 HTML；不要在净化前拼字符串。错误信息也不要回显大段不可信 HTML。

URL 要区分用途：跳转链接只允许 `http:`、`https:` 和确有需要的 `mailto:`，拒绝 `javascript:`、`data:` 等危险 scheme；相对地址仍要规范化，防止协议相对或异常编码绕过。上传文件应由服务端验证内容与大小，并使用独立域名或隔离存储。密钥和 token 不要放入客户端 bundle。

> **注意**
> 下面的 `sanitizeTeachingHtml` 只展示“解析后删改白名单”的思路，不处理所有浏览器差异，不应作为生产净化器：

```tsx
function sanitizeTeachingHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const allowed = new Set(['P', 'STRONG', 'EM', 'A']);
  for (const element of Array.from(doc.body.querySelectorAll('*'))) {
    if (!allowed.has(element.tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    for (const attribute of Array.from(element.attributes)) {
      const keep = element.tagName === 'A' && attribute.name === 'href';
      if (!keep) element.removeAttribute(attribute.name);
    }
    if (element.tagName === 'A') {
      const href = safeHref(element.getAttribute('href') ?? '');
      if (!href) element.removeAttribute('href');
      else {
        element.setAttribute('href', href);
        element.setAttribute('rel', 'noopener noreferrer');
      }
    }
  }
  return doc.body.innerHTML;
}
```

## 第 2 步：Actions 不是权限边界

Action 是 React 的提交机制，不会自动抵御 CSRF，也不会自动做幂等。服务端必须验证会话、角色、资源归属和参数范围；隐藏字段、按钮名称、客户端 `disabled` 都可被伪造。

基于 Cookie 的认证要配置 `SameSite`、`Secure`、`HttpOnly`，并对写操作实施 CSRF token 或经过验证的 Origin/Referer 检查。接入 Actions 后，网络请求仍必须携带服务端要求的凭证和 token。重要操作使用幂等键并让服务端去重；`AbortController` 只能中止客户端等待，不能撤销已经发生的写入。Server Function 是公开可调用的端点，不是“前端私有函数”，每个入口都要授权和限流。

```tsx
import { useState, type FormEvent } from 'react';

function SecureUpdate({ csrfToken }: { csrfToken: string }) {
  const [message, setMessage] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/profile', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'x-csrf-token': csrfToken },
        body: data,
      });
      if (!response.ok) throw new Error('更新失败');
      setMessage('已保存');
    } catch {
      setMessage('保存失败，请重试');
    }
  }
  return (
    <form onSubmit={submit}>
      <label>显示名<input name="displayName" maxLength={40} /></label>
      <button type="submit">保存</button>
      <p role="status">{message}</p>
    </form>
  );
}
```

示例中的 token 只是占位，实际应由受信任的服务端会话流程生成。

## 第 3 步：SSR 首屏一致，后续再交互

SSR 输出初始 HTML，hydration 让 React 接管这棵树。首轮客户端渲染必须与服务器一致，否则内容错位，严重时整棵树重新渲染。常见来源是 `Date.now()`、`Math.random()`、本地时区、浏览器存储和仅客户端存在的 API。把动态值放到 Effect，或使用确定性 seed；确实无法一致的文本节点应极局部使用 `suppressHydrationWarning`，不要从根节点全局压制。

服务端代码不能使用 `window`、`document` 或读取用户隐私存储。SSR 与 CSR 的数据权限要一致，服务端返回的数据不能比用户权限更多。流式渲染应设置有意义的 Suspense fallback 与错误边界。若使用 Server Functions 支持无 JS 表单，关闭 JavaScript 后也必须完成校验、授权和错误反馈。

## 第 4 步：错误、事件与请求不是一张网

Error Boundary 捕获渲染、提交和生命周期错误，并应把错误与组件栈送到监控平台；普通事件处理器、异步定时器和手动 Promise 仍需 `try/catch`。全局 `error`、`unhandledrejection` 能补充未捕获异常，但不能替代 Error Boundary。

```tsx
import { Component, type ReactNode } from 'react';

class ReportingBoundary extends Component<
  { children: ReactNode; release: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) {
    void fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        release: this.props.release, name: error.name, message: error.message,
      }),
    }).catch(() => undefined);
  }
  render() {
    return this.state.failed
      ? <p role="alert">模块加载失败，请刷新重试。</p>
      : this.props.children;
  }
}
```

上报时附 release 版本、路由、组件栈和少量去标识化上下文，设置采样与去重。用户输入、完整 token 和响应正文可能包含敏感数据，不要直接上传。资源加载失败和 API 错误分别记录状态码、耗时和重试结果；前端“看起来成功”不能替代业务对账。

## 第 5 步：性能预算、代码分割与依赖

预算应绑定真实用户指标：首屏 JS 压缩上限、LCP 的 p75 目标、交互延迟和 API p95。数值来自设备与网络画像，不是照搬通用数字。每次 PR 对比产物大小，超出预算时明确通过业务理由，而不是悄悄抬高阈值。

代码分割优先按路由和高成本功能边界，不在小组件上碎成几十个请求。`lazy` 延迟代码，`Suspense` 处理等待，预加载改善下一次导航；服务器组件体系中的 bundle 边界不等同于客户端 lazy。重复依赖、过大的日期库或图标集合常常比一次 `memo` 优化更有收益。性能分析先找长任务、重复渲染和网络瀑布，再决定工具。

```tsx
const HeavyPanel = lazy(() => Promise.resolve({
  default: () => <section><h2>延迟加载的面板</h2></section>,
}));
```

## 第 6 步：React 18 → 19.2 升级路径

先锁版本并阅读目标版本变更，保持 React 与 React DOM 主版本一致，再升级测试环境、类型和构建工具。React 19 把根挂载统一为 `createRoot`；遗留 `ReactDOM.render` 应迁移，避免混用两个根系统。`react-dom/test-utils` 的 `act` 迁到 `react`，测试配置也要调整。

ref 相关变化需要重点检查：函数组件可直接接收 ref，旧 `forwardRef` 不必全部删除，但新组件不要叠加两种模式；ref 回调现在可以返回清理函数，清理时机必须正确。`useFormState` 更名为 `useActionState`；Actions 与表单自动重置可能改变旧提交逻辑。删除或调整废弃 API、字符串 ref、默认 props 等旧模式，并检查严格模式下 Effect 的重复连接清理。

不要一次性升级 React、路由、状态库、元框架和 Node 版本。每步运行 lint、类型、单测、关键路径 E2E 与 SSR smoke test，保留回滚版本。依赖使用精确或受控范围，提交锁文件，用 `npm ci` 一类可复现安装；锁文件能固定依赖图，不能保证依赖没有漏洞。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| React 自动转义就阻止了所有 XSS | 危险出口主要在原始 HTML、URL、注入样式和第三方脚本 |
| 把 Server Function 当私有 API | 忽略授权、参数校验、限流与幂等 |
| 用 `suppressHydrationWarning` 掩盖整页随机内容 | 修正首屏不一致的来源，局部使用 |
| 部署错误监控 SDK 就认为闭环完成 | 异常、拒绝、资源失败和业务失败需分别治理 |
| 升级时直接删除所有 `memo` | 优化策略应依据编译器和真实剖析结果 |
| 锁文件不提交或 CI 随意更新 | 构建结果不可复现 |

## 配套实验

1. 在 `SafeLink` 中依次输入 `javascript:alert(1)`、`data:text/html,x`、`https://example.com`，观察渲染结果。
2. 给 `sanitizeTeachingHtml` 输入 `<img src=x onerror=alert(1)>` 和 `<a href="javascript:...">`，确认危险节点与协议被移除，再研究成熟库为何仍不可替代。
3. 关闭网络后提交 `SecureUpdate`，观察错误提示；同时在服务端模拟 403，确认客户端不会把失败显示为成功。
4. 对 SSR 页面分别使用固定时间和本地时间，比较首屏文本；再将随机值放进 Effect。
5. 用 bundle analyzer 找出最大 chunk，按路由拆一次并记录首屏与导航指标，不只看总包体积。

## 小挑战

### 挑战 1：列出信任边界

为一页用户输入内容列出“来源、出口、治理方式”，标出哪些需要净化、哪些只需转义。

<details>
<summary>参考思路</summary>

来源包括表单、URL 参数、第三方 API；出口包括文本节点、属性、`dangerouslySetInnerHTML`、样式和跳转。文本节点由 React 转义，原始 HTML 必须净化，URL 必须白名单校验。

</details>

### 挑战 2：区分错误上报路径

让渲染错误、按钮回调异常、API 失败分别走不同处理路径。验收标准：三类错误都有用户可见反馈，且上报内容不同。

<details>
<summary>参考思路</summary>

渲染错误进 Error Boundary；事件处理器用 `try/catch` 更新错误状态；请求失败由数据层表达为 error 状态。全局监听只作补充。

</details>

### 挑战 3：制定升级检查单

写出 React 18 → 19.2 的五步升级检查单，包含回滚条件。

<details>
<summary>参考思路</summary>

锁版本与范围 → 同步 React DOM 与类型 → 迁移 `createRoot`/`act`/ref → 检查 Actions 与废弃 API → 逐步跑 lint、类型、单测、E2E 与 SSR smoke。任一步不可恢复即回滚，不同时升级多套基础设施。

</details>

## 自测题

1. React Actions 能替代 CSRF 防护吗？
2. 为什么不能在 SSR render 中直接读 `localStorage`？
3. Error Boundary 能捕获 `setTimeout` 里的异常吗？
4. React 18 升级到 19.2 为什么要同步升级 React DOM？
5. 代码分割是否一定减少总下载量？

<details>
<summary>查看答案</summary>

1. 不能。Actions 只管理客户端提交行为，服务端仍需 CSRF 机制、会话校验、授权和幂等控制。
2. 服务器没有 `localStorage`，且首轮客户端结果可能不同；浏览器专属读取应放在 Effect，并考虑权限与隐私。
3. 不能。异步回调需要显式错误处理，全局监听可作为补充，但不能复现组件边界的恢复 UI。
4. 渲染器与 React 核心共享版本契约，混用主版本可能导致行为不一致和难以定位的问题。
5. 不一定。它主要减少首屏必需代码；总资源可能不变甚至因重复公共代码增加，应结合缓存、路由与预算评估。

</details>

## 小结

先识别信任边界，再补服务端约束与客户端呈现：文本由 React 转义，原始 HTML 和 URL 需专门治理，写操作永远要服务端鉴权、CSRF 与幂等。SSR 首屏必须一致，错误按渲染/事件/请求分别治理，性能预算和升级流程用可复现的检查保护。

## 相关篇

- [数据请求](07-data-fetching.html)
- [性能优化](09-performance.html)
- [测试与质量](11-testing-quality.html)
- [React 19 Actions](13-react19-actions.html)
- [高级组合模式](14-advanced-patterns.html)
- [生态边界](17-ecosystem-boundaries.html)
- [源码：SSR 与 RSC](../source/11-ssr-rsc.html)
