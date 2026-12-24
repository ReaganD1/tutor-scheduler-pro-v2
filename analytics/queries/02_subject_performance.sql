-- Question: which subjects earn the most, and is it volume or price?
SELECT subject,
  count(*)::int                                                         AS bookings,
  count(DISTINCT student_id)::int                                       AS students,
  round(sum(fee_kept_cents) / 100.0, 2)::float                          AS platform_usd,
  round(100.0 * sum(fee_kept_cents) / sum(sum(fee_kept_cents)) OVER (), 1)::float AS platform_share_pct,
  round((sum(price_cents) / sum(hours) / 100.0)::numeric, 2)::float     AS usd_per_hour,
  round(100.0 * avg((status = 'cancelled')::int), 1)::float             AS cancelled_pct,
  round(avg(rating), 2)::float                                          AS avg_rating
FROM booking_facts
WHERE status <> 'confirmed'
GROUP BY subject
ORDER BY platform_usd DESC;
