import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/noto-sans-sinhala/400.css';
import '@fontsource/noto-sans-sinhala/600.css';
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/600.css';
import 'katex/dist/katex.min.css';
import './styles/base.css';
import './styles/modules.css';
import { App } from './App';
import * as store from './store';
// Automation hook for the visual-audit script only (enabled by ORSEN_TEST_HOOKS=1 in the main process).
if ((window as any).folio?.testHooks) (window as any).__folio = { go: store.go, setState: store.setState, getState: store.getState };
class Boundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() { if (this.state.err) return <div style={{ padding: 48, maxWidth: 560, margin: '10vh auto', fontFamily: 'var(--font)' }}><h2 style={{ fontSize: 18 }}>Something went wrong on this screen</h2><p style={{ color: 'var(--text-2)' }}>Your data is safe — it is stored separately and was not affected. You can reload the window to continue.</p><pre style={{ fontSize: 12, color: 'var(--text-3)', whiteSpace: 'pre-wrap' }}>{this.state.err.message}</pre><button className="btn primary" onClick={() => location.reload()}>Reload window</button></div>; return this.props.children; }
}
createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>);
