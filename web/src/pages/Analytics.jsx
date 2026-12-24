import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getSession, useApi } from '../api.js';
import { Action } from '../components/Bits.jsx';
import { plainDay } from '../format.js';

const usd = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const month = (m) => plainDay(`${m}-15`, m.endsWith('-01') ? { month: 'short', year: 'numeric' } : { month: 'short' });
const BLUE = '#257de0';
const axis = { tick: { fill: '#565d7e', fontSize: 13 }, tickLine: false, axisLine: false };

async function downloadExcel() {
  const res = await fetch('/api/analytics/report.xlsx', { headers: { Authorization: `Bearer ${getSession()?.token}` } });
  if (!res.ok) throw new Error('The report could not be made. Sign in again and retry.');
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await res.blob()), download: 'tutor-scheduler-report.xlsx' });
  link.click();
  URL.revokeObjectURL(link.href);
}

function Panel({ title, note, wide, children }) {
  return <section className={wide ? 'panel wide' : 'panel'}><h2>{title}</h2><p className="muted">{note}</p>{children}</section>;
}

function RateBars({ rows, x, y, n, name }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={rows} margin={{ top: 24, left: 0, right: 0 }} barCategoryGap="28%">
        <XAxis dataKey={x} {...axis} interval={0} /><YAxis hide domain={[0, 'dataMax']} />
        <Tooltip cursor={{ fill: '#eef3fb' }} formatter={(v, _k, p) => [`${v}% of ${p.payload[n]}`, name]} />
        <Bar dataKey={y} fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={64} isAnimationActive={false}>
          <LabelList dataKey={y} position="top" formatter={(v) => `${v.toFixed(1)}%`} fill="#1d2347" /></Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function Heat({ rows, cols, get, corner }) {
  const max = Math.max(...rows.flatMap((r) => cols.map((c) => get(r, c)?.value ?? 0)));
  return (
    <div className="scroll"><table className="heat">
      <thead><tr><th scope="col">{corner}</th>{cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r}><th scope="row">{r}</th>{cols.map((c) => {
        const cell = get(r, c);
        return cell ? <td key={c} title={cell.title} style={{ '--fill': `${Math.round(100 * cell.value / max)}%` }} data-deep={cell.value / max > 0.6 || undefined}>{cell.text}</td> : <td key={c} className="none" />;
      })}</tr>)}</tbody>
    </table></div>
  );
}

export default function Analytics() {
  const { data: d, error } = useApi('/analytics');
  if (error) return <div className="wrap page"><p className="notice bad" role="alert">{error}</p></div>;
  if (!d) return <p className="wrap page">Running the reports...</p>;

  const m = d.monthly_revenue;
  const [control, reminder] = d.reminder_experiment;
  const gap = d.demand_gap;
  const booked = sum(m, 'booked_usd'), platform = sum(m, 'platform_usd'), refunded = sum(m, 'refunded_usd');
  const missed = sum(gap, 'no_tutor_found'), searches = sum(gap, 'searches');
  const problems = sum(d.data_quality, 'problems');
  const topTen = d.tutor_concentration[9]?.running_share_pct;
  const cohorts = [...new Set(d.cohort_retention.filter((r) => r.months_later > 0).map((r) => r.cohort))];
  const top = Math.ceil(Math.max(...m.map((r) => r.platform_usd)) / 1000) * 1000;

  return (
    <div className="wrap page">
      <h1>Analytics</h1>
      <p>Simulated 2026 data. Each chart runs a SQL file from <code>analytics/queries</code>.</p>
      <Action className="button ghost small" run={downloadExcel}>Download as Excel</Action>
      <dl className="figures">
        <div><dt>Booked by students</dt><dd>{usd(booked)}</dd></div>
        <div><dt>Kept by the site</dt><dd>{usd(platform)}</dd></div>
        <div><dt>Refunded</dt><dd>{usd(refunded)}</dd></div>
        <div><dt>Searches with no free tutor</dt><dd>{(100 * missed / searches).toFixed(0)}%</dd></div>
        <div><dt>Data checks</dt><dd>{problems ? `${problems} problems` : `${d.data_quality.length} of ${d.data_quality.length} pass`}</dd></div>
      </dl>
      <div className="panels">
        <Panel wide title="Site revenue follows the school year" note="Dollars kept by the site after refunds and tutor pay, by month of session. December stops on the 20th.">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={m} margin={{ top: 12, right: 16, left: 4 }}>
              <CartesianGrid vertical={false} stroke="#e3e8f2" />
              <XAxis dataKey="month" tickFormatter={month} {...axis} /><YAxis tickFormatter={usd} width={64} domain={[0, top]} ticks={Array.from({ length: top / 1000 + 1 }, (_, i) => i * 1000)} {...axis} />
              <Tooltip labelFormatter={month} formatter={(v) => [usd(v), 'Kept by the site']} />
              <Line dataKey="platform_usd" stroke={BLUE} strokeWidth={2} dot={{ r: 4, fill: BLUE, strokeWidth: 0 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Where students find nobody free" note="Share of searches that returned no tutor">
          <Heat corner="Subject" rows={[...new Set(gap.map((r) => r.subject))]} cols={['Morning', 'Afternoon', 'Evening']}
            get={(s, p) => { const r = gap.find((x) => x.subject === s && x.part_of_day === p); return r && { value: r.no_tutor_pct, text: `${Math.round(r.no_tutor_pct)}%`, title: `${r.no_tutor_found} of ${r.searches} searches` }; }} />
        </Panel>
        <Panel title="Reminded students miss fewer sessions" note={`Missed sessions, by randomly assigned group (${control.students} and ${reminder.students} students)`}>
          <RateBars rows={d.reminder_experiment.map((r) => ({ ...r, label: r.reminder_group === 'control' ? 'No reminder' : 'Reminder' }))} x="label" y="no_show_pct" n="sessions" name="Missed" />
        </Panel>
        <Panel title="Bookings made far ahead are cancelled more" note="Share of bookings cancelled, by how far ahead they were made">
          <RateBars rows={d.cancellation_by_lead_time.map((r) => ({ ...r, label: r.booked_ahead.replace(' days or more', '+ days').replace('Under 1 day', '<1 day') }))} x="label" y="cancelled_pct" n="bookings" name="Cancelled" />
        </Panel>
        <Panel title="After a weak first session, fewer students return" note="Share who booked again within 45 days, by first rating">
          <RateBars rows={d.first_session_rating} x="first_rating" y="booked_again_pct" n="students" name="Booked again" />
        </Panel>
        <Panel wide title="How many students come back" note="Share of each starting month still having sessions in later months">
          <Heat corner="First session" rows={cohorts} cols={[1, 2, 3, 4, 5, 6].map((n) => `Month ${n}`)}
            get={(c, col) => { const r = d.cohort_retention.find((x) => x.cohort === c && `Month ${x.months_later}` === col); return r && { value: r.retained_pct, text: `${Math.round(r.retained_pct)}%`, title: `${r.active} of ${r.cohort_size} students` }; }} />
        </Panel>
        <Panel wide title="Subjects" note={topTen ? `The 10 highest earning tutors take ${Math.round(topTen)}% of all tutor pay` : ''}>
          <div className="scroll"><table className="plain">
            <thead><tr><th>Subject</th><th>Bookings</th><th>Students</th><th>Kept by the site</th><th>Price per hour</th><th>Cancelled</th><th>Rating</th></tr></thead>
            <tbody>{d.subject_performance.map((r) => <tr key={r.subject}><td>{r.subject}</td><td>{r.bookings.toLocaleString()}</td><td>{r.students}</td><td>{usd(r.platform_usd)}</td><td>${r.usd_per_hour.toFixed(2)}</td><td>{r.cancelled_pct.toFixed(1)}%</td><td>{r.avg_rating.toFixed(2)}</td></tr>)}</tbody>
          </table></div>
        </Panel>
      </div>
    </div>
  );
}
