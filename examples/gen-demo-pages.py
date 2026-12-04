#!/usr/bin/env python3
"""为 14 个 React Demo 生成独立 HTML 入口与 Vite 多页配置。"""
import json
from pathlib import Path

ROOT = Path('/Users/pengqinping/Code/Blog/Blog-react')
EX = ROOT / 'examples'
PAGES = EX / 'demo-pages'
ENTRIES = PAGES / 'entries'
ENTRIES.mkdir(parents=True, exist_ok=True)

DEMOS = [
    ('counter', '状态快照与批处理', 'CounterDemo'),
    ('profile-form', '受控表单与校验', 'ProfileFormDemo'),
    ('hook-lab', 'Hooks 与 Effect Event', 'HookLabDemo'),
    ('context-cart', 'Context 购物车', 'ContextCartDemo'),
    ('async-users', '请求竞态与取消', 'AsyncUsersDemo'),
    ('performance', '性能对照实验室', 'PerformanceDemo'),
    ('concurrent-search', '并发搜索与 Activity', 'ConcurrentSearchDemo'),
    ('source-lab', 'JSX Element 观察器', 'SourceLabDemo'),
    ('state-queue', '状态队列重放', 'StateQueueDemo'),
    ('fiber-tree', 'Fiber 深度优先遍历', 'FiberTreeDemo'),
    ('reconcile-keys', 'Key 与节点复用', 'ReconcileKeysDemo'),
    ('commit-phases', '提交三阶段日志', 'CommitPhasesDemo'),
    ('scheduler', '优先级与时间切片', 'SchedulerDemo'),
    ('suspense-lab', 'Suspense 重试', 'SuspenseLabDemo'),
]

for demo_id, title, component in DEMOS:
    html = f'''<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="React 19.2 交互实验：{title}">
  <title>{title} · React 交互 Demo</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/demo-pages/entries/{demo_id}.tsx"></script>
</body>
</html>
'''
    (EX / f'demo-{demo_id}.html').write_text(html, encoding='utf-8')

    entry = f'''import {{ StrictMode }} from 'react';
import {{ createRoot }} from 'react-dom/client';
import {{ {component} }} from '../../{component}';
import '../../src/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div style={{{{ padding: 18 }}}}>
      <div className="demo-workspace">
        <{component} />
      </div>
    </div>
  </StrictMode>,
);
'''
    (ENTRIES / f'{demo_id}.tsx').write_text(entry, encoding='utf-8')

ids = json.dumps([d[0] for d in DEMOS], ensure_ascii=False, indent=2)
config = f'''import {{ defineConfig }} from 'vite';
import react from '@vitejs/plugin-react';
import {{ fileURLToPath }} from 'node:url';
import {{ resolve }} from 'node:path';

// 把 14 个 Demo 分别打包成独立 HTML，输出到站点资源目录
const here = fileURLToPath(new URL('.', import.meta.url));
const ids = {ids};

export default defineConfig({{
  base: './',
  plugins: [react()],
  build: {{
    outDir: resolve(here, '../site-assets/demos'),
    emptyOutDir: true,
    rollupOptions: {{
      input: Object.fromEntries(
        ids.map((id) => [id, resolve(here, `demo-${{id}}.html`)]),
      ),
    }},
  }},
}});
'''
(EX / 'vite.demo.config.ts').write_text(config, encoding='utf-8')
print(f'generated {len(DEMOS)} demo pages + entries, and vite.demo.config.ts')
