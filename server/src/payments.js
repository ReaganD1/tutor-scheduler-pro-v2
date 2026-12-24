// Payment provider. This one is a stand-in: it moves no money and never asks for a card number.
// To take real payments, replace these two functions with calls to a provider such as Stripe.
import { randomUUID } from 'node:crypto';
import { PLATFORM_FEE } from './config.js';

export const charge = async (_amountCents) => ({ ref: `demo_ch_${randomUUID()}` });
export const refund = async (_chargeRef) => ({ ref: `demo_re_${randomUUID()}` });

export function quote(hourlyRateCents, minutes) {
  const price = Math.round((hourlyRateCents * minutes) / 60);
  const fee = Math.round(price * PLATFORM_FEE);
  return { price_cents: price, platform_fee_cents: fee, tutor_payout_cents: price - fee };
}

// booking needs id, price_cents and the provider_ref of its charge
export async function cancelWithRefund(tx, booking) {
  await tx.query(`UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [booking.id]);
  const back = await refund(booking.provider_ref);
  await tx.query(`INSERT INTO payments (booking_id, kind, amount_cents, provider_ref) VALUES ($1, 'refund', $2, $3)`,
    [booking.id, -booking.price_cents, back.ref]);
}
