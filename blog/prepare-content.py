#!/usr/bin/env python3
"""把仓库现有 Markdown 转成 static-blog-builder 所需的 content/ 目录。"""
import os
import re
import shutil
from pathlib import Path

ROOT = Path('/Users/pengqinping/Code/Blog/Blog-react')
OUT = ROOT / 'docs'
COLLECTIONS = ('learning', 'source', 'guide')

# 清理 init 生成的示例内容
shutil.rmtree(ROOT / 'content' / 'posts', ignore_errors=True)
(ROOT / 'demos' / '01-example.html').unlink(missing_ok=True)

# 文章引用的 TSX/Demo 说明放到 staging 目录，避免把 examples/node_modules 复制进产物
stage = ROOT / 'site-assets' / 'examples'
stage.mkdir(parents=True, exist_ok=True)
for f in (ROOT / 'examples').glob('*.tsx'):
    shutil.copy2(f, stage / f.name)
shutil.copy2(ROOT / 'examples' / 'README.md', stage / 'README.md')

# 源文章 -> (collection, slug)
mapping = {}
for p in (ROOT / '01-react-learning').glob('*.md'):
    mapping[p.resolve()] = ('learning', p.stem)
for p in (ROOT / '02-react-source').glob('*.md'):
    mapping[p.resolve()] = ('source', p.stem)
mapping[(ROOT / 'README.md').resolve()] = ('guide', 'overview')
mapping[(ROOT / '00-knowledge-map.md').resolve()] = ('guide', 'knowledge-map')

DIAGRAMS = (ROOT / 'diagrams').resolve()
EXAMPLES = (ROOT / 'examples').resolve()


def clean_inline(text):
    text = re.sub(r'`([^`]*)`', r'\1', text)
    text = text.replace('**', '').replace('"', '').replace("'", '')
    return re.sub(r'\s+', ' ', text).strip()


def extract_summary(body):
    # 学习篇的「你会学到：」是正文段落，源码篇则是二级标题，两种都命中
    m = re.search(r'^#{0,4}\s*你会学到[：:]?\s*$\n([\s\S]*?)(?=\n#{1,4} |\Z)', body, re.M)
    if m:
        for line in m.group(1).splitlines():
            if line.startswith('- '):
                s = clean_inline(line[2:])
                if s:
                    return s[:72]
    m = re.search(r'^## 先看现象[^\n]*\n+([\s\S]*?)(?=\n## |\Z)', body, re.M)
    if m:
        for line in m.group(1).splitlines():
            line = line.strip()
            if line and not line.startswith(('#', '<', '|', '-')):
                return clean_inline(line)[:72]
    for line in body.splitlines():
        line = line.strip()
        if line and not line.startswith(('#', '<', '|', '-', '!')):
            return clean_inline(line)[:72]
    return ''


def level_for(col, name):
    if col == 'guide':
        return ''
    m = re.match(r'(\d+)', name)
    if not m:
        return ''
    n = int(m.group(1))
    if col == 'learning':
        if n <= 4:
            return '基础'
        if n <= 8:
            return '进阶'
        if n <= 12:
            return '高级'
        return '进阶'
    if n <= 3:
        return '基础'
    if n <= 7:
        return '进阶'
    return '高级'


def order_for(col, name):
    m = re.match(r'(\d+)', name)
    if m:
        return int(m.group(1))
    if name == 'README':
        return 0
    if name == 'knowledge-map':
        return 1
    return 99


def rewrite_links(body, src_file):
    col = mapping[src_file.resolve()][0]
    base = OUT / col
    src_dir = src_file.parent

    def repl(m):
        prefix, href = m.group(1), m.group(2)
        if href.startswith(('http://', 'https://', 'mailto:', '#')):
            return m.group(0)
        main, sep, anchor = href.partition('#')
        if not main:
            return m.group(0)
        target = (src_dir / main).resolve()
        new = None
        if target in mapping:
            tc, slug = mapping[target]
            new = os.path.relpath(OUT / tc / (slug + '.html'), base).replace(os.sep, '/')
        elif target.is_relative_to(DIAGRAMS):
            rel = target.relative_to(DIAGRAMS)
            new = os.path.relpath(OUT / 'diagrams' / rel, base).replace(os.sep, '/')
        elif target.is_relative_to(EXAMPLES):
            rel = target.relative_to(EXAMPLES)
            new = os.path.relpath(OUT / 'examples' / rel, base).replace(os.sep, '/')
        if new is None:
            return m.group(0)
        return f'{prefix}({new}{"#" + anchor if sep else ""})'

    return re.sub(r'(!?\[[^\]]*\])\(([^)]+)\)', repl, body)


DEMO_TITLES = {
    'counter': '状态快照与批处理',
    'profile-form': '受控表单与校验',
    'hook-lab': 'Hooks 与 Effect Event',
    'context-cart': 'Context 购物车',
    'async-users': '请求竞态与取消',
    'performance': '性能对照实验室',
    'concurrent-search': '并发搜索与 Activity',
    'source-lab': 'JSX Element 观察器',
    'state-queue': '状态队列重放',
    'fiber-tree': 'Fiber 深度优先遍历',
    'reconcile-keys': 'Key 与节点复用',
    'commit-phases': '提交三阶段日志',
    'scheduler': '优先级与时间切片',
    'suspense-lab': 'Suspense 重试',
}

DEMO_FOR_ARTICLE = {
    'learning/01-mental-model': 'counter',
    'learning/02-jsx-typescript': 'profile-form',
    'learning/03-components-composition': 'context-cart',
    'learning/04-state-events-forms': 'profile-form',
    'learning/05-hooks-deeply': 'hook-lab',
    'learning/06-state-architecture': 'context-cart',
    'learning/07-data-fetching': 'async-users',
    'learning/09-performance': 'performance',
    'learning/10-concurrent-react': 'concurrent-search',
    'source/00-source-map': 'source-lab',
    'source/01-element-jsx': 'source-lab',
    'source/02-update-entry': 'state-queue',
    'source/03-fiber-tree': 'fiber-tree',
    'source/04-work-loop': 'fiber-tree',
    'source/05-reconciliation': 'reconcile-keys',
    'source/06-hooks-state': 'state-queue',
    'source/07-effects-commit': 'commit-phases',
    'source/09-lanes-scheduler': 'scheduler',
    'source/10-suspense-transition': 'suspense-lab',
}

count = 0
for src, (col, slug) in sorted(mapping.items(), key=lambda kv: (kv[1][0], kv[1][1])):
    raw = Path(src).read_text(encoding='utf-8')
    title_match = re.search(r'^#\s+(.+)$', raw, re.M)
    title = clean_inline(title_match.group(1)) if title_match else Path(src).stem
    body = raw[title_match.end():] if title_match else raw
    body = body.lstrip('\n')
    summary = extract_summary(body)
    body = rewrite_links(body, Path(src))

    name = Path(src).stem
    fm = ['---', f'title: "{title}"', f'slug: "{slug}"', f'order: {order_for(col, name)}']
    level = level_for(col, name)
    if level:
        fm.append(f'level: {level}')
    if summary:
        fm.append(f'summary: "{summary}"')
    demo_id = DEMO_FOR_ARTICLE.get(f'{col}/{slug}')
    if demo_id:
        fm.append(f'demo: demos/demo-{demo_id}.html')
        fm.append(f'demoTitle: "{DEMO_TITLES[demo_id]}"')
    fm += ['---', '']

    dst_dir = ROOT / 'content' / col
    dst_dir.mkdir(parents=True, exist_ok=True)
    dst = dst_dir / f'{slug}.md'
    dst.write_text('\n'.join(fm) + '\n' + body.strip() + '\n', encoding='utf-8')
    count += 1

print(f'generated {count} articles')
for col in COLLECTIONS:
    files = sorted((ROOT / 'content' / col).glob('*.md'))
    print(f'  {col}: {len(files)} 篇')
print('staged examples:', len(list(stage.iterdir())))
