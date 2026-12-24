-- Question: does a weak first session cost us the student?
-- Only first sessions with a rating and at least 45 days of history after them are counted.
WITH first_done AS (
  SELECT DISTINCT ON (student_id) student_id, booking_id, starts_at, rating
  FROM booking_facts WHERE status = 'completed' ORDER BY student_id, starts_at
), last_day AS (
  SELECT max(starts_at) AS t FROM booking_facts WHERE status <> 'confirmed'
)
SELECT CASE WHEN f.rating <= 3 THEN '1 to 3 stars' ELSE f.rating || ' stars' END AS first_rating,
  count(*)::int AS students,
  count(*) FILTER (WHERE again.yes)::int AS booked_again,
  round(100.0 * avg(again.yes::int), 1)::float AS booked_again_pct
FROM first_done f
CROSS JOIN last_day
CROSS JOIN LATERAL (
  SELECT EXISTS (SELECT 1 FROM booking_facts n WHERE n.student_id = f.student_id AND n.status <> 'confirmed'
    AND n.starts_at > f.starts_at AND n.starts_at <= f.starts_at + interval '45 days') AS yes
) again
WHERE f.rating IS NOT NULL AND f.starts_at <= last_day.t - interval '45 days'
GROUP BY 1 ORDER BY 1;
