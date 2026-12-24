import { useState } from 'react';

export function Rating({ value, count }) {
  if (!value) return <span className="muted">No reviews yet</span>;
  return <span className="rating"><span aria-hidden="true">★</span> <b>{value.toFixed(1)}</b>{count !== undefined && <span className="muted"> from {count} reviews</span>}</span>;
}

// A button that shows it is working, and shows the error under itself when it fails.
export function Action({ run, children, className = 'button', ...rest }) {
  const [state, setState] = useState({ busy: false, error: '' });
  const go = async () => {
    setState({ busy: true, error: '' });
    try { await run(); setState({ busy: false, error: '' }); } catch (e) { setState({ busy: false, error: e.message }); }
  };
  return (
    <span className="action">
      <button type="button" className={className} disabled={state.busy} onClick={go} {...rest}>{state.busy ? 'Working...' : children}</button>
      {state.error && <span className="error" role="alert">{state.error}</span>}
    </span>
  );
}
