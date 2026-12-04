import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

type Product = { id: string; name: string; price: number; description: string };
type CartItems = Record<string, number>;
type CartContextValue = {
  items: CartItems;
  couponApplied: boolean;
  itemCount: number;
  subtotal: number;
  discount: number;
  total: number;
  addItem: (id: string) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
  toggleCoupon: () => void;
};

const PRODUCTS: Product[] = [
  { id: 'notebook', name: 'React 笔记本', price: 42, description: '记录组件与 Hooks 心得' },
  { id: 'cup', name: '状态更新马克杯', price: 35, description: '一次渲染，一份快照' },
  { id: 'book', name: '并发模式手册', price: 68, description: 'Transition 与 Suspense' },
];

const CartContext = createContext<CartContextValue | null>(null);
const currency = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });

function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart 必须在 CartProvider 内使用。');
  return value;
}

function ProductCard({ product }: { product: Product }) {
  const { items, addItem } = useCart();
  const quantity = items[product.id] ?? 0;

  return (
    <article style={{ border: '1px solid #cbd5e1', borderRadius: 12, padding: 14, display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <strong>{product.name}</strong>
        <span>{currency.format(product.price)}</span>
      </div>
      <p style={{ margin: 0, color: '#475569', fontSize: 14 }}>{product.description}</p>
      <button className="button" type="button" onClick={() => addItem(product.id)} aria-label={`添加${product.name}，当前数量 ${quantity}`}>
        {quantity > 0 ? `再加一件（已有 ${quantity}）` : '加入购物车'}
      </button>
    </article>
  );
}

function CartSummary() {
  const { items, couponApplied, itemCount, subtotal, discount, total, removeItem, clearCart, toggleCoupon } = useCart();
  const entries = PRODUCTS.filter((product) => (items[product.id] ?? 0) > 0);

  return (
    <section className="panel" aria-labelledby="cart-summary-title">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
        <h3 id="cart-summary-title" style={{ margin: 0, fontSize: 17 }}>购物车与派生总价</h3>
        <button className="button button-secondary" type="button" onClick={clearCart} disabled={entries.length === 0}>清空</button>
      </div>

      <div aria-live="polite" style={{ marginTop: 12 }}>
        {entries.length === 0 ? (
          <p style={{ color: '#475569' }}>购物车为空，请从左侧添加商品。</p>
        ) : (
          <ul style={{ display: 'grid', gap: 10, margin: 0, paddingLeft: 20 }}>
            {entries.map((product) => {
              const quantity = items[product.id];
              return (
                <li key={product.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>{product.name} × {quantity}</span>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <strong>{currency.format(product.price * quantity)}</strong>
                    <button className="button button-secondary" type="button" onClick={() => removeItem(product.id)} aria-label={`移除一件${product.name}`}>移除一件</button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 14, paddingTop: 14, display: 'grid', gap: 8 }}>
        <button className="button button-secondary" type="button" aria-pressed={couponApplied} onClick={toggleCoupon}>
          {couponApplied ? '取消优惠：满 100 减 20' : '使用优惠：满 100 减 20'}
        </button>
        <p style={{ margin: 0, color: '#475569', fontSize: 14 }}>
          {couponApplied
            ? subtotal >= 100 ? '优惠已生效，减免 20 元。' : `还差 ${currency.format(100 - subtotal)} 达到优惠门槛。`
            : '优惠尚未启用；商品小计满 100 元即可使用。'}
        </p>
        <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', margin: 0 }}>
          <dt>商品件数</dt><dd style={{ margin: 0, textAlign: 'right' }}>{itemCount} 件</dd>
          <dt>小计</dt><dd style={{ margin: 0, textAlign: 'right' }}>{currency.format(subtotal)}</dd>
          <dt>优惠</dt><dd style={{ margin: 0, textAlign: 'right' }}>−{currency.format(discount)}</dd>
          <dt><strong>合计</strong></dt><dd style={{ margin: 0, textAlign: 'right' }}><strong>{currency.format(total)}</strong></dd>
        </dl>
      </div>
    </section>
  );
}

function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItems>({});
  const [couponApplied, setCouponApplied] = useState(false);

  const addItem = useCallback((id: string) => {
    setItems((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((current) => {
      const quantity = current[id] ?? 0;
      if (quantity <= 1) {
        const next = { ...current };
        delete next[id];
        return next;
      }
      return { ...current, [id]: quantity - 1 };
    });
  }, []);

  const clearCart = useCallback(() => setItems({}), []);
  const toggleCoupon = useCallback(() => setCouponApplied((current) => !current), []);

  const totals = useMemo(() => {
    const itemCount = Object.values(items).reduce((sum, quantity) => sum + quantity, 0);
    const subtotal = PRODUCTS.reduce((sum, product) => sum + product.price * (items[product.id] ?? 0), 0);
    const discount = couponApplied && subtotal >= 100 ? 20 : 0;
    return { itemCount, subtotal, discount, total: subtotal - discount };
  }, [items, couponApplied]);

  const value = useMemo<CartContextValue>(() => ({
    items,
    couponApplied,
    ...totals,
    addItem,
    removeItem,
    clearCart,
    toggleCoupon,
  }), [items, couponApplied, totals, addItem, removeItem, clearCart, toggleCoupon]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function ContextCartDemo() {
  return (
    <CartProvider>
      <div className="context-cart-demo" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <section className="panel" aria-labelledby="cart-products-title">
          <h3 id="cart-products-title" style={{ marginTop: 0, fontSize: 17 }}>商品列表</h3>
          <div style={{ display: 'grid', gap: 12 }}>
            {PRODUCTS.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        </section>
        <CartSummary />
      </div>
    </CartProvider>
  );
}
