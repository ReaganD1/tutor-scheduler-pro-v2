const TZ = 'America/New_York';
const f = (options) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...options });
const DAY = f({ weekday: 'short', month: 'short', day: 'numeric' });
const TIME = f({ hour: 'numeric', minute: '2-digit' });
const KEY = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });

export const day = (d) => DAY.format(new Date(d));
export const time = (d) => TIME.format(new Date(d));
export const dayKey = (d) => KEY.format(new Date(d));               // 2026-12-24, in New York
export const plainDay = (key, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(`${key}T12:00:00Z`));
export const money = (cents) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 ? 2 : 0 });
export const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

// A New York date and time from form fields -> UTC ISO string
export function fromNewYork(dateKey, hhmm) {
  const guess = new Date(`${dateKey}T${hhmm}:00Z`);
  const p = Object.fromEntries(f({ year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(guess).map((x) => [x.type, +x.value]));
  return new Date(2 * guess - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)).toISOString();
}
