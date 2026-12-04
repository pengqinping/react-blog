import { Component, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { CounterDemo } from '../CounterDemo';
import { ProfileFormDemo } from '../ProfileFormDemo';
import { HookLabDemo } from '../HookLabDemo';
import { ContextCartDemo } from '../ContextCartDemo';
import { AsyncUsersDemo } from '../AsyncUsersDemo';
import { PerformanceDemo } from '../PerformanceDemo';
import { ConcurrentSearchDemo } from '../ConcurrentSearchDemo';
import { SourceLabDemo } from '../SourceLabDemo';
import { StateQueueDemo } from '../StateQueueDemo';
import { FiberTreeDemo } from '../FiberTreeDemo';
import { ReconcileKeysDemo } from '../ReconcileKeysDemo';
import { CommitPhasesDemo } from '../CommitPhasesDemo';
import { SchedulerDemo } from '../SchedulerDemo';
import { SuspenseLabDemo } from '../SuspenseLabDemo';

type Demo = {
  id: string;
  title: string;
  group: '学习实验' | '源码实验';
  kind: '真实 React' | '简化模型';
  objective: string;
  component: ComponentType;
};

const demos: Demo[] = [
  { id: 'counter', title: '状态快照与批处理', group: '学习实验', kind: '真实 React', objective: '连续更新状态，观察当前渲染快照与函数式更新。', component: CounterDemo },
  { id: 'profile-form', title: '受控表单与校验', group: '学习实验', kind: '真实 React', objective: '编辑资料并提交，观察输入状态、校验和提交快照。', component: ProfileFormDemo },
  { id: 'hook-lab', title: 'Hooks 与 Effect Event', group: '学习实验', kind: '真实 React', objective: '切换主题，对比普通 Effect 与 Effect Event 的依赖行为。', component: HookLabDemo },
  { id: 'context-cart', title: 'Context 购物车', group: '学习实验', kind: '真实 React', objective: '添加商品并切换优惠，观察跨层状态与派生总价。', component: ContextCartDemo },
  { id: 'async-users', title: '请求竞态与取消', group: '学习实验', kind: '真实 React', objective: '快速切换用户，观察过期响应被丢弃以及错误恢复。', component: AsyncUsersDemo },
  { id: 'performance', title: '性能对照实验室', group: '学习实验', kind: '真实 React', objective: '对比未优化与 memo 列表的渲染次数和提交耗时。', component: PerformanceDemo },
  { id: 'concurrent-search', title: '并发搜索与 Activity', group: '学习实验', kind: '真实 React', objective: '输入搜索词并切换标签，观察紧急更新与状态保持。', component: ConcurrentSearchDemo },
  { id: 'source-lab', title: 'JSX Element 观察器', group: '源码实验', kind: '简化模型', objective: '切换元素类型，查看 type、key、props 与 $$typeof。', component: SourceLabDemo },
  { id: 'state-queue', title: '状态队列重放', group: '源码实验', kind: '简化模型', objective: '提交 A/B/C 更新，逐步观察环形队列的重放。', component: StateQueueDemo },
  { id: 'fiber-tree', title: 'Fiber 深度优先遍历', group: '源码实验', kind: '简化模型', objective: '单步执行 beginWork/completeWork，观察指针和 flags。', component: FiberTreeDemo },
  { id: 'reconcile-keys', title: 'Key 与节点复用', group: '源码实验', kind: '简化模型', objective: '插入、删除与重排，对比稳定 key 和索引 key。', component: ReconcileKeysDemo },
  { id: 'commit-phases', title: '提交三阶段日志', group: '源码实验', kind: '简化模型', objective: '逐步查看 mutation、layout 与 passive effect。', component: CommitPhasesDemo },
  { id: 'scheduler', title: '优先级与时间切片', group: '源码实验', kind: '简化模型', objective: '插入紧急输入，观察任务让出、抢占与恢复。', component: SchedulerDemo },
  { id: 'suspense-lab', title: 'Suspense 重试', group: '源码实验', kind: '真实 React', objective: '读取稳定 Promise，观察 fallback、旧 UI 与错误恢复。', component: SuspenseLabDemo },
];

function demoFromHash(): Demo {
  const id = window.location.hash.slice(1);
  return demos.find((demo) => demo.id === id) ?? demos[0];
}

class DemoErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error('Demo 运行失败') };
  }

  render() {
    if (this.state.error) {
      return <div className="fatal-error" role="alert"><h2>Demo 运行失败</h2><p>{this.state.error.message}</p><button type="button" onClick={() => window.location.reload()}>重新加载</button></div>;
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeDemo, setActiveDemo] = useState(demoFromHash);
  const ActiveComponent = activeDemo.component;

  useEffect(() => {
    const syncDemo = () => {
      setActiveDemo(demoFromHash());
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('hashchange', syncDemo);
    return () => window.removeEventListener('hashchange', syncDemo);
  }, []);

  useEffect(() => {
    document.title = `${activeDemo.title} · React 交互 Demo`;
  }, [activeDemo.title]);

  return (
    <div className="lab-shell">
      <header className="lab-header">
        <div><span className="lab-kicker">REACT 19.2 · INTERACTIVE LAB</span><h1>React 交互实验室</h1><p>14 个可运行示例，连接使用层与源码层。</p></div>
        <a className="version-badge" href="https://react.dev/blog/2025/10/01/react-19-2" target="_blank" rel="noreferrer">固定版本 19.2.0</a>
      </header>
      <div className="lab-layout">
        <aside className="demo-sidebar" aria-label="Demo 目录">
          {(['学习实验', '源码实验'] as const).map((group) => (
            <section key={group}>
              <h2>{group}</h2>
              <nav>
                {demos.filter((demo) => demo.group === group).map((demo) => (
                  <a key={demo.id} href={`#${demo.id}`} aria-current={activeDemo.id === demo.id ? 'page' : undefined}>
                    <span>{demo.title}</span><small>{demo.kind}</small>
                  </a>
                ))}
              </nav>
            </section>
          ))}
        </aside>
        <main className="demo-workspace">
          <div className="demo-heading"><div><span className={`demo-kind ${activeDemo.kind === '真实 React' ? 'real' : 'model'}`}>{activeDemo.kind}</span><h2>{activeDemo.title}</h2><p>{activeDemo.objective}</p></div><a href="#counter">回到第一个实验</a></div>
          <DemoErrorBoundary key={activeDemo.id}><ActiveComponent /></DemoErrorBoundary>
          <p className="workspace-note">提示：先预测，再操作。简化模型用于建立直觉，真实行为以 React 19.2 源码和文档为准。</p>
        </main>
      </div>
    </div>
  );
}
