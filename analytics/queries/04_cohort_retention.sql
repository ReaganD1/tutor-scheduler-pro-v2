-- Question: of the students who had their first session in a month, how many came back in later months?
WITH done AS (
  SELECT student_id, session_month FROM booking_facts WHERE status = 'completed' GROUP BY 1, 2
), cohorts AS (
  SELECT student_id, min(session_month) AS cohort FROM done GROUP BY 1
), sizes AS (
  SELECT cohort, count(*) AS size FROM cohorts GROUP BY 1
), activity AS (
  SELECT c.cohort,
    ((EXTRACT(year FROM d.session_month) - EXTRACT(year FROM c.cohort)) * 12
      + EXTRACT(month FROM d.session_month) - EXTRACT(month FROM c.cohort))::int AS months_later,
    count(*) AS active
  FROM cohorts c JOIN done d USING (student_id)
  GROUP BY 1, 2
)
SELECT to_char(s.cohort, 'YYYY-MM') AS cohort, s.size::int AS cohort_size, g.months_later,
  COALESCE(a.active, 0)::int AS active,
  round(100.0 * COALESCE(a.active, 0) / s.size, 1)::float AS retained_pct
FROM sizes s
CROSS JOIN generate_series(0, 6) AS g(months_later)
LEFT JOIN activity a ON a.cohort = s.cohort AND a.months_later = g.months_later
WHERE s.cohort + make_interval(months => g.months_later) <= (SELECT max(session_month) FROM done)
ORDER BY s.cohort, g.months_later;
