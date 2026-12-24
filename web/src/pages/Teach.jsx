import { useState } from 'react';
import { api, useApi } from '../api.js';
import { Action } from '../components/Bits.jsx';
import { day, dayKey, fromNewYork, money, plainDay, time } from '../format.js';

function OpenTime({ blocks, reload }) {
  const [form, setForm] = useState({ date: '', from: '17:00', to: '19:00' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const add = async () => {
    if (!form.date) throw new Error('Choose a date.');
    await api('/teach/availability', { method: 'POST', body: { startsAt: fromNewYork(form.date, form.from), endsAt: fromNewYork(form.date, form.to) } });
    reload();
  };
  return (
    <section>
      <h2>Your open time</h2>
      <div className="inline-form">
        <label>Date <input type="date" min={dayKey(new Date())} value={form.date} onChange={set('date')} /></label>
        <label>From <input type="time" step="1800" value={form.from} onChange={set('from')} /></label>
        <label>To <input type="time" step="1800" value={form.to} onChange={set('to')} /></label>
        <Action run={add}>Add open time</Action>
      </div>
      {!blocks.length && <p className="notice">Students cannot find you until you add open time.</p>}
      <ul className="blocks">
        {blocks.map((b) => (
          <li key={b.id}><span><b>{day(b.starts_at)}</b> {time(b.starts_at)} to {time(b.ends_at)}{b.booked && <span className="tag">Has a booking</span>}</span>
            <Action className="link" aria-label={`Remove ${day(b.starts_at)}`} run={async () => { await api(`/teach/availability/${b.id}`, { method: 'DELETE' }); reload(); }}>Remove</Action></li>
        ))}
      </ul>
    </section>
  );
}

function Profile({ profile, reload }) {
  const { data: subjects } = useApi('/tutors/subjects');
  const [p, setP] = useState({ headline: profile.headline, bio: profile.bio, hourlyRate: profile.hourly_rate_cents / 100, meetingUrl: profile.meeting_url, courseIds: profile.course_ids });
  const [saved, setSaved] = useState(false);
  const set = (k) => (e) => { setP({ ...p, [k]: e.target.value }); setSaved(false); };
  const toggle = (id) => { setP({ ...p, courseIds: p.courseIds.includes(id) ? p.courseIds.filter((x) => x !== id) : [...p.courseIds, id] }); setSaved(false); };
  return (
    <section>
      <h2>Your profile</h2>
      <div className="form">
        <label>Headline <input value={p.headline} maxLength="100" onChange={set('headline')} placeholder="Calculus, one step at a time" /></label>
        <label>About you <textarea rows="4" maxLength="1000" value={p.bio} onChange={set('bio')} /></label>
        <label>Hourly rate in dollars <input type="number" min="15" max="150" value={p.hourlyRate} onChange={set('hourlyRate')} />
          <span className="muted">You receive {money(Math.round(p.hourlyRate * 80))} of each hour</span></label>
        <label>Your Zoom or Meet link <input type="url" value={p.meetingUrl} onChange={set('meetingUrl')} placeholder="https://zoom.us/j/..." />
          <span className="muted">Leave empty and each session gets its own Jitsi room</span></label>
        <fieldset><legend>Courses you teach</legend>
          {subjects?.map((s) => <div key={s.id} className="checks"><b>{s.name}</b>{s.courses.map((c) => (
            <label key={c.id}><input type="checkbox" checked={p.courseIds.includes(c.id)} onChange={() => toggle(c.id)} />{c.name}</label>))}</div>)}
        </fieldset>
        <Action run={async () => { await api('/teach/profile', { method: 'PUT', body: { ...p, hourlyRate: Number(p.hourlyRate) } }); setSaved(true); reload(); }}>Save profile</Action>
        {saved && <p role="status">Profile saved.</p>}
      </div>
    </section>
  );
}

export default function Teach() {
  const { data, error, reload } = useApi('/teach');
  if (error) return <div className="wrap page"><p className="notice bad" role="alert">{error}</p></div>;
  if (!data) return <p className="wrap page">Loading...</p>;
  const finish = (s, outcome) => async () => { await api(`/teach/sessions/${s.id}/finish`, { method: 'POST', body: { outcome } }); reload(); };
  return (
    <div className="wrap page">
      <h1>Teaching</h1>
      {!data.sessions.length && <p className="notice">No sessions booked yet.</p>}
      <ul className="sessions">
        {data.sessions.map((s) => (
          <li key={s.id}>
            <div className="when"><b>{day(s.starts_at)}</b>{time(s.starts_at)} to {time(s.ends_at)}</div>
            <div><b>{s.course}</b> with {s.student}{s.notes && <p className="muted">{s.notes}</p>}<p className="muted">You earn {money(s.tutor_payout_cents)}</p></div>
            <div className="row">{new Date(s.ends_at) > new Date()
              ? <a className="button small" href={s.meeting_url} target="_blank" rel="noreferrer">Join by video</a>
              : <><Action className="button small" run={finish(s, 'completed')}>Mark as completed</Action><Action className="button ghost small" run={finish(s, 'no_show')}>Student missed it</Action></>}</div>
          </li>
        ))}
      </ul>
      {data.earnings.length > 0 && <section>
        <h2>Earnings</h2>
        <div className="scroll"><table className="plain">
          <thead><tr><th>Month</th><th>Students paid</th><th>Site fee (20%)</th><th>You earned</th></tr></thead>
          <tbody>{data.earnings.map((e) => <tr key={e.month}><td>{plainDay(`${e.month}-15`, { month: 'long', year: 'numeric' })}</td><td>{money(e.paid_cents)}</td><td>{money(e.fee_cents)}</td><td><b>{money(e.earned_cents)}</b></td></tr>)}</tbody>
        </table></div>
      </section>}
      <div className="split"><OpenTime blocks={data.blocks} reload={reload} /><Profile profile={data.profile} reload={reload} /></div>
    </div>
  );
}
