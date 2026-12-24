-- Question: are sessions booked far ahead cancelled more often?
WITH buckets AS (
  SELECT *, CASE WHEN lead_days < 1 THEN 1 WHEN lead_days < 3 THEN 2 WHEN lead_days < 7 THEN 3 WHEN lead_days < 14 THEN 4 ELSE 5 END AS b
  FROM booking_facts WHERE status <> 'confirmed'
)
SELECT (ARRAY['Under 1 day', '1 to 3 days', '3 to 7 days', '7 to 14 days', '14 days or more'])[b] AS booked_ahead,
  count(*)::int AS bookings,
  count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
  round(100.0 * avg((status = 'cancelled')::int), 1)::float AS cancelled_pct,
  round(-sum(refund_cents) / 100.0, 2)::float AS refunded_usd
FROM buckets GROUP BY b ORDER BY b;
