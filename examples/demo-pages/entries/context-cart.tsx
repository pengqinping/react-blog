import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ContextCartDemo } from '../../ContextCartDemo';
import '../../src/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div style={{ padding: 18 }}>
      <div className="demo-workspace">
        <ContextCartDemo />
      </div>
    </div>
  </StrictMode>,
);
