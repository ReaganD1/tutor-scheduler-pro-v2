# Data dictionary: `booking_facts`

One row per booking. All reports read this view, defined in `db/schema.sql`. `analytics/data/bookings.csv` is an export of it.

| Column | Meaning |
|---|---|
| booking_id, student_id, tutor_id | Keys |
| subject, course | What was taught |
| booked_at, starts_at | UTC timestamps |
| starts_local, session_month | The session start in New York time (not in the CSV) |
| hours | Session length: 0.5, 1 or 1.5 |
| lead_days | Days between booking and session |
| status | `confirmed` (not finished yet), `completed`, `cancelled`, `no_show` |
| price_cents | What the student was charged |
| refund_cents | Zero, or the full price as a negative number |
| fee_kept_cents | The site's 20%, or 0 if refunded |
| tutor_share_cents | The tutor's 80%, or 0 if refunded |
| rating | 1 to 5, empty if not rated |
| channel | How the student found the site |
| reminder_group | Experiment arm: `control` or `reminder` |
| student_booking_no | 1 for the student's first session by start time, then 2, 3 and so on |

`price_cents + refund_cents = fee_kept_cents + tutor_share_cents` on every row.
