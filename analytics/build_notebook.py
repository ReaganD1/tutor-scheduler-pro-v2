"""Builds and runs analysis.ipynb. Edit the cells here, then: python analytics/build_notebook.py"""
from pathlib import Path
import nbformat as nbf
from nbclient import NotebookClient

HERE = Path(__file__).parent
cells = []
md = lambda t: cells.append(nbf.v4.new_markdown_cell(t.strip()))
code = lambda t: cells.append(nbf.v4.new_code_cell(t.strip()))

md("""
# Tutor Scheduler Pro: what should the site fix first?

**The data is simulated.** It comes from `server/src/seed.js`, with the rules listed in `docs/simulation.md`.
The aim is to show the method. The findings describe an invented business, not a real one.

SQL in `analytics/queries` answers the descriptive questions. This notebook checks the SQL totals independently,
then answers the questions that need statistics.
""")
code("""
import numpy as np, pandas as pd, matplotlib.pyplot as plt
import statsmodels.formula.api as smf
from scipy import stats

plt.rcParams.update({'figure.dpi': 110, 'font.size': 11, 'axes.spines.top': False, 'axes.spines.right': False,
                     'axes.titleweight': 'bold', 'axes.titlelocation': 'left'})
BLUE = '#257de0'
b = pd.read_csv('data/bookings.csv', parse_dates=['booked_at', 'starts_at'])
q = pd.read_csv('data/searches.csv', parse_dates=['searched_at', 'wanted_at'])
b.shape, q.shape
""")
md("## 1. Do pandas and SQL agree?\nThe same totals, computed a second way from the raw rows.")
code("""
sql = pd.read_csv('results/01_monthly_revenue.csv')
month = b.starts_at.dt.tz_convert('America/New_York').dt.strftime('%Y-%m')
mine = b.groupby(month).agg(bookings=('booking_id', 'size'), platform=('fee_kept_cents', 'sum'))
assert (mine.bookings.values == sql.bookings.values).all()
assert np.allclose(mine.platform.values / 100, sql.platform_usd.values)
assert (b.price_cents + b.refund_cents == b.fee_kept_cents + b.tutor_share_cents).all()
print(f"Match in all {len(sql)} months. Booked ${b.price_cents.sum()/100:,.0f}, kept by the site ${b.fee_kept_cents.sum()/100:,.0f}")
""")
md("""
## 2. Did reminders reduce missed sessions?
Students were split at random at sign-up. First, a check that the split looks fair: the two groups should have
a similar mix of channels and subjects.
""")
code("""
students = b.drop_duplicates('student_id')
for col in ['channel', 'subject']:
    p = stats.chi2_contingency(pd.crosstab(students[col], students.reminder_group)).pvalue
    print(f'{col}: p = {p:.2f}')
print(students.reminder_group.value_counts().to_dict())
""")
md("""
The **student** was randomized, not the session, and one student has many sessions. Treating sessions as
independent would make the result look more certain than it is. So the interval resamples whole students.
""")
code("""
held = b[b.status.isin(['completed', 'no_show'])].assign(missed=lambda d: (d.status == 'no_show').astype(int))
per = held.groupby(['reminder_group', 'student_id']).missed.agg(['sum', 'size'])
rng = np.random.default_rng(7)

def boot(arm, n=5000):
    a = per.loc[arm].to_numpy()
    s = a[rng.integers(0, len(a), (n, len(a)))].sum(axis=1)
    return s[:, 0] / s[:, 1]

rate = held.groupby('reminder_group').missed.mean() * 100
diff = (boot('reminder') - boot('control')) * 100
low, high = np.percentile(diff, [2.5, 97.5])
change = rate['reminder'] - rate['control']
print(f"No reminder {rate['control']:.1f}%, reminder {rate['reminder']:.1f}%")
print(f'Change {change:.1f} points, 95% interval {low:.1f} to {high:.1f}')
fit = smf.ols('missed ~ C(reminder_group)', held).fit(cov_type='cluster', cov_kwds={'groups': held.student_id})
print(f'Regression with student-clustered errors: p {"< 0.001" if fit.pvalues.iloc[1] < 0.001 else f"= {fit.pvalues.iloc[1]:.3f}"}')
""")
code("""
fig, ax = plt.subplots(figsize=(6.4, 3.4))
bars = ax.bar(['No reminder', 'Reminder'], rate[['control', 'reminder']], color=BLUE, width=.45)
err = np.array([[r - np.percentile(boot(a)*100, 2.5), np.percentile(boot(a)*100, 97.5) - r] for a, r in rate.items()]).T
ax.errorbar([0, 1], rate[['control', 'reminder']], yerr=err, fmt='none', ecolor='#1d2347', capsize=5)
for i, v in enumerate(rate[['control', 'reminder']]): ax.text(i + .06, v / 2, f'{v:.1f}%', color='white', ha='center', weight='bold')
ax.set(title='Reminded students miss fewer sessions', ylabel='Sessions missed (%)'); plt.tight_layout(); plt.savefig('figures/reminders.png'); plt.show()
""")
md("""
## 3. Does booking far ahead still matter once other things are held equal?
Long waits could just be more common in some subjects or among new students. A logistic model holds those fixed.
Errors are clustered by student.
""")
code("""
m = b.assign(cancelled=(b.status == 'cancelled').astype(int), first=(b.student_booking_no == 1).astype(int), price=b.price_cents / 100)
logit = smf.logit('cancelled ~ lead_days + first + price + C(subject)', m).fit(disp=0, cov_type='cluster', cov_kwds={'groups': m.student_id})
table = pd.DataFrame({'odds_ratio': np.exp(logit.params), 'low': np.exp(logit.conf_int()[0]), 'high': np.exp(logit.conf_int()[1]), 'p': logit.pvalues}).round(3)
table.drop('Intercept')
""")
code("""
r = table.loc['lead_days']
print(f'Each extra day of waiting multiplies the odds of a cancellation by {r.odds_ratio:.2f} (95% interval {r.low:.2f} to {r.high:.2f})')
early = m[m.lead_days >= 7]
print(f'Bookings made 7 or more days ahead: {len(early)/len(m):.0%} of bookings, {early.cancelled.sum()/m.cancelled.sum():.0%} of cancellations')
""")
md("""
**A warning in this table.** Subject and first booking also come out below p = 0.05, but the simulation has no rule that
links either one to cancelling. English simply had a lucky year and it is the comparison group. On real data there would be
no answer key to reveal that, so these two would need a second look on new data before anyone acted on them.
""")
md("""
## 4. How much is the shortage of evening tutors worth?
A rough ceiling, not a forecast. A student who finds nobody often tries again, and most retries are counted as
separate searches, so the number of lost bookings is lower than the number of failed searches.
""")
code("""
local = q.wanted_at.dt.tz_convert('America/New_York').dt.hour
gap = q[(q.results_count == 0) & (local >= 17) & q.subject.isin(['Math', 'Science'])]
all_failed = (q.results_count == 0).sum()
fee = b[b.subject.isin(['Math', 'Science'])].fee_kept_cents.mean() / 100
print(f'{len(gap)} failed evening searches in Math and Science: {len(gap)/all_failed:.0%} of all {all_failed} failed searches')
print(f'At ${fee:.2f} kept per booking, the most this could add is ${len(gap)*fee:,.0f}, or {len(gap)*fee/(b.fee_kept_cents.sum()/100):.0%} of site revenue')
""")
code("""
g = pd.read_csv('results/03_demand_gap.csv').pivot(index='subject', columns='part_of_day', values='no_tutor_found')[['Morning', 'Afternoon', 'Evening']]
g = g.loc[g.sum(axis=1).sort_values(ascending=False).index]
fig, ax = plt.subplots(figsize=(6.8, 3.4)); ax.imshow(g, cmap='Blues', aspect='auto', vmin=0)
for i in range(g.shape[0]):
    for j in range(3): ax.text(j, i, int(g.iloc[i, j]), ha='center', va='center', color='white' if g.iloc[i, j] > 240 else '#1d2347')
ax.set_xticks(range(3), g.columns); ax.set_yticks(range(len(g)), g.index); ax.tick_params(length=0); ax.spines[:].set_visible(False)
ax.set_title('Failed searches pile up in Math and Science evenings'); plt.tight_layout(); plt.savefig('figures/demand_gap.png'); plt.show()
""")
md("""
## 5. Recommendations
1. **Recruit evening tutors in Math and Science first.** That is where the largest number of students leave empty-handed.
2. **Send reminders to everyone.** The experiment shows a clear drop in missed sessions.
3. **Ask for a confirmation on bookings made a week or more ahead,** and test it with another random split before rolling it out.

## Limits
- The data is invented, so none of this is evidence about real students. The simulation contains a built-in reminder effect
  of 4.5 points and a built-in lead-time effect. This analysis found both, which is a check of the method.
- Lead time and first ratings were not randomized. Those results are associations.
- Only about 60% of sessions get a rating, and people who rate may differ from people who do not.
- December stops on the 20th, so its totals are not comparable with a full month.
""")
nb = nbf.v4.new_notebook(cells=cells, metadata={'kernelspec': {'name': 'python3', 'display_name': 'Python 3', 'language': 'python'}})
(HERE / 'figures').mkdir(exist_ok=True)
NotebookClient(nb, resources={'metadata': {'path': str(HERE)}}).execute()
nbf.write(nb, HERE / 'analysis.ipynb')
