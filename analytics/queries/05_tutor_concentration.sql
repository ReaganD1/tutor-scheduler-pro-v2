-- Question: does the site depend on a few tutors?
WITH per_tutor AS (
  SELECT tutor_id, min(subject) AS subject, count(*) FILTER (WHERE status = 'completed') AS sessions,
    sum(tutor_share_cents) AS earned_cents, avg(rating) AS rating
  FROM booking_facts WHERE status <> 'confirmed' GROUP BY tutor_id
)
SELECT rank() OVER (ORDER BY earned_cents DESC)::int AS tutor_rank, tutor_id, subject, sessions::int,
  round(earned_cents / 100.0, 2)::float AS earned_usd,
  round(rating, 2)::float AS avg_rating,
  round(100.0 * sum(earned_cents) OVER (ORDER BY earned_cents DESC, tutor_id) / sum(earned_cents) OVER (), 1)::float AS running_share_pct
FROM per_tutor
ORDER BY tutor_rank, tutor_id;
