import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../api.js';
import { day, dayKey, money, plural, time } from '../format.js';
import { Rating } from '../components/Bits.jsx';

export default function Tutors() {
  const [params, setParams] = useSearchParams();
  const value = (name) => params.get(name) ?? '';
  const { data: subjects } = useApi('/tutors/subjects');
  const { data: tutors, error } = useApi(`/tutors?${params}`);
  const courses = subjects?.find((s) => String(s.id) === value('subject'))?.courses ?? [];
  const set = (name) => (e) => {
    const next = new URLSearchParams(params);
    if (e.target.value) next.set(name, e.target.value); else next.delete(name);
    if (name === 'subject') next.delete('course');
    setParams(next, { replace: true });
  };

  return (
    <div className="wrap page">
      <h1>Find a tutor</h1>
      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <label>Subject
          <select value={value('subject')} onChange={set('subject')}>
            <option value="">Any subject</option>
            {subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        <label>Course
          <select value={value('course')} onChange={set('course')} disabled={!courses.length}>
            <option value="">{courses.length ? 'Any course' : 'Pick a subject first'}</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label>Day <input type="date" min={dayKey(new Date())} value={value('day')} onChange={set('day')} /></label>
        <label>Time of day
          <select value={value('part')} onChange={set('part')}>
            <option value="">Any time</option>
            <option value="morning">Morning, before 12</option>
            <option value="afternoon">Afternoon, 12 to 5</option>
            <option value="evening">Evening, after 5</option>
          </select></label>
        <label>Most per hour
          <select value={value('maxRate')} onChange={set('maxRate')}>
            <option value="">Any price</option>
            {[25, 30, 35, 40, 45].map((n) => <option key={n} value={n}>${n}</option>)}
          </select></label>
      </form>

      {error && <p className="notice bad" role="alert">{error}</p>}
      {tutors && <p className="count" role="status">{plural(tutors.length, 'tutor')} with open time</p>}
      {tutors?.length === 0 && (
        <p className="notice">Nobody is open for that search. Try another day or time, or <button className="link" onClick={() => setParams({})}>clear the filters</button>.</p>
      )}
      <ul className="tutors">
        {tutors?.map((t) => (
          <li key={t.id}>
            <div>
              <h2><Link to={`/tutors/${t.id}`}>{t.name}</Link></h2>
              <p>{t.headline}</p>
              <p className="muted">{t.courses.join(', ')}</p>
            </div>
            <div><Rating value={t.rating} count={t.reviews} /></div>
            <div><span className="muted">Next open</span><br />{day(t.next_open)}, {time(t.next_open)}</div>
            <div className="rate"><b>{money(t.hourly_rate_cents)}</b> an hour</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
