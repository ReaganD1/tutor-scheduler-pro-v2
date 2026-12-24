-- Question: does a reminder message cut no-shows? Students were split at random at sign-up.
-- Cancelled sessions are left out: a no-show is only possible when the session was still on.
SELECT reminder_group,
  count(DISTINCT student_id)::int AS students,
  count(*)::int AS sessions,
  count(*) FILTER (WHERE status = 'no_show')::int AS no_shows,
  round(100.0 * avg((status = 'no_show')::int), 2)::float AS no_show_pct
FROM booking_facts
WHERE status IN ('completed', 'no_show') AND reminder_group IS NOT NULL
GROUP BY reminder_group
ORDER BY reminder_group;
