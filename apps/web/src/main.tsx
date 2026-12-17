import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

const rootEl = document.getElementById('root');

function showBootError(msg: string) {
  if (!rootEl) return;
  rootEl.innerHTML = `<div style="padding:32px;font-family:sans-serif;color:#991b1b;background:#fef2f2;min-height:100vh"><h2>Cadence failed to load</h2><pre style="white-space:pre-wrap;font-size:13px">${msg}</pre></div>`;
}

window.addEventListener('error', (event) => {
  const errText = event.error?.stack || event.message || 'Unknown error';
  console.error('Unhandled window error:', errText);
  if (rootEl && rootEl.childElementCount === 0) {
    showBootError(errText);
  }
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
});

if (rootEl) {
  try {
    createRoot(rootEl).render(
      <StrictMode>
        <ErrorBoundary onReset={() => window.location.reload()}>
          <App />
        </ErrorBoundary>
      </StrictMode>
    );
    (window as unknown as { __CADENCE_MOUNTED__?: boolean }).__CADENCE_MOUNTED__ = true;
  } catch (err) {
    showBootError(err instanceof Error ? err.stack || err.message : String(err));
  }
}
