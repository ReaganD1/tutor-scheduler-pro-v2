-- Question: can the numbers be trusted? Every row should show 0 problems.
SELECT 'Charge differs from booking price' AS check_name, count(*)::int AS problems
FROM bookings b LEFT JOIN payments p ON p.booking_id = b.id AND p.kind = 'charge'
WHERE p.amount_cents IS DISTINCT FROM b.price_cents
UNION ALL
SELECT 'Refund is not the full price', count(*)::int
FROM payments r JOIN bookings b ON b.id = r.booking_id
WHERE r.kind = 'refund' AND -r.amount_cents <> b.price_cents
UNION ALL
SELECT 'Finished session has neither or both of payout and refund', count(*)::int
FROM bookings b
LEFT JOIN payouts o ON o.booking_id = b.id
LEFT JOIN payments r ON r.booking_id = b.id AND r.kind = 'refund'
WHERE b.status <> 'confirmed' AND (o.id IS NULL) = (r.id IS NULL)
UNION ALL
SELECT 'Money in does not equal platform fee plus payouts',
  (SELECT (sum(p.amount_cents) <> sum(b.platform_fee_cents + b.tutor_payout_cents) FILTER (WHERE p.kind = 'charge')
           - COALESCE(sum(b.price_cents) FILTER (WHERE p.kind = 'refund'), 0))::int
   FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE b.status <> 'confirmed')
UNION ALL
SELECT 'Review on a session that did not happen', count(*)::int
FROM reviews r JOIN bookings b ON b.id = r.booking_id WHERE b.status <> 'completed'
UNION ALL
SELECT 'Session starts before it was booked', count(*)::int
FROM bookings WHERE starts_at < booked_at;
