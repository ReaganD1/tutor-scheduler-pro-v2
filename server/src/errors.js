export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function errorHandler(err, _req, res, _next) {
  if (err.name === 'ZodError')
    return res.status(400).json({ message: err.issues[0].message });
  if (err.status) return res.status(err.status).json({ message: err.message });
  // Postgres error codes: 23P01 = overlapping time range, 23505 = duplicate value
  if (err.code === '23P01') {
    const message = {
      tutor_not_double_booked: 'Someone just booked that time. Pick another one.',
      student_not_double_booked: 'You already have a session at that time.',
    }[err.constraint] ?? 'That overlaps a time you already added.';
    return res.status(409).json({ message });
  }
  if (err.code === '23505') return res.status(409).json({ message: 'That already exists.' });
  console.error(err);
  res.status(500).json({ message: 'Something went wrong on the server. Try again.' });
}
