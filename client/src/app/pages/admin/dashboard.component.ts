import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { AdminCompanyRow, AdminDriveRow, AdminUserRow, Announcement, ApiService, AssessmentSettings, errorText } from '../../core/api.service';
import { AdminOverview } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { MotivationComponent } from '../../core/motivation.component';
import { AttentionComponent } from '../../core/attention.component';
import { BarChartComponent, BarPoint, DonutComponent } from '../../core/charts';

@Component({
    selector: 'app-admin-dashboard',
    imports: [FormsModule, RouterLink, IconComponent, BarChartComponent, DonutComponent, MotivationComponent, AttentionComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>{{ platform() ? 'Users & announcements' : 'Platform' }}</h1>
                <p class="sub">{{ platform()
                    ? 'Every account across every role, the company decisions waiting on you, and the announcement each college sees.'
                    : 'Every college, plan and placement on one screen.' }}</p>
            </div>
            <div class="page-actions">
                <button type="button" class="btn ghost" (click)="reset()"><app-icon name="refresh"></app-icon>Reset demo data</button>
                <a class="btn" routerLink="/admin/tenants"><app-icon name="colleges"></app-icon>Manage colleges</a>
            </div>
        </div>

        @if (!platform()) {
            <app-attention />
            <app-motivation />
        }

        @if (error()) { <div class="notice bad">{{ error() }}</div> }
        @if (message()) { <div class="notice ok">{{ message() }}</div> }

        @if (data(); as d) {
            @if (!platform()) {
            <div class="grid g4" style="margin-bottom: 12px">
                <div class="kpi">
                    <div class="cap">Colleges on the platform</div>
                    <div class="num">{{ d.totals.tenants }}</div>
                    <div class="delta up"><app-icon name="checkcircle"></app-icon>{{ d.totals.activeTenants }} active, {{ d.totals.suspended }} suspended</div>
                </div>
                <div class="kpi">
                    <div class="cap">Students enrolled</div>
                    <div class="num">{{ d.totals.students }}</div>
                    <div class="delta"><app-icon name="students"></app-icon>across every college</div>
                </div>
                <div class="kpi">
                    <div class="cap">Drives posted</div>
                    <div class="num">{{ d.totals.drives }}</div>
                    <div class="delta"><app-icon name="drives"></app-icon>{{ d.totals.applications }} applications</div>
                </div>
                <div class="kpi">
                    <div class="cap">Applications received</div>
                    <div class="num">{{ d.totals.applications }}</div>
                    <div class="delta"><app-icon name="applications"></app-icon>every college together</div>
                </div>
            </div>

            <div class="grid g4" style="margin-bottom: 14px">
                <div class="money">
                    <div class="iconbox"><app-icon name="star"></app-icon></div>
                    <div><div class="cap">Annual run rate</div><div class="num">₹{{ d.totals.mrrYearly.toLocaleString('en-IN') }}</div><div class="hint">from active subscriptions</div></div>
                </div>
                <div class="money">
                    <div class="iconbox"><app-icon name="plans"></app-icon></div>
                    <div><div class="cap">Average per college</div><div class="num">₹{{ perCollege(d.totals.mrrYearly, d.totals.activeTenants).toLocaleString('en-IN') }}</div><div class="hint">yearly, active colleges</div></div>
                </div>
                <div class="money">
                    <div class="iconbox"><app-icon name="colleges"></app-icon></div>
                    <div><div class="cap">Students per college</div><div class="num">{{ perCollege(d.totals.students, d.totals.tenants) }}</div><div class="hint">average across the platform</div></div>
                </div>
                <div class="money">
                    <div class="iconbox"><app-icon name="pipeline"></app-icon></div>
                    <div><div class="cap">Applications per drive</div><div class="num">{{ perCollege(d.totals.applications, d.totals.drives) }}</div><div class="hint">demand per posting</div></div>
                </div>
            </div>
            }

            @if (!platform()) {
            <div class="card" style="margin-bottom: 14px">
                <div class="card-head"><h2>Platform right now</h2><span class="right tiny muted">one line, every college</span></div>
                <div class="card-body inline" style="gap: 8px; flex-wrap: wrap">
                    @for (t of d.tenants; track t.id) {
                        <span class="chip">{{ t.name }} <b style="margin-left: 4px">{{ t.students }}</b></span>
                    }
                    <a class="chip accent" routerLink="/admin/tenants">Open colleges &amp; plans</a>
                </div>
            </div>
            }

            @if (platform()) {
                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>User management</h2>
                            <div class="card-title-note">{{ users().length }} accounts across every role</div>
                        </div>
                    </div>
                    <div class="card-body flush">
                        <div class="table-wrap"><table class="table">
                            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
                            <tbody>
                                @for (u of users(); track u.id) {
                                    <tr>
                                        <td>
                                            <div class="cell-strong">{{ u.name }}</div>
                                            <div class="cell-sub">{{ u.college || 'Platform' }}</div>
                                        </td>
                                        <td class="cell-sub">{{ u.email }}</td>
                                        <td><span class="chip">{{ roleName(u.role) }}</span></td>
                                        <td><span class="chip" [class.ok]="u.status === 'active'" [class.bad]="u.status !== 'active'">{{ u.status }}</span></td>
                                        <td>
                                            <button type="button" class="btn sm ghost" [disabled]="u.role === 'super_admin'" (click)="toggleUser(u)">
                                                {{ u.status === 'active' ? 'Disable' : 'Enable' }}
                                            </button>
                                        </td>
                                    </tr>
                                }
                            </tbody>
                        </table></div>
                    </div>
                </div>

            <div class="split wide" style="margin-bottom: 14px">
                <div class="col">
                    <div class="card">
                        <div class="card-head"><h2>Announcement</h2></div>
                        <div class="card-body">
                            <div class="field"><label class="label">Title</label><input class="input" [(ngModel)]="announcement.title" name="annTitle" placeholder="Placement drive next week" /></div>
                            <div class="field"><label class="label">Message</label><textarea class="textarea" [(ngModel)]="announcement.message" name="annMessage" placeholder="What every college should know"></textarea></div>
                            <button type="button" class="btn" (click)="publish()"><app-icon name="add"></app-icon>Publish</button>
                            @if (published()) { <span class="chip ok" style="margin-left: 8px">Published</span> }
                            <div class="stack" style="margin-top: 12px">
                                @for (a of announcements().slice(0, 3); track a.id) {
                                    <div>
                                        <div class="tiny cell-strong">{{ a.title }}</div>
                                        <div class="tiny muted">{{ a.message }}</div>
                                        <div class="tiny muted">{{ a.authorName }} · {{ a.createdAt.slice(0, 16).replace('T', ' ') }}</div>
                                    </div>
                                } @empty { <div class="tiny muted">Nothing published yet.</div> }
                            </div>
                        </div>
                    </div>
                </div>
                <div class="col">
                    <div class="card">
                        <div class="card-head"><h2>Plan mix</h2></div>
                        <div class="card-body" style="padding-bottom: 4px">
                            <app-donut [value]="activeShare()" label="Active plans" caption="Active"></app-donut>
                            <div class="inline" style="justify-content: center; gap: 14px; margin-top: 4px">
                                <span class="tiny muted">{{ d.totals.activeTenants }} active</span>
                                <span class="tiny muted">{{ d.totals.suspended }} suspended</span>
                            </div>
                        </div>
                        <div class="report-cta">
                            <div class="side-title"><app-icon name="colleges"></app-icon>College register</div>
                            <p class="side-sub" style="margin-bottom: 8px">Status, plan and renewal date for every campus.</p>
                            <a class="btn block" routerLink="/admin/tenants">Open colleges</a>
                        </div>
                    </div>
                </div>
            </div>

            <div class="card" style="margin-bottom: 14px">
                <div class="card-head"><h2>Job management</h2><span class="right chip">{{ drives().length }} drives</span></div>
                <div class="card-body flush">
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Role</th><th>Company</th><th>College</th><th>Status</th><th class="num">Applicants</th><th>Actions</th></tr></thead>
                        <tbody>
                            @for (d of drives(); track d.id) {
                                <tr>
                                    <td class="cell-strong">{{ d.roleTitle }}</td>
                                    <td class="cell-sub">{{ d.company }}</td>
                                    <td class="cell-sub">{{ d.college }}</td>
                                    <td><span class="chip" [class.ok]="d.status === 'open'" [class.warn]="d.status !== 'open'">{{ d.status }}</span></td>
                                    <td class="num">{{ d.applicants }}</td>
                                    <td>
                                        <button type="button" class="btn sm ghost" (click)="toggleDrive(d)">{{ d.status === 'open' ? 'Close' : 'Open' }}</button>
                                    </td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                </div>
            </div>

            <div class="card" style="margin-bottom: 14px">
                <div class="card-head">
                    <div>
                        <h2>Company verification</h2>
                        <div class="card-title-note">A company record starts as pending and nothing else on the platform could change it. This is where the decision is made, and the recruiter is told.</div>
                    </div>
                    <span class="right chip" [class.warn]="companiesPending() > 0">{{ companiesPending() }} pending</span>
                </div>
                <div class="card-body flush">
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Company</th><th>Industry</th><th class="num">Drives</th><th>Recruiter</th><th>Status</th><th>Decision</th></tr></thead>
                        <tbody>
                            @for (c of companies(); track c.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ c.name }}</div>
                                        <div class="cell-sub">{{ c.website || 'no website' }}</div>
                                    </td>
                                    <td class="cell-sub">{{ c.industry }}</td>
                                    <td class="num">{{ c.drives }}</td>
                                    <td class="cell-sub">{{ c.recruiters.length ? c.recruiters[0].name : 'None yet' }}</td>
                                    <td><span class="chip" [class.ok]="c.verifiedStatus === 'verified'" [class.warn]="c.verifiedStatus === 'pending'" [class.bad]="c.verifiedStatus === 'rejected'">{{ c.verifiedStatus }}</span></td>
                                    <td>
                                        <div class="inline">
                                            <button type="button" class="btn sm" [disabled]="c.verifiedStatus === 'verified'" (click)="decideCompany(c, 'verified')"><app-icon name="check"></app-icon>Verify</button>
                                            <button type="button" class="btn sm ghost" [disabled]="c.verifiedStatus === 'rejected'" (click)="decideCompany(c, 'rejected')"><app-icon name="ban"></app-icon>Reject</button>
                                        </div>
                                    </td>
                                </tr>
                            } @empty {
                                <tr><td colspan="6"><div class="empty">No companies yet.</div></td></tr>
                            }
                        </tbody>
                    </table></div>
                </div>
            </div>

            <div class="card" style="margin-bottom: 14px">
                <div class="card-head">
                    <div>
                        <h2>Assessment settings</h2>
                        <div class="card-title-note">Applies to every college: how many questions an attempt draws, the pass mark, the time limit and the wait after a fail</div>
                    </div>
                    <span class="right chip accent">{{ settings.bankSize }} of the bank</span>
                </div>
                <div class="card-body">
                    <div class="row">
                        <div class="field"><label class="label">Questions per attempt</label><input class="input" type="number" min="1" max="20" [(ngModel)]="settings.bankSize" name="bankSize" /></div>
                        <div class="field"><label class="label">Pass mark (%)</label><input class="input" type="number" min="1" max="100" [(ngModel)]="settings.passThreshold" name="passThreshold" /></div>
                        <div class="field"><label class="label">Time limit (minutes)</label><input class="input" type="number" min="1" max="120" [(ngModel)]="settings.timeLimitMinutes" name="timeLimitMinutes" /></div>
                        <div class="field"><label class="label">Cooldown after a fail (minutes)</label><input class="input" type="number" min="0" max="1440" [(ngModel)]="settings.cooldownMinutes" name="cooldownMinutes" /></div>
                    </div>
                    <button type="button" class="btn" (click)="saveAssessment()"><app-icon name="save"></app-icon>Save assessment settings</button>
                    @if (settingsSaved()) { <span class="chip ok" style="margin-left: 8px">Saved</span> }
                </div>
            </div>

                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>Students by college</h2>
                            <div class="card-title-note">Enrolled candidates on each campus</div>
                        </div>
                    </div>
                    <div class="card-body"><app-bar-chart [data]="studentsByCollege()" unit=" students"></app-bar-chart></div>
                </div>

            <div class="card">
                <div class="card-head"><h2>Colleges</h2><span class="right chip">{{ d.tenants.length }}</span></div>
                <div class="card-body flush">
                    <div class="table-wrap">
                        <table class="table table--colleges">
                            <thead><tr><th>College</th><th>Status</th><th class="num">Students</th><th class="num">Drives</th><th>Plan</th><th>Renews</th></tr></thead>
                            <tbody>
                                @for (t of d.tenants; track t.id) {
                                    <tr>
                                        <td><span class="cell-strong">{{ t.name }}</span></td>
                                        <td><span class="chip" [class.ok]="t.status === 'active'" [class.bad]="t.status !== 'active'">{{ t.status }}</span></td>
                                        <td class="num">{{ t.students }}</td>
                                        <td class="num">{{ t.drives }}</td>
                                        <td>
                                            <span class="chip" [class.warn]="t.subscription?.status !== 'active'" [class.accent]="t.subscription?.status === 'active'">
                                                {{ t.subscription?.plan?.name || 'No plan' }}
                                            </span>
                                        </td>
                                        <td class="cell-sub">{{ (t.subscription?.endDate || '').slice(0, 10) }}</td>
                                    </tr>
                                }
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-head"><h2>Recent activity</h2></div>
                <div class="card-body stack activity-list">
                    @for (log of d.recentAudit; track log.id) {
                        <div>
                            <div class="tiny cell-strong">{{ label(log.action) }}</div>
                            <div class="tiny muted">{{ log.actorName }} · {{ log.createdAt.slice(0, 16).replace('T', ' ') }}</div>
                        </div>
                    } @empty {
                        <div class="empty">No activity yet.</div>
                    }
                </div>
            </div>

            }
        } @else if (!error()) {
            <div class="empty">Loading platform data...</div>
        }
    `,
})
export class AdminDashboardComponent implements OnInit {
    private readonly router = inject(Router);
    /**
     * The dashboard and the platform page share this component, so which page is on
     * screen decides what it draws: the eight platform-wide figures belong to the
     * dashboard, the management tables belong to the platform page.
     */
    readonly platform = signal(this.router.url.includes('/platform'));
    private readonly api = inject(ApiService);
    readonly data = signal<AdminOverview | null>(null);
    readonly error = signal('');
    readonly settingsSaved = signal(false);
    readonly users = signal<AdminUserRow[]>([]);
    readonly announcements = signal<Announcement[]>([]);
    readonly drives = signal<AdminDriveRow[]>([]);
    readonly companies = signal<AdminCompanyRow[]>([]);
    readonly companiesPending = computed(() => this.companies().filter((c) => c.verifiedStatus === 'pending').length);
    readonly published = signal(false);
    announcement = { title: '', message: '' };

    roleName(role: string): string {
        const map: Record<string, string> = { super_admin: 'Admin', tpo: 'TPO', student: 'Student', recruiter: 'Recruiter', mentor: 'Mentor' };
        return map[role] || role;
    }

    toggleUser(u: AdminUserRow): void {
        const next = u.status === 'active' ? 'disabled' : 'active';
        this.api.setUserStatus(u.id, next).subscribe({
            next: () => this.users.set(this.users().map((row) => (row.id === u.id ? { ...row, status: next } : row))),
            error: (err) => this.error.set(errorText(err)),
        });
    }

    toggleDrive(d: AdminDriveRow): void {
        const next = d.status === 'open' ? 'closed' : 'open';
        this.api.setAdminDriveStatus(d.id, next).subscribe({
            next: () => this.drives.set(this.drives().map((row) => (row.id === d.id ? { ...row, status: next } : row))),
            error: (err) => this.error.set(errorText(err)),
        });
    }

    publish(): void {
        this.api.publishAnnouncement(this.announcement).subscribe({
            next: (res) => {
                this.announcements.set([res.announcement, ...this.announcements()]);
                this.announcement = { title: '', message: '' };
                this.published.set(true);
                // The same text lands in every signed-in user's bell, not just this list.
                this.message.set(`Announcement published. ${res.reached} account${res.reached === 1 ? '' : 's'} got it in the bell.`);
                setTimeout(() => { this.published.set(false); this.message.set(''); }, 4000);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    decideCompany(c: AdminCompanyRow, status: 'verified' | 'rejected'): void {
        this.error.set('');
        this.api.verifyCompany(c.id, status).subscribe({
            next: (res) => {
                this.companies.set(this.companies().map((row) => (row.id === c.id ? { ...row, verifiedStatus: res.company.verifiedStatus } : row)));
                this.message.set(`${c.name} is ${res.company.verifiedStatus}.`);
                setTimeout(() => this.message.set(''), 3500);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }
    settings: AssessmentSettings = { bankSize: 5, passThreshold: 67, timeLimitMinutes: 10, cooldownMinutes: 60 };
    readonly message = signal('');

    perCollege(total: number, parts: number): number {
        return parts > 0 ? Math.round(total / parts) : 0;
    }
    studentsByCollege(): BarPoint[] {
        return (this.data()?.tenants || []).map((t) => ({ label: t.name.split(' ')[0].slice(0, 8), value: t.students }));
    }
    activeShare(): number {
        const d = this.data();
        if (!d || !d.totals.tenants) return 0;
        return Math.round((d.totals.activeTenants / d.totals.tenants) * 100);
    }

    saveAssessment(): void {
        this.api.saveAssessmentSettings(this.settings).subscribe({
            next: (res) => { this.settings = res.settings; this.settingsSaved.set(true); setTimeout(() => this.settingsSaved.set(false), 2500); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    constructor() {
        this.router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => {
            this.platform.set(this.router.url.includes('/platform'));
        });
    }

    ngOnInit(): void {
        this.api.adminUsers().subscribe({ next: (res) => this.users.set(res.users), error: (err) => this.error.set(errorText(err)) });
        this.api.announcements().subscribe({ next: (res) => this.announcements.set(res.announcements), error: () => undefined });
        this.api.adminDrives().subscribe({ next: (res) => this.drives.set(res.drives), error: () => undefined });
        this.api.adminCompanies().subscribe({ next: (res) => this.companies.set(res.companies), error: () => undefined });
        this.api.assessmentSettings().subscribe({ next: (res) => { this.settings = res.settings; } });
        this.api.adminOverview().subscribe({
            next: (d) => this.data.set(d),
            error: (err) => this.error.set(errorText(err)),
        });
    }

    reset(): void {
        this.error.set('');
        this.message.set('');
        this.api.resetDemoData().subscribe({
            next: (res) => {
                this.message.set(`Demo data restored in the database: ${res.counts['tenants']} colleges, ${res.counts['students']} students, ${res.counts['drives']} drives.`);
                this.api.adminOverview().subscribe({ next: (d) => this.data.set(d) });
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    label(action: string): string {
        return action.replace('.', ' · ').replace(/_/g, ' ');
    }
}
