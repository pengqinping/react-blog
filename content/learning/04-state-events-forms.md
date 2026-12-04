---
title: "状态、事件与受控表单"
slug: "04-state-events-forms"
order: 4
level: 基础
summary: "受控输入为什么必须同时有 value 和 onChange"
demo: demos/demo-profile-form.html
demoTitle: "受控表单与校验"
---

你会学到：

- 受控输入为什么必须同时有 `value` 和 `onChange`
- 事件处理函数读到的是哪一份状态快照
- 如何用不可变更新修改对象和数组
- 校验提示为什么要从草稿直接算，而不是再存一份 state

## 先看看你要做出来的东西

一个资料表单：姓名和邮箱可以编辑，提交时显示校验错误；校验通过后保存一份“提交快照”，之后继续编辑草稿也不会改动那份快照。

| 操作 | 草稿 | 提交快照 |
| --- | --- | --- |
| 输入“小明” | 姓名：小明 | 无 |
| 提交有效资料 | 姓名：小明 | 姓名：小明 |
| 改为“小刚”，不提交 | 姓名：小刚 | 仍是“小明” |
| 再次提交 | 姓名：小刚 | 更新为“小刚” |

完整代码在第 4 步。我们先解决一个更基础的问题：输入框里的值到底由谁保存？

## 第 1 步：输入框为什么打不了字？

原生表单中，浏览器会暂时保存用户输入。React 中常见的错误是把 `value` 写死：

```tsx
<input id="name" value={name} />
```

输入框会变成只读。因为 `value` 来自 state，但没有处理函数把新值写回 state，下一次 render 又恢复成原来的快照。补上 `onChange`，回路才闭合：

```tsx
import { useState } from 'react';

export function NameField() {
  const [name, setName] = useState('');

  return (
    <div>
      <label htmlFor="name">姓名</label>
      <input
        id="name"
        value={name}
        onChange={event => setName(event.currentTarget.value)}
      />
      <p>当前草稿：{name}</p>
    </div>
  );
}
```

一个完整的受控字段有三部分：稳定的 `id` 与标签、来自 state 的 `value`、把新值写回 state 的 `onChange`。复选框用 `checked` 与 `onChange`，下拉框用 `value` 与 `onChange`，原则相同。

删除到空字符串时，`value` 就是 `''`，不要用 `undefined` 在受控与非受控之间切换。只写 `defaultValue` 则属于非受控初始值，后续值主要由 DOM 自己维护，React 无法持续提供同一份数据源。

## 第 2 步：为什么 setter 之后还是旧值？

点击、输入、提交都是事件。事件处理函数读取本次 render 的状态快照，执行逻辑，再调用 setter 请求更新。setter 不会改变当前函数里的常量，也不会立刻改写页面。

```tsx
function handleClick() {
  console.log(count);        // 本次 render 的旧值
  setCount(count + 1);
  console.log(count);        // 仍是旧值
}
```

新快照要到下一次 render 才出现。同一事件里连续调用多个 setter，React 会自动批处理。若写三次 `setCount(count + 1)`，三次都基于同一个旧值，最终只增加一：

```tsx
function handleTriple() {
  setCount(count + 1);
  setCount(count + 1);
  setCount(count + 1);
}
```

改成函数式更新，让 React 把队列中的前一次结果作为后一次输入：

```tsx
function handleTriple() {
  setCount(currentCount => currentCount + 1);
  setCount(currentCount => currentCount + 1);
  setCount(currentCount => currentCount + 1);
}
```

批处理不是把事件丢掉，而是把同一轮更新合并成一次更连贯的提交，避免无关的中间画面。React 19.2 使用现代 `createRoot` 时，许多原生事件触发的更新也会自动批处理；但跨过 `await`、定时器或外部回调后，不要凭感觉假定所有更新仍在同一批。需要强制同步提交时才有 `flushSync` 这类例外工具，日常表单不需要它。

React 事件用 `onClick={handleClick}` 传函数，而不是字符串。提交表单时要阻止浏览器默认的页面刷新：

```tsx
function handleSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  // 这里读取 state，执行提交逻辑
}
```

React 提供合成事件接口，并在根容器附近委托处理大量事件。事件对象不再像旧版 React 那样被池化，但 `currentTarget` 仍只适合在同步处理过程中使用。提交时请读取 state，不要延迟保存整个事件对象。`onChange` 对文本输入通常在值每次变化时触发，语义比原生 `change` 更接近连续输入。

## 第 3 步：创建下一份数据，而不是改旧的

直接修改对象或数组，再传回同一个引用，会破坏新旧快照的区分，也让依赖引用变化的组件难以正确更新。

```tsx
// 错：修改了当前 state 对象
profile.name = '小明';

// 对：创建新对象，复制未变化字段
export function renameProfile(profile: Profile, name: string): Profile {
  return { ...profile, name };
}
```

嵌套结构只复制被修改的这一层还不够。修改地址中的城市时，需要同时创建新的地址对象和用户对象；未变化的数据可以继续共享，不必深拷贝整棵树。

数组更新也遵循同一原则：

```ts
type Task = {
  taskId: string;
  title: string;
  done: boolean;
};

export function addTask(tasks: Task[], task: Task): Task[] {
  return [...tasks, task];
}

export function renameTask(tasks: Task[], taskId: string, title: string): Task[] {
  return tasks.map(task =>
    task.taskId === taskId ? { ...task, title } : task,
  );
}

export function removeTask(tasks: Task[], taskId: string): Task[] {
  return tasks.filter(task => task.taskId !== taskId);
}
```

`map` 中未命中的行保持原引用，命中的行创建新对象；`filter` 返回新数组；展开语法在末尾追加。不要 `push` 当前 state，也不要 `tasks[index].title = title`。列表 key 仍应使用 `taskId`。

## 第 4 步：把表单拼起来

下面的 `ProfileForm.tsx` 用一个 `profile` 对象保存草稿。校验结果在 render 中同步计算，不需要 Effect。`hasSubmitted` 只控制何时显示错误，`submittedProfile` 保存已经提交的快照。

```tsx
import { useState, type FormEvent } from 'react';

type ProfileDraft = {
  name: string;
  email: string;
  bio: string;
};

type ProfileField = keyof ProfileDraft;

const emptyProfile: ProfileDraft = {
  name: '',
  email: '',
  bio: '',
};

export function ProfileForm() {
  const [profile, setProfile] = useState<ProfileDraft>(emptyProfile);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [submittedProfile, setSubmittedProfile] =
    useState<ProfileDraft | null>(null);
  const [saveCount, setSaveCount] = useState(0);

  const nameError = profile.name.trim().length >= 2
    ? ''
    : '姓名至少需要 2 个字符';
  const emailError = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())
    ? ''
    : '请输入有效的邮箱地址';

  function updateField(field: ProfileField, value: string) {
    setProfile(currentProfile => ({
      ...currentProfile,
      [field]: value,
    }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHasSubmitted(true);

    if (nameError || emailError) {
      return;
    }

    setSubmittedProfile({
      name: profile.name.trim(),
      email: profile.email.trim(),
      bio: profile.bio.trim(),
    });
    setSaveCount(currentSaveCount => currentSaveCount + 1);
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div>
        <label htmlFor="profile-name">姓名</label>
        <input
          id="profile-name"
          value={profile.name}
          onChange={event => updateField('name', event.currentTarget.value)}
          aria-invalid={hasSubmitted && Boolean(nameError)}
          aria-describedby={hasSubmitted && nameError ? 'profile-name-error' : undefined}
        />
        {hasSubmitted && nameError && (
          <p id="profile-name-error" role="alert">{nameError}</p>
        )}
      </div>

      <div>
        <label htmlFor="profile-email">邮箱</label>
        <input
          id="profile-email"
          type="email"
          autoComplete="email"
          value={profile.email}
          onChange={event => updateField('email', event.currentTarget.value)}
          aria-invalid={hasSubmitted && Boolean(emailError)}
          aria-describedby={hasSubmitted && emailError ? 'profile-email-error' : undefined}
        />
        {hasSubmitted && emailError && (
          <p id="profile-email-error" role="alert">{emailError}</p>
        )}
      </div>

      <div>
        <label htmlFor="profile-bio">简介</label>
        <textarea
          id="profile-bio"
          value={profile.bio}
          onChange={event => updateField('bio', event.currentTarget.value)}
        />
      </div>

      <button type="submit">保存资料</button>
      <p>已保存 {saveCount} 次</p>

      {submittedProfile && (
        <section aria-label="已提交资料">
          <h2>提交快照</h2>
          <p>{submittedProfile.name}</p>
          <p>{submittedProfile.email}</p>
          <p>{submittedProfile.bio}</p>
        </section>
      )}
    </form>
  );
}
```

`noValidate` 关闭浏览器默认校验弹窗，让示例中的自定义提示统一出现；移除它后仍要处理原生校验与提交事件之间的关系。邮箱正则只用于教学，不是完整邮箱规范。真实项目还应处理服务端错误、重复提交和可访问性反馈。

提交成功时，`submittedProfile` 与 `saveCount` 在同一个事件中更新，React 批处理它们。之后继续编辑草稿，不会自动改动已经保存的快照；再次成功提交才会生成新快照并增加保存次数。

## 常见误区

| 误区 | 正确做法 |
| --- | --- |
| 输入后直接读取 DOM 作为唯一数据源 | 用 state 驱动 value，并通过 onChange 更新 state |
| setter 后立即读取变量，认为已经变了 | 当前函数仍是旧快照，新值在下一次 render 可读 |
| 同一事件多次 `count + 1` | 使用函数式更新，依次基于最新队列值 |
| 直接 push 或修改对象属性 | 用展开、map、filter 创建新值 |
| 用 Effect 从 props 计算错误提示 | 在 render 中同步派生，避免额外状态与延迟 |
| 把所有字段拆成大量 state 才叫清晰 | 相关字段可以放入一个对象，按逻辑单位组织 |

## 配套实验：输入、校验与提交

1. 打开[资料表单 Demo](../examples/ProfileFormDemo.tsx)，点击“姓名”输入框，输入 `A`，再输入 `明`。预测每次输入后 state 与画面同步，而不是失焦后才变化。
2. 清空姓名，邮箱填 `ming@`，点击“验证并提交”。预测姓名提示至少需要 2 个字符、邮箱提示格式无效，且“提交快照”区没有新增记录。
3. 把姓名改为 `小明`，邮箱改为 `ming@example.com`，再次点击“验证并提交”。预测错误消失，快照区新增一条带提交时间的记录。
4. 成功后把姓名改成 `小刚`，先不要提交。预测输入框显示新草稿，旧快照仍是“小明”；再点“重置表单”，预测草稿清空而提交记录保留。
5. 保持有效输入，快速连续点击几次“验证并提交”。预测列表最多保留 5 条新快照，先提交的对象不被后续编辑改写。思考生产环境为什么还需要禁用重复提交或给请求编号。

## 小挑战

### 挑战 1：实时剩余字数

在示例的简介字段上加 `maxLength={80}`，并显示剩余字数。验收标准：剩余值从 `profile.bio.length` 计算，不新增 state。

<details>
<summary>参考答案</summary>

```tsx
const remaining = 80 - profile.bio.length;

<textarea
  id="profile-bio"
  maxLength={80}
  value={profile.bio}
  onChange={event => updateField('bio', event.currentTarget.value)}
/>
<p>还可以输入 {remaining} 个字符</p>
```

`maxLength` 交给浏览器限制输入，`remaining` 从草稿同步计算，不需要同步成另一份 state。

</details>

### 挑战 2：加一个受控下拉框

增加“城市”字段，用联合类型限定选项。验收标准：选项以外的值在类型检查时报错，切换后草稿显示新值。

<details>
<summary>参考答案</summary>

```tsx
type City = 'beijing' | 'shanghai' | 'shenzhen';

<select
  id="profile-city"
  value={profile.city}
  onChange={event => updateField('city', event.currentTarget.value as City)}
>
  <option value="beijing">北京</option>
  <option value="shanghai">上海</option>
  <option value="shenzhen">深圳</option>
</select>
```

`as City` 只在确认选项来自受控列表时使用；如果值来自外部请求，应先验证再断言。

</details>

### 挑战 3：重置草稿但保留提交记录

增加“重置草稿”按钮，恢复 `emptyProfile`，但不清空 `submittedProfile`。验收标准：点击后输入框清空，提交快照仍在；说明两个 setter 如何被批处理。

<details>
<summary>参考答案</summary>

```tsx
function handleReset() {
  setProfile(emptyProfile);
  setHasSubmitted(false);
}
```

两个 setter 在同一个事件里批处理，界面只显示一次清空后的状态。`submittedProfile` 完全没碰，所以旧快照保留。

</details>

## 自测题

1. 为什么受控输入同时需要 `value` 和 `onChange`？
2. `setCount(count + 1)` 在同一事件中执行三次，结果是什么？
3. 为什么不能直接 `profile.name = '小明'`？
4. 表单错误提示应该用 Effect 从 `profile` 复制一份吗？
5. 提交成功后继续编辑，为什么旧 `submittedProfile` 不变？

<details>
<summary>查看答案</summary>

1. `value` 保证画面来自 state，`onChange` 保证用户输入会写回 state，两者形成闭环。
2. 通常只增加一，因为三次读取同一个快照。函数式更新会依次得到一、二、三。
3. 这修改了当前 state 对象，破坏快照和引用比较。应创建新对象并交给 setter。
4. 通常不应该。错误规则同步依赖 `profile`，可直接在 render 中计算；额外 state 容易过时。
5. 编辑只更新 `profile` 草稿；`submittedProfile` 是另一次提交创建的快照，没有同步复制草稿的后续变化。

</details>

## 小结

事件处理函数消费当前快照并提出更新，受控表单让 state 成为输入值的唯一来源；不可变更新保留新旧数据的区别，批处理把同一轮变化合并成连贯提交。派生值直接计算，提交快照按需保存，这两条能消除大量表单问题。

上一篇可复习[组件组合与 children](03-components-composition.html)。完成实验与练习后，继续 [Hooks 深入：依赖、闭包、引用与副作用](05-hooks-deeply.html)，理解 Effect 真正应该处理什么问题。
