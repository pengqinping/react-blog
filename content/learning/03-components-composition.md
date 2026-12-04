---
title: "组件设计：组合优于配置与继承"
slug: "03-components-composition"
order: 3
level: 基础
summary: "如何按“数据归属”和“变化边界”划分组件"
demo: demos/demo-context-cart.html
demoTitle: "Context 购物车"
---

你会学到：

- 如何按“数据归属”和“变化边界”划分组件
- 为什么 props 只读、回调向上，子组件不能自己改共享数据
- `children` 如何让容器管布局、调用者管内容
- `key` 如何决定列表项身份，以及为什么下标不可靠

## 先看看你要做出来的东西

一个小购物车：左侧是商品卡片，右侧是购物车面板。点击“加入购物车”后，商品区不变，右侧多一行或数量加一，合计随之更新。

```text
App（拥有 cartLines）
├── ProductCard  × 2       展示商品，触发 onAdd
└── CartPanel              提供标题和布局，内容由 children 决定
    └── CartRow × N        展示单行，触发 onIncrease
```

| 操作 | 购物车 | 合计 |
| --- | --- | --- |
| 初始 | 空 | ¥0.00 |
| 加入“React 小册”一次 | 1 行，数量 1 | ¥59.00 |
| 再加入一次 | 仍 1 行，数量 2 | ¥118.00 |
| 加入“马克杯” | 2 行 | ¥153.00 |

完整代码在第 4 步。我们先从一个商品卡片开始，逐步走到这里。

## 第 1 步：展示组件只负责显示和通知

先写一个只显示商品信息的卡片：

```tsx
type Product = {
  productId: string;
  name: string;
  price: number;
};

export function ProductCard({ product }: { product: Product }) {
  return (
    <article>
      <h3>{product.name}</h3>
      <p>¥{product.price.toFixed(2)}</p>
      <button type="button">加入购物车</button>
    </article>
  );
}
```

现在按钮还没有动作。要让父组件知道“用户点了加入”，加一个回调 prop：

```tsx
type ProductCardProps = {
  product: Product;
  onAdd: (product: Product) => void;
};

export function ProductCard({ product, onAdd }: ProductCardProps) {
  return (
    <article>
      <h3>{product.name}</h3>
      <p>¥{product.price.toFixed(2)}</p>
      <button type="button" onClick={() => onAdd(product)}>
        加入购物车
      </button>
    </article>
  );
}
```

`ProductCard` 不知道购物车在哪里，也不知道该覆盖还是新增一行。它只负责“显示并通知”，父组件决定规则。这样同一个展示组件也能用于收藏夹或待办列表。

> **注意**
> 不要在子组件里写 `product.price = 99` 或 `cartLines.push(line)`。props 是只读输入，形成一次 render 的快照；直接修改会让新旧快照指向同一份被破坏的数据。需要改变归属在父组件的数据时，调用 `onAdd` 之类的回调。

## 第 2 步：用 `children` 代替一堆配置开关

假设购物车面板要支持标题、正文、页脚，以及“是否显示边框”“按钮放左边还是右边”。用 props 堆出来会变成这样：

```tsx
type CardProps = {
  title: string;
  body: ReactNode;
  footer: ReactNode;
  dense?: boolean;
  bordered?: boolean;
  alignFooter?: 'left' | 'right';
};
```

每加一种需求就多一个布尔值，组件内部的互斥分支越来越多。更简单的做法是把内容作为子节点传进去：

```tsx
import type { ReactNode } from 'react';

type CartPanelProps = {
  title: string;
  children: ReactNode;
};

export function CartPanel({ title, children }: CartPanelProps) {
  return (
    <aside aria-label={title}>
      <h2>{title}</h2>
      {children}
    </aside>
  );
}
```

调用者决定里面放什么：

```tsx
<CartPanel title="购物车">
  <p>购物车还是空的</p>
  <strong>合计：¥0.00</strong>
</CartPanel>
```

容器负责结构和样式，调用者负责内容。`children` 可以是文本、多个元素或另一棵组件树，不限于一个元素。也可以额外提供具名插槽（例如 `footer` prop），但不要提前设计所有可插位置。

> **深入一点**
> 组合优于配置不是绝对禁令。稳定的少量变体用 props 表达很自然；真正的问题出现在布尔值组合爆炸、组件内部充满互斥分支时。函数组件也不需要靠类继承获得复用，组合通常更直接。

## 第 3 步：用 bug 理解 `key`

购物车行要渲染成列表。用数组下标作 key 看起来最省事：

```tsx
{lines.map((line, index) => (
  <CartRow key={index} line={line} onIncrease={increaseQuantity} />
))}
```

只追加时似乎没问题。但如果删除第一行，原本的第 2 行下标变成 0，React 会把它当作“同一个节点更新”，而不是“删掉一个、移动另一个”。这一行里如果有输入焦点、展开状态或动画，就会跟错数据。

改用稳定的业务 ID：

```tsx
{lines.map(line => (
  <CartRow
    key={line.productId}
    line={line}
    onIncrease={increaseQuantity}
  />
))}
```

`key` 不是普通 prop，不会传给组件；React 只用它判断前后元素是否代表同一个身份。它只要求同一组兄弟节点之间唯一，不要求整棵树全局唯一。随机数更不能作为 key，因为每次 render 都会制造新身份。

确实想让某个区域随身份彻底重置时，可以有意改变 key；但那是明确的设计手段，不应成为每次更新的默认操作。

## 第 4 步：把三块拼起来

下面是完整可运行的 `App.tsx`。共享状态只留在 `App`，展示组件通过 props 和回调与它通信。

```tsx
import { useState, type ReactNode } from 'react';

type Product = {
  productId: string;
  name: string;
  price: number;
};

type CartLine = {
  productId: string;
  name: string;
  price: number;
  quantity: number;
};

const products: Product[] = [
  { productId: 'book', name: 'React 小册', price: 59 },
  { productId: 'cup', name: '马克杯', price: 35 },
];

function formatPrice(price: number) {
  return `¥${price.toFixed(2)}`;
}

type ProductCardProps = {
  product: Product;
  onAdd: (product: Product) => void;
};

function ProductCard({ product, onAdd }: ProductCardProps) {
  return (
    <article>
      <h3>{product.name}</h3>
      <p>{formatPrice(product.price)}</p>
      <button type="button" onClick={() => onAdd(product)}>
        加入购物车
      </button>
    </article>
  );
}

type CartPanelProps = {
  children: ReactNode;
};

function CartPanel({ children }: CartPanelProps) {
  return (
    <aside aria-label="购物车">
      <h2>已选商品</h2>
      {children}
    </aside>
  );
}

type CartRowProps = {
  line: CartLine;
  onIncrease: (productId: string) => void;
};

function CartRow({ line, onIncrease }: CartRowProps) {
  return (
    <li>
      <span>{line.name} × {line.quantity}</span>
      <button type="button" onClick={() => onIncrease(line.productId)}>
        增加数量
      </button>
    </li>
  );
}

export default function App() {
  const [cartLines, setCartLines] = useState<CartLine[]>([]);

  function addProduct(product: Product) {
    setCartLines(currentLines => {
      const exists = currentLines.some(
        line => line.productId === product.productId,
      );
      if (!exists) {
        return [...currentLines, { ...product, quantity: 1 }];
      }
      return currentLines.map(line =>
        line.productId === product.productId
          ? { ...line, quantity: line.quantity + 1 }
          : line,
      );
    });
  }

  function increaseQuantity(productId: string) {
    setCartLines(currentLines =>
      currentLines.map(line =>
        line.productId === productId
          ? { ...line, quantity: line.quantity + 1 }
          : line,
      ),
    );
  }

  const totalPrice = cartLines.reduce(
    (total, line) => total + line.price * line.quantity,
    0,
  );

  return (
    <main>
      <h1>组合购物车</h1>
      <div className="product-list">
        {products.map(product => (
          <ProductCard
            key={product.productId}
            product={product}
            onAdd={addProduct}
          />
        ))}
      </div>
      <CartPanel>
        {cartLines.length === 0 ? (
          <p>购物车还是空的</p>
        ) : (
          <ul>
            {cartLines.map(line => (
              <CartRow
                key={line.productId}
                line={line}
                onIncrease={increaseQuantity}
              />
            ))}
          </ul>
        )}
        <strong>合计：{formatPrice(totalPrice)}</strong>
      </CartPanel>
    </main>
  );
}
```

重复点击同一商品时，数量增加而不是新增一行。新增或修改一行时，旧数组和未变化的对象保持不变，新数组包含新的行对象。`totalPrice` 直接从 `cartLines` 计算，不额外保存，避免总价与明细不一致。

![组件树与数据流](../diagrams/component-tree.svg)

> **深入一点：props drilling 怎么办？**
> 如果状态只被一个父组件和直接子组件使用，props 与回调已经足够。只有当中间多层组件只是转发同一份数据时，才形成 props drilling。先检查状态位置能否下移，或把相关组件作为 `children` 一起组合；确实需要广泛共享时，再学习 Context。不要把 Context 当成默认答案。

## 常见误区

| 误区 | 更好的做法 |
| --- | --- |
| 组件越多，设计越好 | 按职责和变化边界拆分，避免无意义包装 |
| children 只能放一个元素 | 可以放文本、多个元素或组件树 |
| 子组件可以直接修改 props | 通过回调通知父组件，由所有者更新 |
| 列表 key 用数组下标最省事 | 使用稳定业务 ID，重排时保持身份 |
| key 会作为属性传给子组件 | key 是 React 保留字段，不是普通 props |
| 一遇到跨层数据就上 Context | 先调整状态归属与组合结构，再考虑共享工具 |

## 配套实验：观察组合结构如何影响交互

1. 打开[购物车 Demo](../examples/ContextCartDemo.tsx)，点击“React 笔记本”的“加入购物车”。预测商品区保留不变，购物车新增一行，小计变为 42 元。
2. 同一按钮变成“再加一件（已有 1）”后，再点击两次。预测商品仍占一行，数量变为 3，小计变为 126 元；这验证了数量更新不是重复插入。
3. 点击“清空”，再各添加一件“React 笔记本”和“并发模式手册”。小计应为 110 元；点击“使用优惠：满 100 减 20”，预测优惠 20 元、合计 90 元。
4. 对笔记本点击一次“移除一件”，观察该行消失、小计和优惠门槛重新计算；再次添加笔记本，比较前后身份。思考稳定 `product.id` 为什么比列表位置可靠。

## 小挑战

### 挑战 1：移除一行

给 `CartRow` 增加“移除”按钮，点击后从购物车中删掉该商品。验收标准：删除后合计正确，其他行不受影响，且不直接修改旧数组。

<details>
<summary>参考答案</summary>

```tsx
function removeLine(productId: string) {
  setCartLines(currentLines =>
    currentLines.filter(line => line.productId !== productId),
  );
}
```

`filter` 返回新数组，未命中的行保持原引用。把这函数作为 `onRemove` 传给 `CartRow` 即可。

</details>

### 挑战 2：提取商品网格

把商品区提取成 `ProductGrid`，通过 props 接收 `products` 和 `onAdd`。验收标准：`App` 不再直接 `map` 商品数组，且仍以 `productId` 作为 key。

<details>
<summary>参考答案</summary>

```tsx
function ProductGrid({
  products,
  onAdd,
}: {
  products: Product[];
  onAdd: (product: Product) => void;
}) {
  return (
    <div className="product-list">
      {products.map(product => (
        <ProductCard
          key={product.productId}
          product={product}
          onAdd={onAdd}
        />
      ))}
    </div>
  );
}
```

状态仍在 `App`，`ProductGrid` 只负责布局和转发。

</details>

### 挑战 3：给面板加具名插槽

为 `CartPanel` 增加可选 `footer: ReactNode`，把合计放进 footer，同时保留 `children` 放列表。验收标准：合计不再出现在内容区，且 `footer` 不传时也不报错。

<details>
<summary>参考答案</summary>

```tsx
type CartPanelProps = {
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
};

function CartPanel({ title = '购物车', children, footer }: CartPanelProps) {
  return (
    <aside aria-label={title}>
      <h2>{title}</h2>
      {children}
      {footer}
    </aside>
  );
}
```

少量稳定插槽用 props 表达很自然；复杂内容仍交给 `children`。

</details>

## 自测题

1. `children` 解决了什么问题？
2. 为什么不能用 `products.map((product, index) => <Card key={index} />)` 作为通用做法？
3. 删除购物车中的一行，怎样更新才符合不可变原则？
4. props drilling 出现时，第一反应一定是 Context 吗？

<details>
<summary>查看答案</summary>

1. 它让容器提供布局与结构，调用者提供内容，减少为每种内容组合增加专用 props。
2. 重排、删除或插入后索引会重新对应，节点身份可能变化，导致局部状态错位。
3. 用 `filter` 或复制后 `splice` 生成新数组，再把新数组交给 setter；不要修改当前 state 的数组。
4. 不是。先检查状态归属、组件层次和 children 组合，只有合理的跨层共享仍存在时再使用 Context。

</details>

## 小结

组件设计的核心是明确边界：所有者管状态，展示组件管表达，容器通过 `children` 等内容通道组织界面。稳定的 `key` 维护列表身份，props 和回调维持清晰的数据流。做到这些，组件扩展时就不必不断堆叠配置。

上一篇 [JSX、TypeScript 与工程环境](02-jsx-typescript.html) 提供了类型和事件基础。下一篇 [状态、事件与受控表单](04-state-events-forms.html) 将把这些原则用于真实输入、校验和状态更新。
