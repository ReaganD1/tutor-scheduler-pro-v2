import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, setSession } from '../api.js';

const DEMO = [['student', 'Student'], ['tutor', 'Tutor'], ['analyst', 'Analyst']];

export default function Account({ mode, homeFor }) {
  const isNew = mode === 'signup';
  const navigate = useNavigate();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const [role, setRole] = useState(params.get('role') === 'tutor' ? 'tutor' : 'student');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const enter = async (body) => {
    setBusy(true); setError('');
    try {
      const session = await api(`/accounts/${mode}`, { method: 'POST', body });
      setSession(session);
      // Go back to a tutor page when the visitor was in the middle of booking.
      navigate(session.user.role === 'student' && state?.from?.startsWith('/tutors') ? state.from : homeFor[session.user.role], { replace: true });
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const submit = (e) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    enter(isNew ? { ...form, role } : form);
  };

  return (
    <div className="wrap page narrow">
      <h1>{isNew ? 'Create your account' : 'Sign in'}</h1>
      <form className="form" onSubmit={submit}>
        {isNew && <>
          <div className="choices" role="group" aria-label="Account type">
            <button type="button" aria-pressed={role === 'student'} onClick={() => setRole('student')}>I need a tutor</button>
            <button type="button" aria-pressed={role === 'tutor'} onClick={() => setRole('tutor')}>I want to teach</button>
          </div>
          <label>Name <input name="name" autoComplete="name" required minLength="2" maxLength="80" /></label>
        </>}
        <label>Email <input name="email" type="email" autoComplete="email" required /></label>
        <label>Password <input name="password" type="password" autoComplete={isNew ? 'new-password' : 'current-password'} required minLength={isNew ? 8 : 1} />
          {isNew && <span className="muted">At least 8 characters</span>}</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button" disabled={busy}>{busy ? 'Working...' : isNew ? 'Create account' : 'Sign in'}</button>
      </form>
      <p>{isNew ? <>Already have an account? <Link to="/login" state={state}>Sign in</Link></> : <>New here? <Link to="/signup" state={state}>Create an account</Link></>}</p>
      {!isNew && (
        <div className="demo">
          <h2>Look around with a demo account</h2>
          <div className="row">{DEMO.map(([who, label]) => (
            <button key={who} type="button" className="button ghost" disabled={busy} onClick={() => enter({ email: `${who}@demo.example.com`, password: 'demo-password' })}>{label}</button>
          ))}</div>
        </div>
      )}
    </div>
  );
}
