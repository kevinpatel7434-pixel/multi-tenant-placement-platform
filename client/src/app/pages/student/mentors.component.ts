import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, Booking, MentorCard, Payment, errorText } from '../../core/api.service';
import { PaymentSuccessComponent } from '../../core/payment-success.component';
import { PaymentsListComponent } from '../../core/payments-list.component';
import { BusyDirective } from '../../core/busy.directive';
import { IconComponent } from '../../core/icon.component';
import { AvatarComponent } from '../../core/avatar.component';

/**
 * Mentors a student can book. The fee is held in a simulated escrow: nothing is
 * charged, and the state machine is the one a real gateway would drive.
 */
@Component({
    selector: 'app-student-mentors',
    imports: [FormsModule, IconComponent, AvatarComponent, PaymentSuccessComponent, PaymentsListComponent, BusyDirective],
    template: `
        <div class="page-head">
            <div>
                <h1>Mentors</h1>
                <p class="sub">Book a paid session with an industry mentor. Payments are simulated in this project.</p>
            </div>
            <div class="page-actions"><span class="chip warn">Simulated escrow · {{ commissionPct() }}% platform fee</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 12px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 12px">{{ message() }}</div> }
        <app-payment-success [payment]="payment()" />

        <div class="card" style="margin-bottom: 14px">
            <div class="card-head"><h2>Available mentors</h2></div>
            <div class="card-body flush">
                <div class="table-wrap"><table class="table">
                    <thead><tr><th>Mentor</th><th>Expertise</th><th class="num">Rate</th><th>Next slots</th><th></th></tr></thead>
                    <tbody>
                        @for (m of mentors(); track m.id) {
                            <tr>
                                <td>
                                    <div class="inline" style="gap: 8px; align-items: center">
                                        <app-avatar [name]="m.name || ''" [photo]="m.photoUrl" [size]="34" />
                                        <div class="cell-strong">{{ m.name }}</div>
                                    </div>
                                    @if (m.rating) {
                                        <div class="cell-sub">★ {{ m.rating }}/5@if (m.ratingsCount) { <span> · {{ m.ratingsCount }} rating{{ m.ratingsCount === 1 ? '' : 's' }}</span> }</div>
                                    } @else { <div class="cell-sub">No ratings yet</div> }
                                    <div class="cell-sub">{{ m.bio }}</div>
                                </td>
                                <td class="cell-sub">{{ m.expertise.join(', ') }}</td>
                                <td class="num">₹{{ m.ratePerSession }}</td>
                                <td>
                                    <div class="inline" style="gap: 6px">
                                        @for (s of freeSlots(m); track s.id) {
                                            <button type="button" class="btn sm ghost" [appBusy]="booking() === s.id" (click)="book(m, s.id)">{{ s.startsAt.slice(5, 16).replace('T', ' ') }}</button>
                                        } @empty { <span class="cell-sub">No open slots</span> }
                                    </div>
                                </td>
                                <td></td>
                            </tr>
                        } @empty { <tr><td colspan="5"><div class="empty">No mentors yet.</div></td></tr> }
                    </tbody>
                </table></div>
            </div>
        </div>

        <div class="card">
            <div class="card-head">
                <div>
                    <h2>My sessions</h2>
                    <div class="card-title-note">Join within {{ graceMinutes() }} minutes of the start. Cancel early for a full refund; a late cancel is forfeited.</div>
                </div>
            </div>
            <div class="card-body flush">
                @if (bookings().length) {
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Mentor</th><th>When</th><th class="num">Fee</th><th>State</th><th>Actions</th></tr></thead>
                        <tbody>
                            @for (b of bookings(); track b.id) {
                                <tr>
                                    <td class="cell-strong">{{ b.mentorName }}</td>
                                    <td class="cell-sub">{{ b.startsAt.slice(0, 16).replace('T', ' ') }}</td>
                                    <td class="num">₹{{ b.amount }}</td>
                                    <td>
                                        <span class="chip" [class.ok]="b.status === 'RELEASED'" [class.warn]="b.status === 'HELD'" [class.bad]="b.status === 'FORFEITED'">{{ b.statusLabel }}</span>
                                        <div class="cell-sub">{{ b.paymentRef }}</div>
                                    </td>
                                    <td>
                                        <div class="inline">
                                            @if (b.status === 'HELD') {
                                                <button type="button" class="btn sm" (click)="join(b)"><app-icon name="play"></app-icon>{{ b.studentJoinedAt ? 'Joined' : 'Join' }}</button>
                                                <button type="button" class="btn sm ghost" (click)="cancel(b)">Cancel</button>
                                            } @else {
                                                @if (b.rating) {
                                                    <span class="chip ok">★ {{ b.rating.stars }}/5</span>
                                                } @else if (b.status === 'RELEASED') {
                                                    <button type="button" class="btn sm" (click)="openRating(b)"><app-icon name="star"></app-icon>Rate session</button>
                                                } @else {
                                                    <span class="cell-sub">{{ b.reason || '—' }}</span>
                                                }
                                            }
                                        </div>
                                    </td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                } @else { <div class="empty">No sessions booked yet.</div> }

                @if (ratingFor(); as b) {
                    <div class="notice accent rating-panel" style="margin: 12px 16px 16px">
                        <div class="cell-strong">Rate your session with {{ b.mentorName }}</div>
                        <div class="inline" style="margin-top: 8px; gap: 6px">
                            @for (star of starOptions; track star) {
                                <button type="button" class="btn sm" [class.ghost]="ratingStars() < star" (click)="ratingStars.set(star)">★ {{ star }}</button>
                            }
                        </div>
                        <div class="field" style="margin-top: 8px">
                            <label class="label">A line about the session <span class="tiny muted">(optional)</span></label>
                            <input class="input" [(ngModel)]="ratingComment" name="ratingComment" placeholder="Cleared my doubts on DBMS normalisation" />
                        </div>
                        <div class="inline" style="margin-top: 8px">
                            <button type="button" class="btn sm" [disabled]="!ratingStars()" (click)="submitRating(b)"><app-icon name="check"></app-icon>Send rating</button>
                            <button type="button" class="btn sm ghost" (click)="ratingFor.set(null)">Cancel</button>
                        </div>
                    </div>
                }
            </div>
        </div>

        <app-payments-list [newPayment]="payment()" />
    `,
})
export class StudentMentorsComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly mentors = signal<MentorCard[]>([]);
    readonly bookings = signal<Booking[]>([]);
    readonly payment = signal<Payment | null>(null);
    /** The slot whose booking is in flight; its button spins and cannot be pressed again. */
    readonly booking = signal('');
    readonly commissionPct = signal(15);
    readonly graceMinutes = signal(15);
    readonly error = signal('');
    readonly message = signal('');
    // Rating a finished session: one per booking, stored against the mentor.
    readonly ratingFor = signal<Booking | null>(null);
    readonly ratingStars = signal(0);
    readonly starOptions = [1, 2, 3, 4, 5];
    ratingComment = '';

    openRating(b: Booking): void {
        this.error.set('');
        this.ratingFor.set(b);
        this.ratingStars.set(0);
        this.ratingComment = '';
        // The panel opens under the table, so bring it into view rather than leaving the
        // student to wonder whether the click did anything.
        window.setTimeout(() => document.querySelector('.rating-panel')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    }

    submitRating(b: Booking): void {
        if (!this.ratingStars()) return;
        this.error.set('');
        this.api.rateBooking(b.id, this.ratingStars(), this.ratingComment.trim()).subscribe({
            next: (res) => {
                this.ratingFor.set(null);
                this.message.set(`Thanks. You rated ${b.mentorName} ${res.booking.rating?.stars || this.ratingStars()} out of 5.`);
                this.load();
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    ngOnInit(): void { this.load(); }

    freeSlots(m: MentorCard) { return m.slots.filter((s) => !s.booked); }

    private load(): void {
        this.api.mentors().subscribe({
            next: (res) => { this.mentors.set(res.mentors); this.commissionPct.set(res.commissionPct); this.graceMinutes.set(res.graceMinutes); },
            error: (err) => this.error.set(errorText(err)),
        });
        this.api.myBookings().subscribe({ next: (res) => this.bookings.set(res.bookings), error: (err) => this.error.set(errorText(err)) });
    }

    book(m: MentorCard, slotId: string): void {
        if (this.booking()) return;
        this.booking.set(slotId);
        this.api.bookMentor({ mentorId: m.id, slotId }).subscribe({
            next: (res) => {
                this.booking.set('');
                this.payment.set(res.payment || null);
                this.message.set(`Booked with ${m.name}. The fee is held in the simulated escrow.`);
                this.load();
            },
            error: (err) => { this.booking.set(''); this.error.set(errorText(err)); },
        });
    }

    join(b: Booking): void {
        this.api.joinBooking(b.id).subscribe({
            next: (res) => { this.message.set(res.booking.status === 'RELEASED' ? 'Both joined: the session is released.' : 'Joined. Waiting for the mentor.'); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    cancel(b: Booking): void {
        this.api.cancelBooking(b.id).subscribe({
            next: (res) => { this.message.set(res.booking.status === 'CANCELLED' ? 'Cancelled in time: refunded.' : 'Cancelled late: the fee is forfeited.'); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
