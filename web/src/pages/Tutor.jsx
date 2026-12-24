import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { Action, Rating } from '../components/Bits.jsx';
import { day, dayKey, money, plural, time } from '../format.js';

export default function Tutor({ role }) {
  const { id } = useParams();
  const { pathname } = useLocation();
  const [minutes, setMinutes] = useState(60);
  const [slot, setSlot] = useState('');
  const [courseId, setCourseId] = useState('');
  const [notes, setNotes] = useState('');
  const [booked, setBooked] = useState(null);
  const { data: tutor, error } = useApi(`/tutors/${id}`);
  const { data: openings, reload } = useApi(`/tutors/${id}/openings?minutes=${minutes}`);

  if (error) return <div className="wrap page"><h1>Tutor not found</h1><p>{error} <Link to="/tutors">See all tutors</Link></p></div>;
  if (!tutor) return <p className="wrap page">Loading...</p>;

  if (booked) return (
    <div className="wrap page narrow">
      <h1>Your session is booked</h1>
      <p className="big">{day(booked.starts_at)}, {time(booked.starts_at)} to {time(booked.ends_at)} with {tutor.name}.</p>
      <p>Demo payment of {money(booked.price_cents)} recorded. No real money moved.</p>
      <p><a className="button" href={booked.meeting_url} target="_blank" rel="noreferrer">Open the meeting link</a> <Link className="button ghost" to="/sessions">Go to My sessions</Link></p>
    </div>
  );

  const days = Object.entries(Object.groupBy(openings ?? [], dayKey));
  const price = Math.round((tutor.hourly_rate_cents * minutes) / 60);
  const course = courseId || tutor.courses[0]?.id;
  const chosen = openings?.includes(slot) ? slot : '';

  const book = async () => {
    try {
      setBooked(await api('/bookings', { method: 'POST', body: { tutorId: tutor.id, courseId: Number(course), startsAt: chosen, minutes, notes } }));
    } catch (e) { reload(); throw e; }
  };

  return (
    <div className="wrap page booking">
      <section>
        <h1>{tutor.name}</h1>
        <p className="big">{tutor.headline}</p>
        <p><Rating value={tutor.rating} /> <span className="muted">{plural(tutor.sessions, 'session')} completed, {money(tutor.hourly_rate_cents)} an hour</span></p>
        <p>{tutor.bio}</p>

        <h2>Choose a time</h2>
        <div className="choices" role="group" aria-label="Session length">
          {[30, 60, 90].map((m) => <button key={m} type="button" aria-pressed={m === minutes} onClick={() => setMinutes(m)}>{m} minutes</button>)}
        </div>
        {openings && !days.length && <p className="notice">No open time of this length in the next two weeks. Try a shorter session.</p>}
        <div className="days">
          {days.map(([key, times]) => (
            <div key={key}>
              <h3>{day(times[0])}</h3>
              <div className="slots">{times.map((t) => <button key={t} type="button" aria-pressed={t === chosen} onClick={() => setSlot(t)}>{time(t)}</button>)}</div>
            </div>
          ))}
        </div>

        {tutor.reviews.length > 0 && <>
          <h2>Recent reviews</h2>
          <ul className="reviews">
            {tutor.reviews.map((r, i) => <li key={i}><Rating value={r.rating} /> {r.comment} <span className="muted">{r.course}</span></li>)}
          </ul>
        </>}
      </section>

      <aside className="summary" aria-label="Your booking">
        <h2>Your booking</h2>
        <p className={chosen ? 'chosen' : 'muted'}>{chosen ? <>{day(chosen)}<br />{time(chosen)}, {minutes} minutes</> : 'Choose a time to continue.'}</p>
        <label>Course
          <select value={course} onChange={(e) => setCourseId(e.target.value)}>{tutor.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>What do you need help with?
          <textarea rows="3" maxLength="500" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Problem set 4, questions 2 to 5" /></label>
        <p className="total"><span>Total</span><b>{money(price)}</b></p>
        {role === 'student'
          ? <Action run={book} disabled={!chosen}>Book and pay {money(price)}</Action>
          : role ? <p className="notice">Sign in with a student account to book.</p>
            : <Link className="button" to="/login" state={{ from: pathname }}>Sign in to book</Link>}
        <p className="muted">Demo payment, no card needed. Full refund up to 24 hours before.</p>
      </aside>
    </div>
  );
}
