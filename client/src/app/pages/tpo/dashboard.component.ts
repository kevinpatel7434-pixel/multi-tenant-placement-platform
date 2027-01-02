import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, CollegeAnnouncement, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Analytics, Application, AuditLog, Tenant } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { MotivationComponent } from '../../core/motivation.component';
import { AvatarComponent } from '../../core/avatar.component';
import { BarChartComponent, BarPoint, DonutComponent } from '../../core/charts';
import { morphAction } from '../../core/micro';

@Component({
    selector: 'app-tpo-dashboard',
    imports: [FormsModule, IconComponent, BarChartComponent, DonutComponent, RouterLink, AvatarComponent, MotivationComponent],
    template: `
        <div class="dept-band">
            <div class="dept-main">
                @if (auth.logoUrl(); as logo) {
                    <img class="dept-logo-img" [src]="logo" [alt]="auth.tenantName() + ' logo'" />
                } @else {
                    <div class="dept-logo">{{ auth.tenant()?.settings?.branding?.logoText || auth.tenant()?.branding?.logoText || 'CPP' }}</div>
                }
                <div>
                    <h1>{{ auth.tenantName() }}</h1>
                    <p class="sub">Department Placement Dashboard</p>
                    <div class="dept-meta">
                        <span>Cycle 2025-26</span>
                        <span>{{ d()?.totals?.students ?? 0 }} candidates opted in</span>
                        <span>{{ d()?.totals?.openDrives ?? 0 }} drives open</span>
                    </div>
                </div>
            </div>
            <div class="dept-rail">
                <div class="rail-block">
                    <div class="rail-title">Placement cell</div>
                    <div class="rail-person">
                        <app-avatar [name]="auth.user()?.name || ''" [photo]="auth.user()?.photoUrl" [size]="34" radius="11px" />
                        <div>
                            <div class="who">{{ auth.user()?.name }}</div>
                            <div class="role">TPO / College Admin</div>
                        </div>
                    </div>
                </div>
                <div class="rail-block">
                    <div class="rail-title">This cycle</div>
                    <div class="tiny muted">{{ d()?.totals?.students ?? 0 }} candidates · {{ d()?.totals?.openDrives ?? 0 }} open drives</div>
                    <div class="tiny muted" style="margin-top: 3px">{{ data_offers() }} offers · {{ d()?.totals?.verifiedBadges ?? 0 }} verified badges</div>
                </div>
            </div>
        </div>

        <app-motivation />

        @if (error()) { <div class="notice bad" style="margin-bottom: 12px">{{ error() }}</div> }
        @if (exported()) { <div class="notice ok" style="margin-bottom: 12px">{{ exported() }}</div> }

        @if (d(); as data) {
            @if (!insights()) {
            <div class="section-head">
                <div>
                    <h2>Placement overview</h2>
                    <div class="sub">Every figure is for this college only</div>
                </div>
                <div class="filter">
                    <select class="select" [(ngModel)]="branchFilter" name="branchFilter" aria-label="Filter departments">
                        <option value="">All departments</option>
                        @for (b of branchOptions(); track b) { <option [value]="b">{{ b }}</option> }
                    </select>
                </div>
                <button type="button" class="btn ghost sm" (click)="exportCsv($event)"><app-icon name="export"></app-icon>Get report</button>
                <button type="button" class="btn ghost sm" (click)="exportNaac($event)"><app-icon name="download"></app-icon>NAAC report</button>
            </div>

            <div class="grid g3" style="margin-bottom: 12px">
                <div class="stat-lg">
                    <div class="cap">Candidates opted for placement</div>
                    <div class="num">{{ data.totals.students }}</div>
                    <div class="row-line">
                        <span class="delta-chip"><app-icon name="students"></app-icon>{{ data.totals.drives }} drives this cycle</span>
                        <span class="sub-line">across {{ data.departments.length }} departments</span>
                    </div>
                </div>
                <div class="stat-lg">
                    <div class="cap">Placement rate</div>
                    <div class="num">{{ data.totals.placementRate }}%</div>
                    <div class="row-line">
                        <span class="delta-chip"><app-icon name="checkcircle"></app-icon>{{ data.totals.placed }} placed</span>
                        <span class="sub-line">of {{ data.totals.students }} candidates</span>
                    </div>
                </div>
                <div class="stat-lg">
                    <div class="cap">Applications received</div>
                    <div class="num">{{ data.totals.applications }}</div>
                    <div class="row-line">
                        <span class="delta-chip" [class.flat]="recentOffers() === 0">
                            <app-icon name="applications"></app-icon>{{ recentOffers() > 0 ? '+' + recentOffers() + ' offers in 30 days' : 'no new offers in 30 days' }}
                        </span>
                        <span class="sub-line">this cycle</span>
                    </div>
                </div>
                <div class="stat-lg">
                    <div class="cap">Offers extended</div>
                    <div class="num">{{ data.totals.offers }}</div>
                    <div class="row-line">
                        <span class="delta-chip"><app-icon name="star"></app-icon>{{ acceptedCount() }} accepted</span>
                        <span class="sub-line">{{ data.offersByCompany.length }} recruiters</span>
                    </div>
                </div>
                <div class="stat-lg">
                    <div class="cap">Verified skill badges</div>
                    <div class="num">{{ data.totals.verifiedBadges }}</div>
                    <div class="row-line">
                        <span class="delta-chip"><app-icon name="verification"></app-icon>checked by the cell</span>
                        <span class="sub-line">{{ data.skillGap.length }} skills tracked</span>
                    </div>
                </div>
                <div class="stat-lg">
                    <div class="cap">Open drives</div>
                    <div class="num">{{ data.totals.openDrives }}</div>
                    <div class="row-line">
                        <span class="delta-chip flat"><app-icon name="drives"></app-icon>{{ data.totals.drives }} posted</span>
                        <span class="sub-line">accepting applications</span>
                    </div>
                </div>
            </div>

            <div class="grid g4" style="margin-bottom: 14px">
                <div class="money">
                    <div class="iconbox"><app-icon name="star"></app-icon></div>
                    <div><div class="cap">Highest package</div><div class="num">{{ data.ctc.highest }} LPA</div><div class="hint">best offer this cycle</div></div>
                </div>
                <div class="money">
                    <div class="iconbox"><app-icon name="pipeline"></app-icon></div>
                    <div><div class="cap">Average package</div><div class="num">{{ data.ctc.average }} LPA</div><div class="hint">across {{ offerCount() }} offer{{ offerCount() === 1 ? '' : 's' }}</div></div>
                </div>
                <div class="money">
                    <div class="iconbox"><app-icon name="applications"></app-icon></div>
                    <div><div class="cap">Median package</div><div class="num">{{ data.ctc.median }} LPA</div><div class="hint">middle of the range</div></div>
                </div>
                <div class="money">
                    <div class="iconbox"><app-icon name="checkcircle"></app-icon></div>
                    <div><div class="cap">Top 25% average</div><div class="num">{{ top25() }} LPA</div><div class="hint">upper quartile of offers</div></div>
                </div>
            </div>

            <div class="card" style="margin-bottom: 14px">
                <div class="card-head"><h2>Pipeline right now</h2><span class="right tiny muted">every stage, one line</span></div>
                <div class="card-body inline" style="gap: 8px; flex-wrap: wrap">
                    @for (row of data.funnel; track row.stage) {
                        <span class="chip">{{ row.label }} <b style="margin-left: 4px">{{ row.count }}</b></span>
                    }
                    <a class="chip accent" routerLink="/tpo/pipeline">Open pipeline board</a>
                </div>
            </div>

            }

            <div class="card" style="margin-bottom: 14px">
                <div class="card-head">
                    <div>
                        <h2>Announce to your students</h2>
                        <div class="card-title-note">A message from this placement cell lands in every student's bell at this college. The platform administrator's announcements reach every college.</div>
                    </div>
                    <span class="right chip">{{ announcements().length }} sent</span>
                </div>
                <div class="card-body">
                    <div class="row">
                        <div class="field"><label class="label">Title</label><input class="input" [(ngModel)]="announcement.title" name="tpoAnnTitle" placeholder="Aptitude test on Monday" /></div>
                    </div>
                    <div class="field"><label class="label">Message</label><textarea class="textarea" [(ngModel)]="announcement.message" name="tpoAnnMessage" placeholder="The general aptitude test opens at 10 AM on Monday in Lab 3. Carry your ID card."></textarea></div>
                    <button type="button" class="btn" [disabled]="publishing()" (click)="publishAnnouncement()">
                        <app-icon name="add"></app-icon>{{ publishing() ? 'Sending...' : 'Send to my students' }}
                    </button>
                    @if (announceMessage()) { <span class="chip ok" style="margin-left: 8px">{{ announceMessage() }}</span> }
                    <div class="stack" style="margin-top: 12px">
                        @for (a of announcements().slice(0, 4); track a.id) {
                            <div>
                                <div class="tiny cell-strong">{{ a.title }}</div>
                                <div class="tiny muted">{{ a.message }}</div>
                                <div class="tiny muted">{{ a.authorName }} · {{ a.createdAt.slice(0, 16).replace('T', ' ') }}</div>
                            </div>
                        } @empty { <div class="tiny muted">Nothing sent to your students yet.</div> }
                    </div>
                </div>
            </div>

            @if (insights()) {
            <div class="split wide" style="margin-bottom: 14px">
                <div class="col">
                    <div class="card">
                        <div class="card-head">
                            <div>
                                <h2>Placement package distribution</h2>
                                <div class="card-title-note">Offers extended, grouped by CTC in LPA</div>
                            </div>
                        </div>
                        <div class="card-body">
                            <app-bar-chart [data]="distribution()" unit=" offers"></app-bar-chart>
                        </div>
                    </div>
                    <div class="card">
                        <div class="card-head"><h2>Skill gap: employer demand vs verified students</h2></div>
                        <div class="card-body flush">
                            <div class="table-wrap"><table class="table">
                                <thead><tr><th>Skill</th><th>Category</th><th class="num">Open drives</th><th class="num">Verified</th><th class="num">Gap</th></tr></thead>
                                <tbody>
                                    @for (row of data.skillGap; track row.skill) {
                                        <tr>
                                            <td class="cell-strong">{{ row.skill }}</td>
                                            <td class="cell-sub">{{ row.category }}</td>
                                            <td class="num">{{ row.demand }}</td>
                                            <td class="num">{{ row.supply }}</td>
                                            <td class="num"><span class="chip" [class.bad]="row.gap > 0" [class.ok]="row.gap <= 0">{{ row.gap > 0 ? '+' + row.gap : row.gap }}</span></td>
                                        </tr>
                                    }
                                </tbody>
                            </table></div>
                        </div>
                    </div>
                    <div class="card">
                        <div class="card-head"><h2>Audit log</h2><span class="right chip">{{ logs().length }}</span></div>
                        <div class="card-body stack">
                            @for (log of logs().slice(0, 8); track log.id) {
                                <div>
                                    <div class="tiny cell-strong">{{ log.action.replace('.', ' · ') }}</div>
                                    <div class="tiny muted">{{ log.actorName }} · {{ log.createdAt.slice(0, 16).replace('T', ' ') }}</div>
                                </div>
                            } @empty { <div class="empty">No entries yet.</div> }
                        </div>
                    </div>
                </div>
                <div class="col">
                    <div class="card flush">
                        <div class="card-head"><h2>Placement status overview</h2></div>
                        <div class="card-body" style="padding-bottom: 6px">
                            <app-donut [value]="data.totals.placementRate" label="Placed" caption="Placed"></app-donut>
                            <div class="inline" style="justify-content: center; gap: 14px; margin-top: 4px">
                                <span class="tiny muted">{{ data.totals.placed }} placed</span>
                                <span class="tiny muted">{{ data.totals.students - data.totals.placed }} in progress</span>
                            </div>
                        </div>
                        <div class="side-block">
                            <div class="side-title">Department breakdown</div>
                            @for (row of data.departments; track row.branch) {
                                <div class="side-row">
                                    <span class="avatar">{{ row.branch.slice(0, 2) }}</span>
                                    <div style="flex: 1; min-width: 0">
                                        <div class="tiny cell-strong">{{ row.branch }}</div>
                                        <div class="meter" style="margin-top: 4px"><span [style.width.%]="row.rate"></span></div>
                                    </div>
                                    <span class="tiny mono">{{ row.rate }}%</span>
                                </div>
                            } @empty { <div class="empty">No departments yet.</div> }
                        </div>
                        <div class="side-block">
                            <div class="side-title">Top recruiters</div>
                            @for (row of data.offersByCompany.slice(0, 3); track row.company) {
                                <div class="side-row">
                                    <span class="avatar">{{ row.company.slice(0, 1) }}</span>
                                    <span class="tiny cell-strong" style="flex: 1">{{ row.company }}</span>
                                    <span class="chip accent">{{ row.count }} offer{{ row.count > 1 ? 's' : '' }}</span>
                                </div>
                            } @empty { <div class="empty">No offers extended yet.</div> }
                        </div>
                        <div class="report-cta">
                            <div class="side-title"><app-icon name="export"></app-icon>Placement report</div>
                            <p class="side-sub" style="margin-bottom: 8px">Every placement row for this college, ready to share with the principal.</p>
                            <button type="button" class="btn block" (click)="exportCsv($event)">Get report</button>
                        </div>
                    </div>
                    <div class="card">
                        <div class="card-head"><h2>Pipeline funnel</h2></div>
                        <div class="card-body stack">
                            @for (row of data.funnel; track row.stage) {
                                <div class="inline" style="justify-content: space-between">
                                    <span class="tiny">{{ row.label }}</span>
                                    <span class="chip">{{ row.count }}</span>
                                </div>
                            }
                        </div>
                    </div>
                </div>
            </div>

                <div class="card">
                    <div class="card-head"><h2>Placement policy</h2><span class="right chip accent">settings_json</span></div>
                    <div class="card-body">
                        <div class="row">
                            <div class="field"><label class="label">Max offers per student</label><input class="input" type="number" min="1" [(ngModel)]="settings.maxOffersPerStudent" name="maxOffers" /></div>
                            <div class="field"><label class="label">Default min CGPA</label><input class="input" type="number" step="0.1" [(ngModel)]="settings.defaultMinCgpa" name="minCgpa" /></div>
                            <div class="field"><label class="label">Max active backlogs</label><input class="input" type="number" [(ngModel)]="settings.maxActiveBacklogs" name="backlogs" /></div>
                            <div class="field">
                                <label class="label">Offer CTC floor (LPA)</label>
                                <input class="input" type="number" min="0" step="0.5" [(ngModel)]="settings.offerCtcFloor" name="offerFloor" />
                                <div class="tiny muted" style="margin-top: 4px">A student who has accepted an offer cannot apply below this CTC.</div>
                            </div>
                        </div>
                        <div class="checkline switchline">
                            <label class="hit"><input type="checkbox" [(ngModel)]="settings.allowDreamOfferUpgrade" name="dream" /></label>
                            Allow a dream-offer upgrade at 1.5x the accepted CTC
                        </div>
                        <div class="row">
                            <div class="field"><label class="label">Brand colour</label><input class="input" [(ngModel)]="settings.branding.accent" name="accent" /></div>
                            <div class="field"><label class="label">Logo text</label><input class="input" [(ngModel)]="settings.branding.logoText" name="logoText" maxlength="4" /></div>
                        </div>
                        <button type="button" class="btn" (click)="saveSettings()"><app-icon name="save"></app-icon>Save policy</button>
                        @if (saved()) { <span class="chip ok" style="margin-left: 8px">Saved</span> }

                        <div class="logo-row">
                            @if (auth.logoUrl(); as logo) {
                                <img class="college-mark lg" [src]="logo" [alt]="auth.tenantName() + ' logo'" />
                            } @else {
                                <span class="college-mark lg fallback">{{ settings.branding.logoText || 'CPP' }}</span>
                            }
                            <div>
                                <div class="cell-strong">College logo</div>
                                <div class="tiny muted">PNG, JPEG or WebP, up to 1 MB. It replaces the short code wherever the college mark is drawn: this header, the college list and the public page. With no logo the short code stays.</div>
                                <div class="inline" style="margin-top: 8px">
                                    <button type="button" class="btn sm" (click)="logoInput.click()" [disabled]="logoBusy()">
                                        <app-icon name="upload"></app-icon>{{ logoBusy() ? 'Uploading...' : (auth.logoUrl() ? 'Replace logo' : 'Upload logo') }}
                                    </button>
                                    @if (auth.logoUrl()) {
                                        <button type="button" class="btn ghost sm" (click)="removeLogo()" [disabled]="logoBusy()"><app-icon name="delete"></app-icon>Remove</button>
                                    }
                                </div>
                                <input #logoInput type="file" accept="image/png,image/jpeg,image/webp" hidden (change)="pickLogo($event)" />
                                @if (logoMessage()) { <div class="tiny" style="margin-top: 6px">{{ logoMessage() }}</div> }
                            </div>
                        </div>
                    </div>
                </div>

            }
        } @else if (!error()) {
            <div class="empty">Loading placement data...</div>
        }
    `,
})
export class TpoDashboardComponent implements OnInit {
    private readonly api = inject(ApiService);
    private readonly router = inject(Router);
    readonly insights = () => this.router.url.includes('/insights');
    readonly auth = inject(AuthService);
    readonly d = signal<Analytics | null>(null);
    readonly logs = signal<AuditLog[]>([]);
    // The placement cell writing to its own students: same bell the platform uses.
    readonly announcements = signal<CollegeAnnouncement[]>([]);
    readonly publishing = signal(false);
    readonly announceMessage = signal('');
    announcement = { title: '', message: '' };

    publishAnnouncement(): void {
        this.error.set('');
        this.announceMessage.set('');
        this.publishing.set(true);
        this.api.publishCollegeAnnouncement(this.announcement).subscribe({
            next: (res) => {
                this.publishing.set(false);
                this.announcements.set([res.announcement, ...this.announcements()]);
                this.announcement = { title: '', message: '' };
                this.announceMessage.set(`Sent to ${res.reached} student${res.reached === 1 ? '' : 's'} at ${res.college || 'your college'}.`);
                setTimeout(() => this.announceMessage.set(''), 5000);
            },
            error: (err) => { this.publishing.set(false); this.error.set(errorText(err)); },
        });
    }
    readonly apps = signal<Application[]>([]);
    readonly error = signal('');
    readonly saved = signal(false);
    readonly exported = signal('');
    branchFilter = '';

    branchOptions(): string[] { return (this.d()?.departments || []).map((r) => r.branch); }
    visibleDepartments() {
        const rows = this.d()?.departments || [];
        return this.branchFilter ? rows.filter((r) => r.branch === this.branchFilter) : rows;
    }
    acceptedCount(): number { return this.apps().filter((a) => a.currentStage === 'offer_accepted').length; }
    data_offers(): number { return this.d()?.totals.offers ?? 0; }

    settings = {
        maxOffersPerStudent: 1, defaultMinCgpa: 6, maxActiveBacklogs: 2, allowDreamOfferUpgrade: true,
        offerCtcFloor: 6,
        branding: { accent: '#10306b', logoText: 'TIT' },
    };

    /** Every CTC attached to an offer, used for the distribution and quartile. */
    private readonly offers = computed(() =>
        this.apps()
            .filter((a) => ['offer_extended', 'offer_accepted'].includes(a.currentStage))
            .map((a) => Number(a.drive?.ctc || 0))
            .filter((v) => v > 0)
            .sort((a, b) => b - a),
    );
    readonly offerCount = computed(() => this.offers().length);
    readonly top25 = computed(() => {
        const rows = this.offers();
        if (!rows.length) return 0;
        const take = Math.max(1, Math.ceil(rows.length / 4));
        const sum = rows.slice(0, take).reduce((a, b) => a + b, 0);
        return Math.round((sum / take) * 10) / 10;
    });
    readonly recentOffers = computed(() => {
        const cut = Date.now() - 30 * 86400000;
        return this.apps().filter((a) => a.offer?.extendedAt && new Date(a.offer.extendedAt).getTime() >= cut).length;
    });
    readonly distribution = computed<BarPoint[]>(() => {
        const buckets: { label: string; min: number; max: number }[] = [
            { label: '0-3', min: 0, max: 3 }, { label: '3-6', min: 3, max: 6 },
            { label: '6-8', min: 6, max: 8 }, { label: '8-10', min: 8, max: 10 },
            { label: '10-15', min: 10, max: 15 }, { label: '15-20', min: 15, max: 20 },
            { label: '20-25', min: 20, max: 25 }, { label: '25-30', min: 25, max: 30 },
            { label: '30+', min: 30, max: Infinity },
        ];
        const rows = this.offers();
        return buckets.map((b) => ({
            label: b.label,
            value: rows.filter((v) => v >= b.min && v < b.max).length,
        }));
    });

    ngOnInit(): void {
        this.api.analytics().subscribe({ next: (data) => this.d.set(data), error: (err) => this.error.set(errorText(err)) });
        this.api.auditLogs().subscribe({ next: (res) => this.logs.set(res.logs) });
        this.api.applications().subscribe({ next: (res) => this.apps.set(res.applications) });
        this.api.tenant().subscribe({ next: (res) => this.fillSettings(res.tenant) });
        this.api.tpoAnnouncements().subscribe({ next: (res) => this.announcements.set(res.announcements), error: () => undefined });
    }

    private fillSettings(tenant: Tenant): void {
        const s = tenant.settings;
        if (!s) return;
        this.settings = {
            maxOffersPerStudent: s.maxOffersPerStudent, defaultMinCgpa: s.defaultMinCgpa,
            maxActiveBacklogs: s.maxActiveBacklogs, allowDreamOfferUpgrade: s.allowDreamOfferUpgrade,
            offerCtcFloor: s.offerCtcFloor ?? 6,
            branding: { accent: s.branding.accent, logoText: s.branding.logoText },
        };
    }

    readonly logoBusy = signal(false);
    readonly logoMessage = signal('');

    pickLogo(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        this.logoBusy.set(true);
        this.logoMessage.set('');
        this.api.uploadCollegeLogo(file).subscribe({
            next: () => {
                this.logoBusy.set(false);
                this.logoMessage.set('Logo saved.');
                this.auth.refresh();
                input.value = '';
            },
            error: (err) => { this.logoBusy.set(false); this.logoMessage.set(errorText(err)); input.value = ''; },
        });
    }

    removeLogo(): void {
        this.logoBusy.set(true);
        this.logoMessage.set('');
        this.api.deleteCollegeLogo().subscribe({
            next: () => { this.logoBusy.set(false); this.logoMessage.set('Logo removed. The short code is back as the mark.'); this.auth.refresh(); },
            error: (err) => { this.logoBusy.set(false); this.logoMessage.set(errorText(err)); },
        });
    }

    saveSettings(): void {
        this.api.saveSettings(this.settings).subscribe({
            next: () => { this.saved.set(true); this.auth.refresh(); setTimeout(() => this.saved.set(false), 2500); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    /** The accreditation report: a CSV with sections, named with the academic year. */
    exportNaac(event?: Event): void {
        const btn = (event?.currentTarget as HTMLElement | null) || null;
        this.api.naacReport().subscribe({
            next: (res) => {
                const blob = res.body;
                if (!blob) { this.error.set('The server returned an empty report.'); return; }
                const disposition = res.headers.get('Content-Disposition') || '';
                const match = /filename="([^"]+)"/.exec(disposition);
                const filename = match ? match[1] : 'naac-placement-report.csv';
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
                this.exported.set('NAAC report downloaded: branch placement, CTC bands, CTC by branch, drives by category and verification counts, from this college\'s own records.');
                morphAction(btn, 'Downloaded');
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    exportCsv(event?: Event): void {
        const btn = (event?.currentTarget as HTMLElement | null) || null;
        this.api.exportCsv().subscribe({
            next: (blob) => {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'placement-report.csv';
                a.click();
                URL.revokeObjectURL(url);
                this.exported.set('CSV exported for this college only, and the export was written to the audit log.');
                morphAction(btn, 'Downloaded');
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
