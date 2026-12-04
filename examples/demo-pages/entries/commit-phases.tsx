import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CommitPhasesDemo } from '../../CommitPhasesDemo';
import '../../src/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div style={{ padding: 18 }}>
      <div className="demo-workspace">
        <CommitPhasesDemo />
      </div>
    </div>
  </StrictMode>,
);
