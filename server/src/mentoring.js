// Mentor sessions with a SIMULATED escrow.
//
// No money moves: a booking gets a fake payment reference, and the same state
// machine a real gateway would drive. A real gateway (Razorpay, Stripe) plugs in
// at two points: creating the payment reference when a booking is HELD, and
// issuing the refund or the mentor payout on the transitions below.
import { db, nextId, findMentor, findMentorByUser, findUser } from './store.js';
import { photoHref } from './storage.js';
import { audit } from './store.js';

export const COMMISSION_PCT = 15;      // platform share of a released session
export const GRACE_MINUTES = 15;       // how long after the start both may join
export const CANCEL_WINDOW_MINUTES = 120;

export const bookingLabel = (b) => ({
  HELD: 'Held in escrow',
  RELEASED: 'Released to the mentor',
  AUTO_REFUNDED: 'Refunded: mentor did not join',
  FORFEITED: 'Forfeited: late cancellation or no-show',
  CANCELLED: 'Cancelled and refunded',
}[b.status] || b.status);

export function mentorCard(mentor) {
  const user = findUser(mentor.userId);
  return {
    ...mentor,
    name: user?.name || mentor.name,
    email: user?.email || '',
    // The face the student sees on the mentor card; null keeps the initials.
    photoUrl: photoHref(user),
    slots: mentor.slots.map((slot) => ({
      ...slot,
      booked: db.bookings.some((b) => b.slotId === slot.id && ['HELD', 'RELEASED'].includes(b.status)),
    })),
  };
}

export function bookingCard(booking) {
  const mentor = findMentor(booking.mentorId);
  const student = findUser(booking.studentUserId);
  return {
    ...booking,
    statusLabel: bookingLabel(booking),
    mentorName: mentor ? (findUser(mentor.userId)?.name || mentor.name) : 'Mentor',
    studentName: student?.name || 'Student',
    mentorRate: mentor?.ratePerSession ?? booking.amount,
  };
}

/** Money split for a released session. Simulated: nothing is transferred. */
export function split(amount) {
  const commission = Math.round((amount * COMMISSION_PCT) / 100);
  return { amount, commission, payout: amount - commission, commissionPct: COMMISSION_PCT };
}

/**
 * Both sides must join inside the grace window. Called on every join and on every
 * read, so a session nobody joined resolves without a background job.
 */
export function settleDue(now = Date.now()) {
  let changed = 0;
  for (const booking of db.bookings) {
    if (booking.status !== 'HELD') continue;
    const start = new Date(booking.startsAt).getTime();
    const windowEnd = start + GRACE_MINUTES * 60 * 1000;
    if (now < windowEnd) continue;
    const mentor = findMentor(booking.mentorId);
    if (booking.studentJoinedAt && booking.mentorJoinedAt) {
      release(booking, mentor);
    } else if (booking.studentJoinedAt && !booking.mentorJoinedAt) {
      // The student turned up and the mentor did not: the money goes back.
      booking.status = 'AUTO_REFUNDED';
      booking.settledAt = new Date(now).toISOString();
      booking.reason = `Mentor did not join within ${GRACE_MINUTES} minutes`;
      booking.refundRef = `SIM-REFUND-${booking.paymentRef}`;
      audit({ tenantId: booking.tenantId, actorUserId: null, action: 'booking.auto_refunded', entityType: 'booking', entityId: booking.id, metadata: { reason: booking.reason } });
    } else if (!booking.studentJoinedAt) {
      // The student never turned up: the mentor keeps the fee.
      booking.status = 'FORFEITED';
      booking.settledAt = new Date(now).toISOString();
      booking.reason = 'Student did not join';
      if (mentor) {
        mentor.payoutBalance = Number(mentor.payoutBalance || 0) + split(booking.amount).payout;
      }
      audit({ tenantId: booking.tenantId, actorUserId: null, action: 'booking.forfeited', entityType: 'booking', entityId: booking.id, metadata: { reason: booking.reason } });
    }
    changed += 1;
  }
  return changed;
}

function release(booking, mentor) {
  booking.status = 'RELEASED';
  booking.settledAt = new Date().toISOString();
  const money = split(booking.amount);
  booking.commission = money.commission;
  booking.payout = money.payout;
  booking.payoutRef = `SIM-PAYOUT-${booking.id}`;
  if (mentor) mentor.payoutBalance = Number(mentor.payoutBalance || 0) + money.payout;
  audit({ tenantId: booking.tenantId, actorUserId: null, action: 'booking.released', entityType: 'booking', entityId: booking.id, metadata: money });
}

/** Records one side joining, and releases the escrow when both have joined. */
export function joinBooking(booking, side, userId) {
  settleDue();
  if (booking.status !== 'HELD') return { error: `This session is ${bookingLabel(booking).toLowerCase()}`, status: 409 };
  const now = new Date();
  const start = new Date(booking.startsAt).getTime();
  if (now.getTime() > start + GRACE_MINUTES * 60 * 1000) {
    return { error: 'The join window has closed', status: 410 };
  }
  if (side === 'student') booking.studentJoinedAt = now.toISOString();
  else booking.mentorJoinedAt = now.toISOString();
  audit({ tenantId: booking.tenantId, actorUserId: userId, action: `booking.${side}_joined`, entityType: 'booking', entityId: booking.id, metadata: { at: now.toISOString() } });
  if (booking.studentJoinedAt && booking.mentorJoinedAt) {
    release(booking, findMentor(booking.mentorId));
  }
  return { booking };
}

/** A student cancelling: free outside the window, forfeited inside it. */
export function cancelBooking(booking, userId) {
  settleDue();
  if (booking.status !== 'HELD') return { error: `This session is ${bookingLabel(booking).toLowerCase()}`, status: 409 };
  const start = new Date(booking.startsAt).getTime();
  const late = Date.now() > start - CANCEL_WINDOW_MINUTES * 60 * 1000;
  booking.status = late ? 'FORFEITED' : 'CANCELLED';
  booking.settledAt = new Date().toISOString();
  booking.reason = late ? `Cancelled inside the ${CANCEL_WINDOW_MINUTES} minute window` : 'Cancelled in time';
  if (!late) booking.refundRef = `SIM-REFUND-${booking.paymentRef}`;
  else {
    const mentor = findMentor(booking.mentorId);
    if (mentor) mentor.payoutBalance = Number(mentor.payoutBalance || 0) + split(booking.amount).payout;
  }
  audit({ tenantId: booking.tenantId, actorUserId: userId, action: late ? 'booking.forfeited' : 'booking.cancelled', entityType: 'booking', entityId: booking.id, metadata: { reason: booking.reason } });
  return { booking };
}

/** Books a slot and holds the fee in the simulated escrow. */
export function createBooking({ mentor, studentUser, slotId, note }) {
  settleDue();
  const slot = mentor.slots.find((s) => s.id === slotId);
  if (!slot) return { error: 'That slot is not on this mentor’s calendar', status: 404 };
  if (db.bookings.some((b) => b.slotId === slot.id && ['HELD', 'RELEASED'].includes(b.status))) {
    return { error: 'Someone booked that slot first', status: 409 };
  }
  if (new Date(slot.startsAt).getTime() < Date.now()) {
    return { error: 'That slot is in the past', status: 422 };
  }
  const booking = {
    id: nextId('bkg'), tenantId: null, mentorId: mentor.id, studentUserId: studentUser.id,
    slotId: slot.id, startsAt: slot.startsAt, minutes: slot.minutes,
    amount: mentor.ratePerSession, currency: 'INR',
    status: 'HELD',
    paymentRef: `SIM-PAY-${nextId('pay')}`,   // a real gateway returns its own id here
    note: note ? String(note).slice(0, 200) : '',
    createdAt: new Date().toISOString(),
    studentJoinedAt: null, mentorJoinedAt: null, settledAt: null, reason: null,
    reschedules: [],   // each time the mentor moved this session, with the time it moved from
  };
  db.bookings.push(booking);
  audit({ tenantId: null, actorUserId: studentUser.id, action: 'booking.held', entityType: 'booking', entityId: booking.id, metadata: { mentor: mentor.id, amount: booking.amount, simulated: true } });
  return { booking };
}
