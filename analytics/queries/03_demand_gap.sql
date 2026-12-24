-- Question: when do students look for a tutor and find nobody free?
SELECT s.name AS subject,
  CASE WHEN h.hour < 12 THEN 'Morning' WHEN h.hour < 17 THEN 'Afternoon' ELSE 'Evening' END AS part_of_day,
  count(*)::int                                             AS searches,
  count(*) FILTER (WHERE results_count = 0)::int            AS no_tutor_found,
  round(100.0 * avg((results_count = 0)::int), 1)::float    AS no_tutor_pct
FROM searches q
JOIN subjects s ON s.id = q.subject_id
CROSS JOIN LATERAL (SELECT EXTRACT(hour FROM q.wanted_at AT TIME ZONE 'America/New_York') AS hour) h
GROUP BY 1, 2
ORDER BY no_tutor_found DESC;
