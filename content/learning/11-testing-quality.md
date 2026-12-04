---
title: "测试、可访问性与发布质量"
slug: "11-testing-quality"
order: 11
level: 高级
summary: "为什么测试应断言用户能完成的事，而不是内部 state 或 render 次数"
---

你会学到：

- 为什么测试应断言用户能完成的事，而不是内部 state 或 render 次数
- 如何按 role、label、text 的顺序查询，并把可访问性变成日常检查
- 怎样用可控 Promise 覆盖保存中、失败与重试路径
- StrictMode、mock 边界和生产预览分别验证什么

## 先看看你要做出来的东西

一个任务输入组件，测试要保护四条用户故事：

| 用户动作 | 可观察结果 |
| --- | --- |
| 空标题点“添加任务” | 出现错误提示，输入标记 `aria-invalid`，不调用保存 |
| 输入标题并提交，保存未完成 | 按钮变“保存中…”且禁用，状态区播报“正在提交” |
| 保存失败 | 错误出现、草稿保留、可以再次提交 |
| 用键盘打开筛选菜单 | Tab 聚焦、方向键移动、Escape 关闭并归还焦点 |

测试的目标不是证明“组件函数被调用过”，而是保护用户能完成的事。React 19.2 中渲染、Effect 与 Transition 都可能异步推进，因此测试必须等待可观察结果，而不是猜测内部经过了几次 render。

## 第 1 步：搭好测试环境

本站依赖 React Testing Library、`@testing-library/user-event`、`@testing-library/jest-dom`、jsdom 与 Vitest。测试环境必须明确使用 jsdom，并加载 jest-dom 匹配器；后者提供 `toBeDisabled`、`toHaveAccessibleName`、`toBeVisible` 等以用户结果为中心的断言。

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    css: true,
  },
});
```

```ts
// tests/setup.ts
import '@testing-library/jest-dom/vitest';
```

React Testing Library 的 `render` 与用户事件封装了 `act` 所需环境，通常不需要每个测试手动调用 `act`。只有直接触发异步 Promise、定时器或绕过库的更新时，才考虑 `await act(async () => { ... })`。看到 “not configured to support act” 时，先检查 setup 和环境，而不是关闭警告掩盖问题。

## 第 2 步：让组件先提供可观察的结果

```tsx
import { useState } from 'react';

type Props = { onSave: (title: string) => Promise<void> };

export function TaskComposer({ onSave }: Props) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) {
      setSaved(false);
      setError('请输入任务名称');
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await onSave(clean);
      setTitle('');
      setSaved(true);
    } catch {
      setError('保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="task-title">任务名称</label>
      <input id="task-title" value={title} onChange={e => {
        setTitle(e.target.value);
        setSaved(false);
      }} aria-invalid={Boolean(error)} aria-describedby={error ? 'task-error' : undefined} />
      <button type="submit" disabled={saving}>{saving ? '保存中…' : '添加任务'}</button>
      {error && <p id="task-error" role="alert">{error}</p>}
      {saving && <p role="status">正在提交</p>}
      {saved && <p role="status">已保存</p>}
    </form>
  );
}
```

组件自己提供可访问名称、错误关联和状态播报。测试不需要知道 `title` state 是否存在，只需验证用户看得到的结果。这也说明“可测试性”往往就是“可访问性”：一个按钮如果只能靠 `data-testid` 找到，通常意味着它缺少可访问名称。

## 第 3 步：测试行为、异步与失败路径

下面的测试使用内存数据源，不请求不存在的 API。第一次验证空标题不会保存；第二次手动控制 Promise，验证保存中禁用按钮，并在异步完成后断言成功；第三次验证失败后可重试。手动控制 Promise 时用 `act` 包住 resolve/reject，确保关联更新在断言前处理完。

```tsx
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TaskComposer } from './TaskComposer';

const tasks: string[] = [];
async function saveInMemory(title: string) {
  await Promise.resolve();
  tasks.push(title);
}

describe('TaskComposer', () => {
  it('空标题显示错误且不保存', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(saveInMemory);
    render(<TaskComposer onSave={onSave} />);

    await user.click(screen.getByRole('button', { name: '添加任务' }));
    expect(screen.getByRole('alert')).toHaveTextContent('请输入任务名称');
    expect(screen.getByLabelText('任务名称')).toHaveAttribute('aria-invalid', 'true');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('等待保存完成后显示成功并清空输入', async () => {
    const user = userEvent.setup();
    let finish!: () => void;
    const onSave = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<TaskComposer onSave={onSave} />);

    await user.type(screen.getByLabelText('任务名称'), '写毕业项目{Enter}');
    expect(onSave).toHaveBeenCalledWith('写毕业项目');
    expect(screen.getByRole('button', { name: '保存中…' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('正在提交');

    await act(async () => { finish(); });
    expect(await screen.findByRole('status')).toHaveTextContent('已保存');
    expect(screen.getByLabelText('任务名称')).toHaveValue('');
  });

  it('保存失败后保留输入并允许重试', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    render(<TaskComposer onSave={onSave} />);

    const input = screen.getByLabelText('任务名称');
    await user.type(input, '检查发布清单{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('保存失败，请重试');
    expect(input).toHaveValue('检查发布清单');

    await user.click(screen.getByRole('button', { name: '添加任务' }));
    expect(await screen.findByRole('status')).toHaveTextContent('已保存');
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});
```

查询顺序就是可访问性顺序：优先 `getByRole` 与可访问名称，其次 `getByLabelText`；图片可用 `getByAltText`，普通文本用 `getByText`，`data-testid` 是最后手段。同步查询与异步查询不能混用：`getByRole` 用于当前已存在且应当唯一的元素，`queryByRole` 用于断言不存在，`findByRole` 返回 Promise 并重试。

不要用任意 `sleep` 等待异步结果；它会让测试忽快忽慢。`findByRole` 等待可观察条件，`waitFor` 适合需要多次重试的断言。若等待超时，打印 DOM、检查 Promise 是否真的 resolve、错误是否落入 ErrorBoundary，而不是一味加大 timeout。

## 第 4 步：键盘测试与可访问性

鼠标点击通过不代表键盘可用。原生 `button` 已支持 Enter/Space；自定义菜单、标签页、Combobox 不会自动获得方向键行为。下面实现一个最小筛选菜单，并测试它的键盘契约。

```tsx
import { useEffect, useRef, useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

const filters = ['全部', '未完成', '已完成'];

export function FilterMenu() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open) items.current[active]?.focus();
  }, [open, active]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div>
      <button ref={trigger} aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(value => !value)}>筛选：{filters[active]}</button>
      {open && (
        <div role="menu" aria-label="任务筛选" onKeyDown={event => {
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const next = event.key === 'Home' ? 0
              : event.key === 'End' ? filters.length - 1
              : (active + (event.key === 'ArrowDown' ? 1 : -1) + filters.length) % filters.length;
            setActive(next);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            close();
          }
        }}>
          {filters.map((filter, index) => (
            <button key={filter} role="menuitemradio" aria-checked={active === index}
              ref={node => { items.current[index] = node; }}
              onFocus={() => setActive(index)} onClick={() => { setActive(index); close(); }}>
              {filter}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

it('键盘可以打开、移动、确认和退出菜单', async () => {
  const user = userEvent.setup();
  render(<FilterMenu />);
  const trigger = screen.getByRole('button', { name: '筛选：全部' });

  await user.tab();
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}{ArrowDown}');
  expect(screen.getByRole('menuitemradio', { name: '未完成' })).toHaveFocus();
  await user.keyboard('{End}');
  expect(screen.getByRole('menuitemradio', { name: '已完成' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}{Home}{Enter}');
  expect(screen.getByRole('button', { name: '筛选：全部' })).toHaveAttribute('aria-expanded', 'false');
});
```

这里断言焦点而不是只数 `li`，因为焦点顺序正是键盘用户的实际体验。可访问性还包括 label、标题层级、对比度、焦点可见、错误关联和动态消息。jsdom 不理解真实布局、颜色对比或屏幕阅读器行为，所以自动化之外仍需键盘走查和浏览器检查。

## 第 5 步：StrictMode、mock 与生产构建

在根节点启用 `<StrictMode>`。开发模式会额外检查纯渲染，并对初始 Effect 执行一次额外的 setup/cleanup。若订阅没有清理、请求重复创建、渲染时修改外部数组，测试会暴露不稳定行为。应该修复缺少清理的 Effect，而不是关闭 StrictMode。Activity hidden 同样会清理 Effects，可视为一次真实的断开/重连演练。

测试中的 mock 要接近边界契约，但不要复制全部业务实现。内存 mock 适合增删改查、竞态和失败注入；网络层使用可控 Promise 即可。StrictMode 下 Effect 可能 setup 两次，测试不应假设请求恰好一次。若业务要求去重，应在请求缓存层验证，而不是删除测试中的重试。

生产质量需要分层验证：`npm run lint` 检查规则，`npm test` 验证行为，`npm run build` 同时完成 TypeScript 检查与 Vite 构建，再用 `npm run preview` 打开生产产物做冒烟测试。开发服务器通过不代表生产包通过：检查路由直达、环境变量、资源路径、懒加载 chunk、错误提示和控制台。

不同测试回答不同问题：纯 reducer 测试验证状态转移，成本低、定位快；组件测试验证表单、焦点与反馈；集成测试让路由、数据层和页面共同工作；少量真实浏览器测试负责布局、下载与部署路径。一条可靠的回归测试应该能在修复前失败、修复后通过，并明确对应一个用户风险。覆盖率可以提示未测分支，但百分百覆盖不代表断言有效。把检查写进本地命令与持续集成，任何一步失败都阻止合并。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 测试内部 state 最准确 | 用户不依赖 state 名称，过度耦合会让重构代价很高 |
| 等待 500ms 最稳定 | 它只是延迟失败；应等待可观察结果 |
| 每个异步测试都手动 `act` | RTL 与 userEvent 已处理大部分场景，重复包装反而干扰调度 |
| 快照覆盖一切 | 大快照容易被无脑接受，掩盖键盘与异步路径缺失 |
| 生产测试可以替代 StrictMode | 两者检查的是不同方面 |

## 配套实验

先运行现有测试建立绿灯基线。把 `TaskComposer` 的保存 Promise 改为延迟完成，依次运行同步 `getByRole`、错误 `await` 和 `findByRole`，比较失败信息。再用键盘完成整个添加任务流程，不碰鼠标。最后故意移除订阅清理，观察 StrictMode 下的双份资源，再修复并补一条卸载清理测试。

## 小挑战

### 挑战 1：名称重复失败

给 `TaskComposer` 增加“名称重复”失败，测试错误提示、输入保留和再次提交。

<details>
<summary>参考思路</summary>

让 `onSave` 第一次 reject 一个带业务码的错误，组件映射为“名称已存在”。测试断言 `role="alert"` 的文本与输入值仍在，然后修改标题并重新提交。

</details>

### 挑战 2：旧请求晚到

用可控 Promise 写一个竞态测试，断言新结果不被旧结果覆盖。

<details>
<summary>参考思路</summary>

保存两个请求的序号，先 resolve 新请求再 resolve 旧请求；断言界面仍是新结果。测试的是数据层/请求 Hook 的规则，不是 React 的调度细节。

</details>

### 挑战 3：把 testid 改成语义查询

把三个测试从 `getByTestId` 改成 role/label 查询，记录因此发现的语义问题。

<details>
<summary>参考思路</summary>

找不到按钮名称时通常缺 label 或 `aria-label`；找不到错误提示时可能缺 `role="alert"` 或与输入框的 `aria-describedby` 关联。修组件，不要退回 testid。

</details>

## 自测题

1. `getByRole`、`queryByRole`、`findByRole` 应分别在什么时候使用？
2. 为什么 `userEvent.type` 比直接 `fireEvent.change` 更接近真实输入？
3. StrictMode 下 Effect 执行两次，正确的修复方向是什么？
4. jsdom 能证明颜色对比度和真实焦点布局没有问题吗？
5. 构建成功为什么还要测试生产预览？

<details>
<summary>查看答案</summary>

1. 当前存在用 `get`，断言不存在用 `query`，异步出现用 `find`。
2. 它模拟聚焦、键盘/输入事件与交互检查，而非只派发一个底层事件。
3. 检查渲染纯度与 Effect 清理，让 setup/cleanup/setup 保持等价正确。
4. 不能，需要真实浏览器与人工/专用工具检查。
5. 生产包在优化、环境变量、资源路径和运行时行为上可能与开发服务器不同。

</details>

## 官方参考

- [act](https://react.dev/reference/react/act)
- [StrictMode](https://react.dev/reference/react/StrictMode)
- [Testing Library 查询指南](https://testing-library.com/docs/queries/about)
- [userEvent 介绍](https://testing-library.com/docs/user-event/intro)

## 小结

高质量测试更像用户故事：布置环境、执行动作、断言界面。语义化查询把可访问性变成日常检查，可控 Promise 覆盖异步和失败路径，StrictMode 检查清理与纯度。生产构建和预览验证的是另一组风险，不能互相替代。

上一篇 [并发 React](10-concurrent-react.html) 解释了可中断渲染与 Activity。下一篇 [毕业项目](12-capstone.html) 把状态、请求、路由、性能与测试收束成一个可维护的应用。
