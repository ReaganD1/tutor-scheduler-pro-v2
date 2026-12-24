-- Question: how is revenue moving month to month, after refunds and tutor pay?
WITH monthly AS (
  SELECT session_month,
    count(*)                                         AS bookings,
    count(*) FILTER (WHERE status = 'completed')     AS completed,
    count(DISTINCT student_id)                       AS students,
    sum(price_cents)                                 AS booked_cents,
    -sum(refund_cents)                               AS refunded_cents,
    sum(tutor_share_cents)                           AS tutor_cents,
    sum(fee_kept_cents)                              AS platform_cents
  FROM booking_facts
  WHERE status <> 'confirmed'                        -- finished sessions only
  GROUP BY session_month
)
SELECT to_char(session_month, 'YYYY-MM') AS month,
  bookings::int, completed::int, students::int,
  round(booked_cents / 100.0, 2)::float   AS booked_usd,
  round(refunded_cents / 100.0, 2)::float AS refunded_usd,
  round(tutor_cents / 100.0, 2)::float    AS tutor_usd,
  round(platform_cents / 100.0, 2)::float AS platform_usd,
  round(100.0 * platform_cents / NULLIF(lag(platform_cents) OVER (ORDER BY session_month), 0) - 100, 1)::float AS platform_change_pct
FROM monthly
ORDER BY session_month;
