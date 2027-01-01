import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, Booking, MentorCard, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';

/**
 * Mentor home: the sessions booked with this mentor, the simulated escrow state
 * of each one, and the payout balance those sessions produced.
 */
@Component({
    selector: 'app-mentor-dashboard',
    imports: [FormsModule, IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Mentoring sessions</h1>
                <p class="sub">{{ mentor()?.expertise?.join(' · ') }} · ₹{{ mentor()?.ratePerSession }} per session</p>
            </div>
            <div class="page-actions">
                <span class="chip warn">Payments are simulated</span>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 12px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 12px">{{ message() }}</div> }

        <div class="grid g4" style="margin-bottom: 14px">
            <div class="kpi">
                <div class="cap">Payout balance</div>
                <div class="num">₹{{ payouts().balance }}</div>
                <div class="delta up"><app-icon name="checkcircle"></app-icon>released after both joined</div>
            </div>
            <div class="kpi">
                <div class="cap">Released so far</div>
                <div class="num">₹{{ payouts().released }}</div>
                <div class="delta"><app-icon name="pipeline"></app-icon>{{ payouts().commissionPct }}% platform commission</div>
            </div>
            <div class="kpi">
                <div class="cap">Upcoming sessions</div>
                <div class="num">{{ upcoming().length }}</div>
                <div class="delta"><app-icon name="clock"></app-icon>held in escrow until you join</div>
            </div>
            <div class="kpi">
                <div class="cap">Open slots</div>
                <div class="num">{{ openSlots() }}</div>
                <div class="delta"><app-icon name="add"></app-icon>students can book these</div>
            </div>
        </div>

        <div class="card" style="margin-bottom: 14px">
            <div class="card-head">
                <div>
                    <h2>Booked sessions</h2>
                    <div class="card-title-note">Join inside the grace window and the fee releases to you. If you miss it, the student is refunded automatically.</div>
                </div>
            </div>
            <div class="card-body flush">
                @if (bookings().length) {
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Student</th><th>When</th><th class="num">Fee</th><th>State</th><th>Join</th></tr></thead>
                        <tbody>
                            @for (b of bookings(); track b.id) {
                                <tr>
                                    <td class="cell-strong">{{ b.studentName }}</td>
                                    <td class="cell-sub">{{ b.startsAt.slice(0, 16).replace('T', ' ') }}</td>
                                    <td class="num">₹{{ b.amount }}</td>
                                    <td>
                                        <span class="chip" [class.ok]="b.status === 'RELEASED'" [class.warn]="b.status === 'HELD'" [class.bad]="b.status === 'FORFEITED'">{{ b.statusLabel }}</span>
                                    </td>
                                    <td>
                                        @if (b.status === 'HELD') {
                                            <button type="button" class="btn sm" (click)="join(b)"><app-icon name="play"></app-icon>{{ b.mentorJoinedAt ? 'Joined' : 'Join' }}</button>
                                        } @else { <span class="cell-sub">{{ b.settledAt ? b.settledAt.slice(0, 10) : '—' }}</span> }
                                    </td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                } @else { <div class="empty">No sessions booked yet.</div> }
            </div>
        </div>

        <div class="card">
            <div class="card-head"><h2>Add an availability slot</h2></div>
            <div class="card-body">
                <div class="row">
                    <div class="field"><label class="label">Starts at</label><input class="input" type="datetime-local" [(ngModel)]="slotAt" name="slotAt" /></div>
                    <div class="field"><label class="label">Minutes</label><input class="input" type="number" min="15" max="120" [(ngModel)]="slotMinutes" name="slotMinutes" /></div>
                </div>
                <button type="button" class="btn" (click)="addSlot()"><app-icon name="add"></app-icon>Add slot</button>
                <div class="inline" style="margin-top: 10px; gap: 6px">
                    @for (s of mentor()?.slots || []; track s.id) {
                        <span class="chip" [class.ok]="!s.booked">{{ s.startsAt.slice(0, 16).replace('T', ' ') }}{{ s.booked ? ' · booked' : '' }}</span>
                    }
                </div>
            </div>
        </div>
    `,
})
export class MentorDashboardComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly mentor = signal<MentorCard | null>(null);
    readonly bookings = signal<Booking[]>([]);
    readonly payouts = signal({ balance: 0, released: 0, simulated: true, commissionPct: 15 });
    readonly error = signal('');
    readonly message = signal('');
    slotAt = '';
    slotMinutes = 45;

    readonly upcoming = () => this.bookings().filter((b) => b.status === 'HELD');
    readonly openSlots = () => (this.mentor()?.slots || []).filter((s) => !s.booked).length;

    ngOnInit(): void { this.load(); }

    private load(): void {
        this.api.mentorMe().subscribe({
            next: (res) => { this.mentor.set(res.mentor); this.bookings.set(res.bookings); this.payouts.set(res.payouts); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    join(b: Booking): void {
        this.api.joinBooking(b.id).subscribe({
            next: (res) => { this.message.set(res.booking.status === 'RELEASED' ? 'Both joined: the fee was released to your balance.' : 'Joined. Waiting for the student.'); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    addSlot(): void {
        if (!this.slotAt) { this.error.set('Pick a date and time.'); return; }
        this.api.addSlot({ startsAt: new Date(this.slotAt).toISOString(), minutes: Number(this.slotMinutes) }).subscribe({
            next: () => { this.message.set('Slot added.'); this.slotAt = ''; this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
