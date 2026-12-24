# Tutor Scheduler Pro

An online tutoring marketplace with its own analytics. Students find a tutor with open time, book and meet by video.
Tutors set their hours and rate and keep 80%. Every search, booking and payment feeds a set of SQL reports.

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
