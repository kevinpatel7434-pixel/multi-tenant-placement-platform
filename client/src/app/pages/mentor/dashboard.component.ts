import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, Booking, MentorCard, MentorStudentView, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';
import { MotivationComponent } from '../../core/motivation.component';

/**
 * Mentor home: the sessions booked with this mentor, the simulated escrow state
 * of each one, and the payout balance those sessions produced.
 */
@Component({
    selector: 'app-mentor-dashboard',
    imports: [FormsModule, IconComponent, MotivationComponent],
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

        <app-motivation />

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
                        <thead><tr><th>Student</th><th>When</th><th class="num">Fee</th><th>State</th><th>Rating</th><th>Join</th><th>Move</th></tr></thead>
                        <tbody>
                            @for (b of bookings(); track b.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ b.studentName }}</div>
                                        <button type="button" class="linkish tiny" (click)="openStudent(b)">View student</button>
                                    </td>
                                    <td class="cell-sub">{{ b.startsAt.slice(0, 16).replace('T', ' ') }}</td>
                                    <td class="num">₹{{ b.amount }}</td>
                                    <td>
                                        <span class="chip" [class.ok]="b.status === 'RELEASED'" [class.warn]="b.status === 'HELD'" [class.bad]="b.status === 'FORFEITED'">{{ b.statusLabel }}</span>
                                    </td>
                                    <td>
                                        @if (b.rating) { <span class="chip ok">★ {{ b.rating.stars }}/5</span> }
                                        @else { <span class="cell-sub">—</span> }
                                    </td>
                                    <td>
                                        @if (b.status === 'HELD') {
                                            <button type="button" class="btn sm" (click)="join(b)"><app-icon name="play"></app-icon>{{ b.mentorJoinedAt ? 'Joined' : 'Join' }}</button>
                                        } @else { <span class="cell-sub">{{ b.settledAt ? b.settledAt.slice(0, 10) : '—' }}</span> }
                                    </td>
                                    <td>
                                        @if (b.status === 'HELD') {
                                            <button type="button" class="btn ghost sm" (click)="startMove(b)">Reschedule</button>
                                        } @else { <span class="cell-sub">—</span> }
                                    </td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                } @else { <div class="empty">No sessions booked yet.</div> }
            </div>
        </div>

        @if (moving(); as mv) {
            <div class="card" style="margin-top: 14px">
                <div class="card-head">
                    <div>
                        <h2>Move {{ mv.studentName }}'s session</h2>
                        <div class="card-title-note">The student is told, and every move is counted by the platform. Three in thirty days flags the account.</div>
                    </div>
                    <button type="button" class="btn ghost sm x-close" (click)="cancelMove()" aria-label="Close" title="Close"><app-icon name="close"></app-icon></button>
                </div>
                <div class="card-body">
                    <div class="row">
                        <div class="field">
                            <label class="label">New date and time</label>
                            <input class="input" type="datetime-local" [(ngModel)]="moveAt" name="moveAt" />
                        </div>
                        <div class="field">
                            <label class="label">Reason <span class="tiny muted">(optional)</span></label>
                            <input class="input" [(ngModel)]="moveReason" name="moveReason" placeholder="Why the session has to move" />
                        </div>
                    </div>
                    <div class="inline" style="gap: 8px; justify-content: flex-end">
                        <button type="button" class="btn ghost" (click)="cancelMove()">Cancel</button>
                        <button type="button" class="btn" [disabled]="movingBusy()" (click)="confirmMove()">{{ movingBusy() ? 'Saving...' : 'Move session' }}</button>
                    </div>
                </div>
            </div>
        }

        @if (student(); as st) {
            <div class="stage-modal-backdrop" (click)="closeStudent()">
                <div class="stage-modal" role="dialog" aria-modal="true" aria-label="Student profile" (click)="$event.stopPropagation()">
                    <div class="stage-modal-head">
                        <div>
                            <h2>{{ st.name }}</h2>
                            <div class="sub">{{ st.college }} · {{ st.rollNo }} · {{ st.branch }}</div>
                        </div>
                        <button type="button" class="btn ghost sm x-close" (click)="closeStudent()"><app-icon name="close"></app-icon>Close</button>
                    </div>
                    <div class="card-body">
                        <div class="grid g4" style="margin-bottom: 14px">
                            <div class="kpi"><div class="cap">CGPA</div><div class="num">{{ st.cgpa }}</div><div class="delta"><app-icon name="checkcircle"></app-icon>{{ st.backlogs }} backlog(s)</div></div>
                            <div class="kpi"><div class="cap">Graduating</div><div class="num">{{ st.gradYear }}</div><div class="delta"><app-icon name="clock"></app-icon>{{ st.branch }}</div></div>
                            <div class="kpi"><div class="cap">Readiness</div><div class="num">{{ st.readiness.score }}</div><div class="delta"><app-icon name="skills"></app-icon>placement readiness</div></div>
                            <div class="kpi"><div class="cap">Resume</div>
                                <div class="num" style="font-size: 15px">
                                    @if (st.resume) {
                                        <a class="btn sm ghost" [href]="resumeHref(st)" target="_blank" rel="noopener"><app-icon name="view"></app-icon>Open PDF</a>
                                    } @else { <span class="tiny muted">Not uploaded</span> }
                                </div>
                                <div class="delta"><app-icon name="upload"></app-icon>{{ st.resume ? st.resume.filename : 'no file yet' }}</div>
                            </div>
                        </div>
                        <div class="tiny muted" style="margin-bottom: 6px">Verified skills</div>
                        <div class="inline chips-row" style="margin-bottom: 14px">
                            @for (sk of st.skills; track sk.name) { <span class="chip ok">{{ sk.name }}{{ sk.score ? ' ' + sk.score : '' }}</span> }
                            @empty { <span class="tiny muted">No verified badge yet.</span> }
                        </div>
                        @if (st.headline) { <p class="tiny">{{ st.headline }}</p> }
                        <p class="tiny muted">Contact: {{ st.email }}{{ st.phone ? ' · ' + st.phone : '' }}</p>
                    </div>
                </div>
            </div>
        }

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
    // The student behind a booked session, opened on demand so the table stays short.
    readonly student = signal<MentorStudentView | null>(null);
    readonly loadingStudent = signal(false);

    openStudent(b: Booking): void {
        this.error.set('');
        this.loadingStudent.set(true);
        this.api.bookingStudent(b.id).subscribe({
            next: (res) => { this.loadingStudent.set(false); this.student.set(res.student); },
            error: (err) => { this.loadingStudent.set(false); this.error.set(errorText(err)); },
        });
    }

    closeStudent(): void { this.student.set(null); }

    resumeHref(st: MentorStudentView): string { return this.api.resumeLink(st.id); }
    readonly payouts = signal({ balance: 0, released: 0, simulated: true, commissionPct: 15 });
    readonly error = signal('');
    readonly message = signal('');
    slotAt = '';
    slotMinutes = 45;

    readonly moving = signal<Booking | null>(null);
    readonly movingBusy = signal(false);
    moveAt = '';
    moveReason = '';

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

    startMove(b: Booking): void {
        this.moving.set(b);
        this.moveAt = '';
        this.moveReason = '';
        this.message.set('');
    }

    cancelMove(): void { this.moving.set(null); }

    confirmMove(): void {
        const b = this.moving();
        if (!b) return;
        if (!this.moveAt) { this.error.set('Pick the new date and time.'); return; }
        this.movingBusy.set(true);
        this.api.rescheduleBooking(b.id, new Date(this.moveAt).toISOString(), this.moveReason).subscribe({
            next: () => {
                this.movingBusy.set(false);
                this.moving.set(null);
                this.message.set('Session moved. The student has been told.');
                this.load();
            },
            error: (err) => { this.movingBusy.set(false); this.error.set(errorText(err)); },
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
