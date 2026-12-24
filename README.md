# Tutor Scheduler Pro

An online tutoring marketplace with its own analytics. Students find a tutor with open time, book and meet by video.
Tutors set their hours and rate and keep 80%. Every search, booking and payment feeds a set of SQL reports.

![Analytics page](docs/analytics.png)

> **Demo data.** All people, reviews and sales are simulated ([how](docs/simulation.md)), and the payment step moves no money.

## What the analysis found

| Question | Answer in the simulated 2026 data | Where |
|---|---|---|
| Where do we lose students? | 28% of searches found no free tutor. Math and Science evenings are half of those. | [SQL](analytics/queries/03_demand_gap.sql) |
| Do reminders work? | Missed sessions were 7.7% with a reminder and 12.9% without. Difference 5.2 points, 95% interval 3.1 to 7.4. | [Notebook](analytics/analysis.ipynb) |
| Which bookings get cancelled? | Bookings made 7 or more days ahead are 17% of bookings and 37% of cancellations. | [SQL](analytics/queries/06_cancellation_by_lead_time.sql) |
| Does the first session matter? | 80% booked again after 5 stars, 51% after 1 to 3 stars. | [SQL](analytics/queries/08_first_session_rating.sql) |

**Recommendation:** recruit evening Math and Science tutors first, send reminders to everyone, and test a confirmation step
for bookings made a week or more ahead. Limits are listed at the end of the [notebook](analytics/analysis.ipynb).

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer. PostgreSQL is included through
[PGlite](https://pglite.dev), so there is no database to install.

```bash
npm install
npm run build
npm start            # http://localhost:3001
```

The sign-in page has one-click demo accounts for a student, a tutor and an analyst.

| Command | What it does |
|---|---|
| `npm run dev` | Development mode on http://localhost:5173 |
| `npm test` | 18 tests: access rules, money, double booking, user management, report totals |
| `npm run seed` | Reset the demo data (stop the server first) |
| `npm run analyze` | Run all SQL files and write the CSV results |
| `pip install -r analytics/requirements.txt`, then `python analytics/build_notebook.py` | Rebuild the notebook |

### Admin account

The demo analyst can only view reports. To manage users, make your own admin:

1. Create a student account on the website, then stop the app.
2. Run `npm run make-admin you@example.com` with the email you used.
3. Start the app and sign in again. The **Users** page can edit, close, reopen and delete accounts.

Deleting someone who has bookings erases their personal details and keeps the bookings, so the money reports stay correct.

## How it fits together

```
web/        React + Vite          student, tutor and analyst pages
server/     Node + Express        accounts, booking, payments, Excel export
db/         PostgreSQL schema     tables, rules and the booking_facts view
analytics/  SQL + Python          queries, results, raw CSVs, notebook
```

The analytics page, the Excel report, the CSV files and the notebook all use the same SQL files, so they cannot drift apart.

- **No double bookings.** A PostgreSQL exclusion constraint rejects overlapping times, even when requests arrive together.
- **Money adds up.** Amounts are whole cents. Six [data quality checks](analytics/queries/00_data_quality.sql) reconcile charges, refunds, fees and payouts.
- **Failed searches are kept.** Bookings only show demand that was met. The `searches` table shows the rest.

## Not built

- Real payments. `server/src/payments.js` is the one file to replace with a provider such as Stripe.
- Sending the reminder messages. The app assigns students to a group, and the effect in the data is simulated.
- Password reset and email verification.

## Hosting

Any Node host works: build with `npm install && npm run build`, start with `npm start`, and set `NODE_ENV=production` and
`JWT_SECRET`. If the host clears its disk on restart, the demo data is rebuilt at the next start.

*Version 1 (2024) was a course project on MySQL. Version 2 is a rebuild with a new schema, interface and analytics.*
