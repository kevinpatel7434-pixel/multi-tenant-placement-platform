import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminMentorRow, ApiService, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';

/**
 * The platform administrator's mentor queue. A mentor signs up on the public
 * page and starts pending; nothing about them is visible to students until an
 * approval here flips the profile to active.
 */
@Component({
    selector: 'app-admin-mentors',
    imports: [FormsModule, IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Mentors</h1>
                <p class="sub">Mentors sign up on the public page and start pending. Students only ever see an approved mentor.</p>
            </div>
            <div class="page-actions">
                <span class="chip warn">Sessions are paid in simulated escrow</span>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="card" style="margin-bottom: 14px">
            <div class="card-head">
                <div>
                    <h2>Waiting for approval</h2>
                    <div class="card-title-note">{{ pending().length }} mentor {{ pending().length === 1 ? 'application' : 'applications' }} in the queue</div>
                </div>
            </div>
            <div class="card-body flush">
                @if (pending().length) {
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Mentor</th><th>Subjects</th><th class="num">Fee</th><th>Applied</th><th>Decision</th></tr></thead>
                        <tbody>
                            @for (m of pending(); track m.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ m.name }}</div>
                                        <div class="cell-sub">{{ m.email }}</div>
                                        <div class="cell-sub" style="max-width: 320px">{{ m.bio }}</div>
                                    </td>
                                    <td><div class="inline">@for (e of m.expertise; track e) { <span class="chip">{{ e }}</span> }</div></td>
                                    <td class="num">₹{{ m.ratePerSession }}</td>
                                    <td class="cell-sub" style="white-space: nowrap">{{ m.createdAt.slice(0, 10) }}</td>
                                    <td>
                                        <div class="inline" style="gap: 6px">
                                            <button type="button" class="btn sm" (click)="approve(m)"><app-icon name="check"></app-icon>Approve</button>
                                            <button type="button" class="btn sm ghost danger" (click)="startReject(m)"><app-icon name="close"></app-icon>Reject</button>
                                        </div>
                                        @if (rejecting() === m.id) {
                                            <div class="field" style="margin-top: 8px; min-width: 240px">
                                                <input class="input" [(ngModel)]="reason" [name]="'reason-' + m.id" placeholder="Reason, shown to the mentor" />
                                                <button type="button" class="btn sm danger" style="margin-top: 6px" [disabled]="busy()" (click)="reject(m)">Send rejection</button>
                                            </div>
                                        }
                                    </td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                } @else {
                    <div class="empty">Nothing waiting. New mentor signups land here.</div>
                }
            </div>
        </div>

        <div class="card" style="margin-bottom: 14px">
            <div class="card-head">
                <div>
                    <h2>Approved mentors</h2>
                    <div class="card-title-note">{{ active().length }} listed on the platform. The platform takes 15% of each session; there is no listing fee.</div>
                </div>
            </div>
            <div class="card-body flush">
                <div class="table-wrap"><table class="table">
                    <thead><tr><th>Mentor</th><th>Subjects</th><th class="num">Fee</th><th class="num">Slots</th><th>Approved</th></tr></thead>
                    <tbody>
                        @for (m of active(); track m.id) {
                            <tr>
                                <td>
                                    <div class="cell-strong">{{ m.name }}</div>
                                    <div class="cell-sub">{{ m.email }}</div>
                                </td>
                                <td><div class="inline">@for (e of m.expertise; track e) { <span class="chip ok">{{ e }}</span> }</div></td>
                                <td class="num">₹{{ m.ratePerSession }}</td>
                                <td class="num">{{ m.slots }}</td>
                                <td class="cell-sub" style="white-space: nowrap">{{ m.decidedAt ? m.decidedAt.slice(0, 10) : '—' }}</td>
                            </tr>
                        } @empty {
                            <tr><td colspan="5"><div class="empty">No approved mentors yet.</div></td></tr>
                        }
                    </tbody>
                </table></div>
            </div>
        </div>

        @if (rejected().length) {
            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>Declined</h2>
                        <div class="card-title-note">The reason is shown to the mentor when they try to sign in.</div>
                    </div>
                </div>
                <div class="card-body flush">
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Mentor</th><th class="num">Fee</th><th>Reason</th><th>Decided</th></tr></thead>
                        <tbody>
                            @for (m of rejected(); track m.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ m.name }}</div>
                                        <div class="cell-sub">{{ m.email }}</div>
                                    </td>
                                    <td class="num">₹{{ m.ratePerSession }}</td>
                                    <td class="cell-sub">{{ m.reason }}</td>
                                    <td class="cell-sub" style="white-space: nowrap">{{ m.decidedAt ? m.decidedAt.slice(0, 10) : '—' }}</td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                </div>
            </div>
        }
    `,
})
export class AdminMentorsComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly pending = signal<AdminMentorRow[]>([]);
    readonly active = signal<AdminMentorRow[]>([]);
    readonly rejected = signal<AdminMentorRow[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly busy = signal(false);
    readonly rejecting = signal<string | null>(null);
    reason = '';

    ngOnInit(): void { this.load(); }

    load(): void {
        this.api.adminMentors().subscribe({
            next: (res) => {
                this.pending.set(res.pending);
                this.active.set(res.active);
                this.rejected.set(res.rejected);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    startReject(m: AdminMentorRow): void {
        this.rejecting.set(this.rejecting() === m.id ? null : m.id);
        this.reason = '';
    }

    approve(m: AdminMentorRow): void {
        this.busy.set(true);
        this.error.set('');
        this.api.approveMentor(m.id).subscribe({
            next: () => { this.busy.set(false); this.message.set(`${m.name} is approved and now listed.`); this.load(); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }

    reject(m: AdminMentorRow): void {
        this.busy.set(true);
        this.error.set('');
        this.api.rejectMentor(m.id, this.reason).subscribe({
            next: () => { this.busy.set(false); this.rejecting.set(null); this.message.set(`${m.name} was declined.`); this.load(); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }
}
