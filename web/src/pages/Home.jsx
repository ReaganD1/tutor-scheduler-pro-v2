import { Link } from 'react-router-dom';
import { useApi } from '../api.js';
import { plainDay, plural } from '../format.js';

function Timetable() {
  const { data, error } = useApi('/tutors/timetable');
  if (error) return <p className="notice bad" role="alert">{error}</p>;
  if (!data) return <div className="timetable-wait" aria-label="Loading open tutors" />;
  const days = [...new Set(data.map((r) => r.day))];
  const subjects = [...new Map(data.map((r) => [r.subject_id, r.subject]))];
  const most = Math.max(...data.map((r) => r.tutors), 1);
  return (
    <div className="scroll">
      <table className="timetable">
        <caption>Tutors with open time in the next 7 days. Choose a box to see them.</caption>
        <thead>
          <tr><td />{days.map((d) => <th key={d} scope="col"><b>{plainDay(d, { weekday: 'short' })}</b> {plainDay(d, { month: 'short', day: 'numeric' })}</th>)}</tr>
        </thead>
        <tbody>
          {subjects.map(([id, name]) => (
            <tr key={id}>
              <th scope="row">{name}</th>
              {data.filter((r) => r.subject_id === id).map((r) => (
                <td key={r.day}>
                  {r.tutors
                    ? <Link to={`/tutors?subject=${id}&day=${r.day}`} style={{ '--fill': `${Math.round(100 * r.tutors / most)}%` }}
                        data-deep={r.tutors / most > 0.5 || undefined}
                        aria-label={`${plural(r.tutors, `${name} tutor`)} on ${plainDay(r.day, { weekday: 'long' })}`}>{r.tutors}</Link>
                    : <span aria-label="No tutors">0</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>See who can tutor you this week</h1>
          <p>Pick a subject and a day. Book 30, 60 or 90 minutes and meet by video.</p>
          <Timetable />
        </div>
      </section>
      <section className="wrap split">
        <div>
          <h2>How booking works</h2>
          <ol className="steps">
            <li><b>Choose a time.</b> You only see hours a tutor has open right now.</li>
            <li><b>Pay for that session.</b> The full price is shown before you confirm. There is no subscription.</li>
            <li><b>Join by video.</b> The meeting link is in My sessions as soon as you book.</li>
          </ol>
        </div>
        <div>
          <h2>If plans change</h2>
          <p>Cancel at least 24 hours before the session and you get a full refund. After that the tutor is paid, because the hour was held for you.</p>
          <h2>Want to teach?</h2>
          <p>Set your own rate and hours. You keep 80% of every session.</p>
          <p><Link className="button ghost" to="/signup?role=tutor">Sign up to tutor</Link></p>
        </div>
      </section>
    </>
  );
}
