import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ActivityResponse, ActivityRow, AdminUserRow, ApiService, errorText } from '../../core/api.service';
import { AttentionComponent } from '../../core/attention.component';
import { IconComponent } from '../../core/icon.component';

/** Recruiter and mentor activity, counted from the records those roles already leave. */
@Component({
    selector: 'app-admin-activity',
    imports: [FormsModule, RouterLink, IconComponent, AttentionComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Activity</h1>
                <p class="sub">What recruiters and mentors are doing, and every report a student raised about them.</p>
            </div>
            <a class="btn ghost" routerLink="/admin"><app-icon name="arrowright"></app-icon>Platform home</a>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="card" style="margin-bottom: 14px">
            <div class="card-head">
                <div>
                    <h2>Who hears about an action</h2>
                    <div class="card-title-note">
                        When a recruiter or mentor is suspended or blocked, one private notice goes out. By default it reaches the student who reported the account. Name a person here and every action notice goes to that person only.
                    </div>
                </div>
                <span class="chip" [class.accent]="notifyPersonName()">{{ notifyPersonName() || 'Reporter gets it' }}</span>
            </div>
            <div class="card-body">
                <div class="inline" style="gap: 8px; flex-wrap: wrap; align-items: flex-end">
                    <div class="field" style="margin: 0; min-width: 300px">
                        <label class="label" for="notify-person">Notify person</label>
                        <select id="notify-person" class="select" [(ngModel)]="notifyPick" name="notifyPick">
                            <option value="">The student who reported it (default)</option>
                            @for (u of notifyOptions(); track u.id) { <option [value]="u.id">{{ u.name }} · {{ roleLabel(u.role) }}{{ u.college ? ' · ' + u.college : '' }}</option> }
                        </select>
                    </div>
                    <button type="button" class="btn" [disabled]="notifyBusy()" (click)="saveNotifyPerson()">{{ notifyBusy() ? 'Saving...' : 'Save' }}</button>
                </div>
                <p class="tiny muted" style="margin-top: 8px">Only that person sees the notice: it is stored against their account and returned to nobody else.</p>
            </div>
        </div>

        <app-attention />

        <div class="card" style="margin-bottom: 14px">
            <div class="card-head">
                <div>
                    <h2>Recruiters</h2>
                    <div class="card-title-note">Offers sent to students, and the reports against each recruiter. One "asked for money" report flags the account.</div>
                </div>
                <span class="chip">{{ recruiters().length }}</span>
            </div>
            <div class="card-body flush">
                <div class="table-wrap">
                    <table class="table table--activity">
                        <thead><tr><th>Recruiter</th><th class="num">Offers sent</th><th class="num">Accepted</th><th class="num">Reports</th><th class="num">Money complaints</th><th>Status</th><th>Reports raised</th></tr></thead>
                        <tbody>
                            @for (r of recruiters(); track r.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ r.name }}</div>
                                        <div class="cell-sub">{{ r.company || 'No company' }}</div>
                                    </td>
                                    <td class="num">{{ r.offersSent }}</td>
                                    <td class="num">{{ r.offersAccepted }}</td>
                                    <td class="num">{{ r.complaints }}</td>
                                    <td class="num">@if (r.moneyComplaints) { <span class="chip bad">{{ r.moneyComplaints }}</span> } @else { <span class="cell-sub">0</span> }</td>
                                    <td><span class="chip" [class.ok]="r.status === 'active'" [class.warn]="r.status === 'suspended'" [class.bad]="r.status === 'blocked'">{{ statusLabel(r.status) }}</span></td>
                                    <td>
                                        @if (r.reports.length) {
                                            <div class="report-cell">
                                                <span class="chip warn">{{ r.reports.length }}</span>
                                                <span class="cell-sub report-sub" [title]="r.reports[0].subject">{{ r.reports[0].subject }}</span>
                                            </div>
                                        } @else { <span class="cell-sub">None</span> }
                                    </td>
                                </tr>
                            } @empty { <tr><td colspan="7"><div class="empty">No recruiters yet.</div></td></tr> }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-head">
                <div>
                    <h2>Mentors</h2>
                    <div class="card-title-note">Sessions completed, sessions moved or cancelled, and reports. Three moves in thirty days flags the account.</div>
                </div>
                <span class="chip">{{ mentors().length }}</span>
            </div>
            <div class="card-body flush">
                <div class="table-wrap">
                    <table class="table table--activity">
                        <thead><tr><th>Mentor</th><th class="num">Sessions</th><th class="num">Completed</th><th class="num">Moved (30d)</th><th class="num">Cancelled</th><th>Status</th><th>Reports raised</th></tr></thead>
                        <tbody>
                            @for (m of mentors(); track m.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ m.name }}</div>
                                        <div class="cell-sub">₹{{ m.rate }} per session</div>
                                    </td>
                                    <td class="num">{{ m.sessions }}</td>
                                    <td class="num">{{ m.completed }}</td>
                                    <td class="num">{{ m.reschedules30 }}</td>
                                    <td class="num">{{ m.cancellations }}</td>
                                    <td><span class="chip" [class.ok]="m.status === 'active'" [class.warn]="m.status === 'suspended'" [class.bad]="m.status === 'blocked'">{{ statusLabel(m.status) }}</span></td>
                                    <td>
                                        @if (m.reports.length) {
                                            <ul class="flag-list">@for (t of m.reports; track t.id) { <li>{{ t.subject }} <span class="tiny muted">· {{ t.raisedByName }}</span></li> }</ul>
                                        } @else { <span class="cell-sub">None</span> }
                                    </td>
                                </tr>
                            } @empty { <tr><td colspan="7"><div class="empty">No mentors yet.</div></td></tr> }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `,
})
export class AdminActivityComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly recruiters = signal<ActivityRow[]>([]);
    readonly mentors = signal<ActivityRow[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly notifyPersonName = signal('');
    readonly notifyOptions = signal<AdminUserRow[]>([]);
    readonly notifyBusy = signal(false);
    notifyPick = '';

    ngOnInit(): void {
        this.api.adminActivity().subscribe({
            next: (res: ActivityResponse) => { this.recruiters.set(res.recruiters); this.mentors.set(res.mentors); },
            error: (err) => this.error.set(errorText(err)),
        });
        this.loadNotifyPerson();
        this.api.adminUsers().subscribe({
            next: (res) => this.notifyOptions.set(res.users.filter((u) => u.role !== 'recruiter' && u.role !== 'mentor')),
            error: () => undefined,
        });
    }

    private loadNotifyPerson(): void {
        this.api.notifyPerson().subscribe({
            next: (res) => { this.notifyPersonName.set(res.name || ''); this.notifyPick = res.userId || ''; },
            error: () => undefined,
        });
    }

    saveNotifyPerson(): void {
        this.notifyBusy.set(true);
        this.api.setNotifyPerson(this.notifyPick || null).subscribe({
            next: (res) => {
                this.notifyBusy.set(false);
                this.message.set(res.message);
                this.loadNotifyPerson();
                setTimeout(() => this.message.set(''), 5000);
            },
            error: (err) => { this.notifyBusy.set(false); this.error.set(errorText(err)); },
        });
    }

    roleLabel(role: string): string {
        return role === 'super_admin' ? 'Platform admin' : role === 'tpo' ? 'Placement cell' : role === 'student' ? 'Student' : role;
    }

    statusLabel(status: string): string {
        return status === 'suspended' ? 'Suspended' : status === 'blocked' ? 'Blocked' : 'Active';
    }
}
