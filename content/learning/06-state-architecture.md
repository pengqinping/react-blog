---
title: "状态架构：放在哪，如何流转"
slug: "06-state-architecture"
order: 6
level: 进阶
summary: "如何给状态分层：局部、共享、URL、服务端、派生"
demo: demos/demo-context-cart.html
demoTitle: "Context 购物车"
---

你会学到：

- 如何给状态分层：局部、共享、URL、服务端、派生
- 状态提升到共同父组件的判断标准
- 什么时候用 reducer 集中描述状态转换
- Context 与 reducer 各管什么，怎样避免无关重渲染

## 先看看你要做出来的东西

一个课程购物车：可以加入课程、改数量、移除、清空，页面显示件数与合计。

| 动作 | 状态变化 | 显示 |
| --- | --- | --- |
| 加入“React 19.2 课程” | 新增一项，数量 1 | 1 件，¥199 |
| 再加入同一课程 | 数量变 2，不新增行 | 2 件，¥398 |
| 数量改为 0 | 走删除分支 | 空购物车 |
| 清空 | 回到初始 state | 空购物车 |

完整实现在第 3、4 步。状态管理的首要问题不是选 Redux、Zustand 还是 Context，而是：**谁拥有这份事实，谁需要读取它，哪些变化必须一起发生？**

![React 状态架构示意图](../diagrams/react-architecture.svg)

## 第 1 步：先给状态分层

| 类型 | 例子 | 推荐归属 |
| --- | --- | --- |
| 局部 UI 状态 | 弹窗是否打开、输入框焦点 | 使用它的组件或小型自定义 Hook |
| 跨组件共享状态 | 购物车、当前主题、权限 | 最近的共同父组件，必要时 Context |
| 可分享的导航状态 | 搜索词、页码、选中标签 | URL 查询参数 |
| 服务端状态 | 用户列表、库存、订单详情 | 请求层或查询缓存，不手工复制进全局仓库 |
| 派生数据 | 商品总价、筛选后的列表 | 渲染时计算，不单独存储 |

三个实用判断：**刷新页面后应该恢复吗？应该分享链接吗？应该由服务端重新确认吗？** 搜索词和页码通常应进入 URL；购物车若需跨刷新保留，应有明确的持久化策略；“提交中”绝不能靠刷新恢复。

避免冗余状态。若 `total` 能由 `items` 和价格算出，就不要同时维护三个 state 再手动同步。结账页同时显示小计、优惠和应付价格时，只有“使用哪张优惠券”需要用户选择；金额都应派生。对象更新只复制被修改路径上的对象，其余引用可以复用。

状态归属还要考虑生命周期。临时草稿不应阻止用户离开，未保存提醒可以存在；已提交订单不能因为关闭弹窗就丢失。短命交互与长期业务事实分开，能缩小 Provider 的范围。

## 第 2 步：状态提升，而不是集中

当两个兄弟组件需要同一份数据时，把状态提升到最近的共同父组件。父组件持有状态并通过 props 传递值与回调；子组件不各自保存副本。

```tsx
import { useState } from 'react';

type Course = { id: string; title: string };

function CourseList({ courses, query }: { courses: Course[]; query: string }) {
  const visible = courses.filter(course => course.title.includes(query));
  return (
    <ul>
      {visible.map(course => <li key={course.id}>{course.title}</li>)}
      {visible.length === 0 && <li>没有匹配课程</li>}
    </ul>
  );
}

export default function CourseBrowser() {
  const [query, setQuery] = useState('');
  const courses: Course[] = [
    { id: 'react', title: 'React 基础' },
    { id: 'hooks', title: 'React Hooks' },
    { id: 'router', title: 'React Router' },
  ];

  return (
    <section>
      <input
        aria-label="筛选课程"
        value={query}
        onChange={event => setQuery(event.target.value)}
      />
      <CourseList courses={courses} query={query} />
    </section>
  );
}
```

输入框拥有“用户正在输入什么”，列表拥有“如何展示”，共同父组件拥有筛选词。这里没有 `filteredCourses` state，因此不存在输入变化后列表忘记更新的窗口。提升的目标是让数据流可追踪，不是把所有状态一路提到页面根部。若深层组件都在转发同一 props（prop drilling），先调整组件边界或用 `children` 组合，再考虑 Context。

## 第 3 步：用 reducer 集中描述转换

当一个功能包含多个联动动作——加入、改数量、清空、应用优惠券——可以用 reducer 集中描述合法转换。reducer 必须是纯函数：相同输入得到相同输出，不发请求、不读写存储、不使用随机数。异步流程放在事件处理器或数据层，成功后 dispatch 明确动作。

```ts
// src/features/cart/cartReducer.ts
export type CartItem = { id: string; title: string; price: number; quantity: number };
export type CartState = { items: CartItem[] };

export type CartAction =
  | { type: 'add'; item: Omit<CartItem, 'quantity'> }
  | { type: 'setQuantity'; id: string; quantity: number }
  | { type: 'remove'; id: string }
  | { type: 'clear' };

export const initialCart: CartState = { items: [] };

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'add': {
      const existing = state.items.find(item => item.id === action.item.id);
      if (existing) {
        return {
          items: state.items.map(item =>
            item.id === action.item.id
              ? { ...item, quantity: item.quantity + 1 }
              : item,
          ),
        };
      }
      return { items: [...state.items, { ...action.item, quantity: 1 }] };
    }
    case 'setQuantity': {
      if (action.quantity <= 0) {
        return { items: state.items.filter(item => item.id !== action.id) };
      }
      return {
        items: state.items.map(item =>
          item.id === action.id ? { ...item, quantity: action.quantity } : item,
        ),
      };
    }
    case 'remove':
      return { items: state.items.filter(item => item.id !== action.id) };
    case 'clear':
      return initialCart;
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
```

动作使用 discriminated union，TypeScript 会在新增动作却忘记处理时给出约束。测试时直接调用 `cartReducer`，不需要渲染组件。若只是“打开/关闭”一个布尔值，reducer 往往只是增加仪式感；只有转换规则值得集中命名和测试时才引入它。

> **深入一点**
> 动作名称应表达业务意图。`setQuantity` 描述结果；`applyCoupon` 可以集中处理折扣计算和边界校验。reducer 返回新 state 时，未变化的分支保留原引用，变化的分支复制；`state.items.push` 会破坏时间旅行调试和测试的可预测性。

## 第 4 步：Context 传递，reducer 转换

Context 解决“跨层级传递”，reducer 解决“状态如何转换”。两者经常组合，但职责不同：`useReducer` 可以只在一个组件使用；Context 也可以直接传普通 state。

把购物车 state 和 dispatch 分成两个 Context，只负责加购、不需要读取购物车的按钮就不会因购物车 state 变化而更新：

```tsx
// src/features/cart/CartProvider.tsx
import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react';
import {
  cartReducer,
  initialCart,
  type CartAction,
  type CartState,
} from './cartReducer';

const CartStateContext = createContext<CartState | null>(null);
const CartDispatchContext = createContext<Dispatch<CartAction> | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, initialCart);
  return (
    <CartDispatchContext.Provider value={dispatch}>
      <CartStateContext.Provider value={state}>
        {children}
      </CartStateContext.Provider>
    </CartDispatchContext.Provider>
  );
}

export function useCart() {
  const value = useContext(CartStateContext);
  if (value === null) throw new Error('useCart 必须在 CartProvider 内使用');
  return value;
}

export function useCartDispatch() {
  const value = useContext(CartDispatchContext);
  if (value === null) throw new Error('useCartDispatch 必须在 CartProvider 内使用');
  return value;
}
```

组装成完整界面：

```tsx
// src/App.tsx
import { CartProvider, useCart, useCartDispatch } from './features/cart/CartProvider';

const product = { id: 'react19', title: 'React 19.2 课程', price: 199 };

function AddToCart() {
  const dispatch = useCartDispatch();
  return (
    <button onClick={() => dispatch({ type: 'add', item: product })}>
      加入购物车
    </button>
  );
}

function CartSummary() {
  const { items } = useCart();
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  return <p>共 {count} 件，合计 ¥{total}</p>;
}

export default function App() {
  return (
    <CartProvider>
      <AddToCart />
      <CartSummary />
    </CartProvider>
  );
}
```

Context 的更新会通知读取它的消费者，provider value 引用变化时，即使使用方只读取其中一个字段，也可能重新渲染。它没有外部状态库的细粒度 selector。高频变化的大对象应按功能拆分 Context，或把状态下沉到真正使用的位置；不要把所有应用状态塞进一个巨型 Context。

## 状态设计的工程边界

**选择顺序**：局部 state → 提升到共同父组件 → 组合与自定义 Hook → URL → 功能级 Context/reducer → 确有跨功能协调、缓存或中间件需求时使用外部库。这个顺序不是禁令，而是让复杂度随真实需求增长。

**归一化**：购物车、订单等多实体场景适合 `{ itemsById, itemIds }`：更新数量只修改对应实体，顺序由 id 列表表达。小规模且很少交叉更新的数据保持数组更简单。

**持久化**：localStorage 适合非敏感的偏好与购物车，但读取可能失败、数据可能过期或被用户修改。首次初始化应校验结构并设置版本号，升级时迁移旧格式；服务端渲染时不能直接访问 window。URL、localStorage 与服务端响应若都能写同一字段，要指定唯一事实来源。

**测试**：纯 reducer 测试动作与边界，组件测试用户操作后的界面，少量集成测试验证 Provider 覆盖。数量减到 0 应删除、未知 id 不应新增、总价必须由当前条目派生——比增加更多 mock 更重要的是减少状态转移分支。

## 常见误区

| 误区 | 更准确的理解 |
| --- | --- |
| 状态提升就是放到应用根部 | 放到所有需要它的组件最近的共同父组件 |
| 筛选结果应该单独存 state | 它由条件与原始数据派生，直接计算避免同步错误 |
| Context 和 reducer 可以互相替代 | Context 负责传递，reducer 负责纯转换 |
| Context 越多越解耦 | 高频大对象会让所有消费者频繁工作；按功能拆分或下沉 |
| reducer 里可以发请求 | 保持纯函数；异步放在事件处理器、Effect 或数据层 |

## 配套实验：购物车状态流转

打开 [Context 购物车实验](../examples/ContextCartDemo.tsx)：

1. 连续加入同一商品，观察数量合并而不是新增行。
2. 把数量降为 0，确认走删除分支。
3. 在商品标题或价格变化时检查 total 是否无需额外同步。
4. 临时让一个无关组件读取 `useCart`，感受 Context 的广播成本。

## 小挑战

### 挑战 1：设计搜索页的状态归属

为“课程搜索 + 分页 + 标签筛选”画出状态归属，说明哪些应进入 URL，哪些只留在页面。

<details>
<summary>参考思路</summary>

搜索词、页码、标签进入 URL，便于刷新和分享；输入框是否展开、加载提示等临时 UI 留在组件。筛选结果由 URL 参数与课程数据派生，不单独存储。

</details>

### 挑战 2：给 reducer 增加优惠券动作

增加 `coupon` 动作，要求折扣不低于 0，并为纯 reducer 写三组边界测试输入。

<details>
<summary>参考思路</summary>

state 增加 `coupon: { code: string; discount: number } | null`。`applyCoupon` 计算时钳制到 `[0, subtotal]`；测试可覆盖无效码、折扣大于小计、重复应用三种情况。reducer 保持纯函数，不读取外部价格表。

</details>

### 挑战 3：拆分 Provider

把 CartProvider 拆成“商品目录”和“购物车”两个功能 Provider，比较拆前后无关组件的渲染次数。

<details>
<summary>参考思路</summary>

目录是低频只读数据，购物车是高频变化数据。拆开后只读取目录的组件不会因购物车数量变化而重渲染。也可用 Profiler 或临时日志验证。

</details>

## 自测题

1. 状态提升会把状态放到哪里？
2. 筛选结果应该单独存 state 吗？
3. Context 和 reducer 可以互相替代吗？
4. 为什么拆分 state 与 dispatch Context？
5. reducer 能直接执行 fetch 吗？

<details>
<summary>查看答案</summary>

1. 所有需要它的组件最近的共同父组件，不是默认放到应用根部。
2. 通常不应该。它由筛选条件与原始数据派生，直接计算可避免同步错误。
3. 不能。Context 负责传递，reducer 负责纯转换；也可以单独使用其中任何一个。
4. 只 dispatch 的组件不必订阅购物车内容，从而减少无关重渲染。
5. 不应该。保持纯函数，把异步操作放在事件处理器、Effect 或数据层，完成后 dispatch 结果动作。

</details>

## 小结

先画数据流，再选工具：动作从哪个事件产生，经过哪个转换，哪些组件读取结果。图中出现两个组件同时维护同一字段，就应合并所有权；同一份服务端数据在多个分支独立更新，就应建立缓存或实体索引，而不是继续增加同步 Effect。

上一篇 [Hooks 深入](05-hooks-deeply.html) 讲清了单个组件里的同步。下一篇 [数据请求：竞态、缓存与状态边界](07-data-fetching.html) 把服务端状态单独拿出来处理。
