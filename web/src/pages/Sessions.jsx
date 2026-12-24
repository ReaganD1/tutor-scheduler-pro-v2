import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { Action, Rating } from '../components/Bits.jsx';
import { day, money, time } from '../format.js';

const hoursUntil = (d) => (new Date(d) - Date.now()) / 3.6e6;

function Upcoming({ s, reload }) {
  const [asking, setAsking] = useState(false);
  const refund = hoursUntil(s.starts_at) >= 24;
  const cancel = async () => { await api(`/bookings/${s.id}/cancel`, { method: 'POST' }); reload(); };
  return (
    <li>
      <div className="when"><b>{day(s.starts_at)}</b>{time(s.starts_at)} to {time(s.ends_at)}</div>
      <div><b>{s.course}</b> with <Link to={`/tutors/${s.tutor_id}`}>{s.tutor}</Link>{s.notes && <p className="muted">{s.notes}</p>}</div>
      <div className="row">
        {hoursUntil(s.ends_at) > 0 ? <a className="button small" href={s.meeting_url} target="_blank" rel="noreferrer">Join by video</a> : <span className="muted">Waiting for your tutor to close this session</span>}
        {hoursUntil(s.starts_at) > 0 && !asking && <button className="button ghost small" onClick={() => setAsking(true)}>Cancel</button>}
      </div>
      {asking && (
        <div className="ask">
          <p>{refund ? `You will get ${money(s.price_cents)} back.` : `This session starts in less than 24 hours, so the ${money(s.price_cents)} is not refunded.`}</p>
          <div className="row"><Action className="button small" run={cancel}>Cancel this session</Action><button className="button ghost small" onClick={() => setAsking(false)}>Keep it</button></div>
        </div>
      )}
    </li>
  );
}

function Review({ s, reload }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const send = async () => { await api(`/bookings/${s.id}/review`, { method: 'POST', body: { rating, comment } }); reload(); };
  return (
    <div className="review-form">
      <div role="group" aria-label={`Rate ${s.tutor}`} className="stars">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} of 5 stars`} aria-pressed={n === rating} data-on={n <= rating || undefined} onClick={() => setRating(n)}>★</button>)}
      </div>
      {rating > 0 && <><input aria-label="Comment, optional" placeholder="What helped? (optional)" maxLength="500" value={comment} onChange={(e) => setComment(e.target.value)} /><Action className="button small" run={send}>Post review</Action></>}
    </div>
  );
}

export default function Sessions() {
  const { data, error, reload } = useApi('/bookings');
  const [showAll, setShowAll] = useState(false);
  const upcoming = data?.filter((s) => s.status === 'confirmed').reverse() ?? [];
  const past = data?.filter((s) => s.status !== 'confirmed') ?? [];
  const label = (s) => (s.status === 'cancelled' ? `Cancelled, ${s.refunded ? 'refunded' : 'not refunded'}` : s.status === 'no_show' ? 'Missed' : null);
  return (
    <div className="wrap page">
      <h1>My sessions</h1>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {data && !upcoming.length && <p className="notice">Nothing booked yet. <Link to="/tutors">Find a tutor</Link></p>}
      <ul className="sessions">{upcoming.map((s) => <Upcoming key={s.id} s={s} reload={reload} />)}</ul>
      {past.length > 0 && <>
        <h2>Past sessions</h2>
        <ul className="sessions past">
          {(showAll ? past : past.slice(0, 8)).map((s) => (
            <li key={s.id}>
              <div className="when"><b>{day(s.starts_at)}</b>{money(s.price_cents)}</div>
              <div><b>{s.course}</b> with <Link to={`/tutors/${s.tutor_id}`}>{s.tutor}</Link></div>
              <div>{label(s) ?? (s.rating ? <Rating value={s.rating} /> : <Review s={s} reload={reload} />)}</div>
            </li>
          ))}
        </ul>
        {past.length > 8 && !showAll && <button className="link" onClick={() => setShowAll(true)}>Show all {past.length}</button>}
      </>}
    </div>
  );
}
