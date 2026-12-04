import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HookLabDemo } from '../../HookLabDemo';
import '../../src/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div style={{ padding: 18 }}>
      <div className="demo-workspace">
        <HookLabDemo />
      </div>
    </div>
  </StrictMode>,
);
