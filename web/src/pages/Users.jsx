import { useEffect, useState } from 'react';
import { api, useApi } from '../api.js';
import { Action } from '../components/Bits.jsx';
import { day, plural } from '../format.js';

const ROLES = { student: 'Student', tutor: 'Tutor', analyst: 'Analyst', admin: 'Admin' };

function Row({ u, done }) {
  const [open, setOpen] = useState('');                       // '', 'edit', 'close' or 'delete'
  const [form, setForm] = useState({ name: u.name, email: u.email });
  const gone = u.email.endsWith('@removed.invalid');
  const act = (method, path, body, message) => async () => { await api(`/admin/users/${u.id}${path}`, { method, body }); setOpen(''); done(message); };
  const refunds = u.open_sessions > 0 && ` ${plural(u.open_sessions, 'open session')} will be cancelled and refunded in full.`;

  return (
    <li>
      <div><b>{u.name}</b><p className="muted">{gone ? 'Personal details erased' : u.email}</p></div>
      <div>{ROLES[u.role]}{!u.active && <span className="tag">{gone ? 'Deleted' : 'Closed'}</span>}
        <p className="muted">Joined {day(u.created_at)}, {plural(u.bookings, 'booking')}</p></div>
      <div className="row">
        {u.role !== 'admin' && !gone && <>
          <button className="button ghost small" onClick={() => setOpen('edit')}>Edit</button>
          {u.active
            ? <button className="button ghost small" onClick={() => setOpen('close')}>Close</button>
            : <Action className="button ghost small" run={act('POST', '/active', { active: true }, `${u.name}'s account is open again.`)}>Reopen</Action>}
          <button className="button ghost small" onClick={() => setOpen('delete')}>Delete</button>
        </>}
      </div>
      {open === 'edit' && (
        <div className="ask inline-form">
          <label>Name <input value={form.name} maxLength="80" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Email <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <div className="row"><Action run={act('PATCH', '', form, `${form.name}'s details are saved.`)}>Save</Action><button className="button ghost" onClick={() => setOpen('')}>Back</button></div>
        </div>
      )}
      {open === 'close' && (
        <div className="ask">
          <p>{u.name} will not be able to sign in until you reopen the account.{refunds}</p>
          <div className="row"><Action className="button small" run={act('POST', '/active', { active: false }, `${u.name}'s account is closed.`)}>Close account</Action><button className="button ghost small" onClick={() => setOpen('')}>Keep it open</button></div>
        </div>
      )}
      {open === 'delete' && (
        <div className="ask">
          <p><b>This cannot be undone.</b> {u.bookings
            ? `The name, email and written comments are erased. ${plural(u.bookings, 'booking')} will stay in the reports without a name.`
            : 'The account is removed completely.'}{refunds}</p>
          <div className="row"><Action className="button small danger" run={act('DELETE', '', undefined, `${u.name}'s account is deleted.`)}>Delete permanently</Action><button className="button ghost small" onClick={() => setOpen('')}>Keep it</button></div>
        </div>
      )}
    </li>
  );
}

export default function Users() {
  const [f, setF] = useState({ search: '', role: '', status: '', page: 1 });
  const [query, setQuery] = useState(f);
  const [message, setMessage] = useState('');
  useEffect(() => { const t = setTimeout(() => setQuery(f), 250); return () => clearTimeout(t); }, [f]);
  const { data, error, reload } = useApi(`/admin/users?${new URLSearchParams(query)}`);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value, page: 1 }); setMessage(''); };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="wrap page">
      <h1>Users</h1>
      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <label>Name or email <input type="search" value={f.search} onChange={set('search')} /></label>
        <label>Account type <select value={f.role} onChange={set('role')}><option value="">All types</option>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Status <select value={f.status} onChange={set('status')}><option value="">All</option><option value="active">Active</option><option value="closed">Closed</option></select></label>
      </form>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {data && <p className="count">{plural(data.total, 'user')}, newest first</p>}
      <ul className="sessions users">{data?.users.map((u) => <Row key={`${u.id}${u.active}${u.email}${u.name}`} u={u} done={(m) => { setMessage(m); reload(); }} />)}</ul>
      {pages > 1 && <div className="row">
        <button className="button ghost small" disabled={f.page === 1} onClick={() => setF({ ...f, page: f.page - 1 })}>Newer</button>
        <span>Page {f.page} of {pages}</span>
        <button className="button ghost small" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Older</button>
      </div>}
    </div>
  );
}
