import { createElement, useState, type ReactElement, type ReactNode } from 'react';

type ElementKind = 'host' | 'component' | 'text';

function PreviewLabel({ children, tone }: { children?: ReactNode; tone: string }) {
  return <span data-tone={tone} style={{ color: '#2563eb', fontWeight: 600 }}>{children}</span>;
}

const hostElement = createElement('button', { type: 'button', disabled: false }, '继续');
const componentElement = createElement(PreviewLabel, { tone: 'info' }, '已就绪');
const textContainer = createElement('span', null, '纯文本');
const elementByKind: Record<Exclude<ElementKind, 'text'>, ReactElement> = {
  host: hostElement,
  component: componentElement,
};
const kindLabels: Record<ElementKind, string> = {
  host: 'Host Element',
  component: 'Component Element',
  text: 'Text 子节点',
};

export function SourceLabDemo() {
  const [kind, setKind] = useState<ElementKind>('host');
  const isText = kind === 'text';
  const element = isText ? textContainer : elementByKind[kind];
  const fields = [
    {
      name: 'type',
      value: isText ? 'text（字符串，不是 Element）' : kind === 'host' ? '"button"' : 'PreviewLabel（函数引用）',
      note: isText ? '文本直接作为 children 出现' : '决定之后由谁处理这段描述',
    },
    {
      name: 'key',
      value: isText ? 'undefined' : String(element.key),
      note: 'key 不放进 props；这里的示例没有设置 key',
    },
    {
      name: 'props',
      value: isText
        ? '字符串本身没有 props'
        : kind === 'host'
          ? '{ type: "button", disabled: false, children: "继续" }'
          : '{ tone: "info", children: "已就绪" }',
      note: 'children 也是 props 的一部分；组件不会在此处执行',
    },
    {
      name: '$$typeof',
      value: isText ? 'undefined' : 'Symbol.for("react.transitional.element")',
      note: isText ? '字符串没有 Element 标记' : '标识这是一个 React Element',
    },
  ];

  return (
    <div className="source-demo" style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <strong>简化模型</strong>
        <span>用 createElement 生成描述，再摘录常见字段。</span>
      </div>
      <div role="group" aria-label="选择 Element 类型" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(kindLabels) as ElementKind[]).map((item) => (
          <button key={item} type="button" aria-pressed={kind === item} onClick={() => setKind(item)}>
            {kindLabels[item]}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        <section className="panel" style={{ padding: 16 }} aria-labelledby="source-element-preview">
          <h3 id="source-element-preview" style={{ marginTop: 0 }}>描述与预览</h3>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.7 }}>
{`${kind === 'host' ? 'button' : kind === 'component' ? 'PreviewLabel' : '"纯文本"'}
${kind === 'host' ? '  type: "button"' : kind === 'component' ? '  tone: "info"' : '  children: "纯文本"'}
${kind === 'host' || kind === 'component' ? '  children: …' : '  // 没有 Element 包装'}`}
          </pre>
          <div style={{ marginTop: 16, padding: 12, border: '1px dashed #94a3b8', borderRadius: 8 }}>
            <span style={{ display: 'block', marginBottom: 8, color: '#475569', fontSize: 13 }}>React 渲染结果</span>
            {isText ? <span>纯文本</span> : element}
          </div>
          <p style={{ marginBottom: 0, color: '#475569', fontSize: 13 }}>
            Element 只是不可变的 UI 描述，既不是 DOM 节点，也不是 Fiber。
          </p>
        </section>

        <section className="panel" style={{ padding: 16 }} aria-labelledby="source-element-fields">
          <h3 id="source-element-fields" style={{ marginTop: 0 }}>字段观察器</h3>
          <dl style={{ display: 'grid', gap: 12, margin: 0 }}>
            {fields.map((field) => (
              <div key={field.name} style={{ paddingBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
                <dt style={{ fontWeight: 700, color: '#1d4ed8' }}>{field.name}</dt>
                <dd style={{ margin: '6px 0', fontFamily: 'ui-monospace, SFMono-Regular, monospace', overflowWrap: 'anywhere' }}>
                  {field.value}
                </dd>
                <dd style={{ margin: 0, color: '#64748b', fontSize: 13 }}>{field.note}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <p role="note" style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
        教学摘录不代表完整 Element 结构，也不冒充 React 内部实现。生产构建中的字段标识可能不同。
      </p>
    </div>
  );
}
