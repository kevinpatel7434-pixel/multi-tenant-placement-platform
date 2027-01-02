import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, RecruiterLink, errorText } from '../../core/api.service';
import { RecruiterOverview } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { MotivationComponent } from '../../core/motivation.component';
import { BarChartComponent, BarPoint, DonutComponent } from '../../core/charts';

@Component({
    selector: 'app-recruiter-dashboard',
    imports: [RouterLink, IconComponent, BarChartComponent, DonutComponent, MotivationComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Hiring desk</h1>
                <p class="sub">Your drives across every college, and where each candidate stands.</p>
            </div>
            <div class="page-actions"><a class="btn" routerLink="/recruiter/drives"><app-icon name="add"></app-icon>Post a drive</a></div>
        </div>

        <app-motivation />

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        @if (colleges().length) {
            <div class="card" style="margin-bottom: 14px">
                <div class="card-head">
                    <div>
                        <h2>Your colleges</h2>
                        <div class="card-title-note">Each college approves you separately. You can post drives only where you are approved.</div>
                    </div>
                </div>
                <div class="card-body">
                    <div class="college-status">
                        @for (link of colleges(); track link.id) {
                            <div class="college-status-row">
                                <div>
                                    <div class="cell-strong">{{ link.college?.name }}</div>
                                    <div class="tiny muted">{{ link.college?.city }}</div>
                                </div>
                                <span class="chip" [class.ok]="link.status === 'approved'" [class.warn]="link.status === 'pending'" [class.bad]="link.status === 'rejected'">{{ link.status }}</span>
                                <div class="tiny muted">{{ link.status === 'pending' ? 'Waiting for the placement officer' : link.status === 'approved' ? 'Approved by ' + (link.decidedBy || 'the cell') : (link.reason || 'Declined') }}</div>
                            </div>
                        }
                    </div>
                    @if (pendingColleges().length) {
                        <div class="notice accent" style="margin-top: 10px">
                            {{ pendingColleges().length }} college(s) still to approve you. You can look around, but drives can only go to approved colleges.
                        </div>
                    }
                </div>
            </div>
        }

        @if (d(); as data) {
            <div class="grid g4" style="margin-bottom: 14px">
                <div class="kpi">
                    <div class="cap">Drives posted</div>
                    <div class="num">{{ data.totals.drives }}</div>
                    <div class="delta"><app-icon name="drives"></app-icon>across {{ data.totals.colleges }} colleges</div>
                </div>
                <div class="kpi">
                    <div class="cap">Applicants</div>
                    <div class="num">{{ data.totals.applicants }}</div>
                    <div class="delta"><app-icon name="applicants"></app-icon>{{ data.totals.inPipeline }} still in the pipeline</div>
                </div>
                <div class="kpi">
                    <div class="cap">Offers extended</div>
                    <div class="num">{{ data.totals.offers }}</div>
                    <div class="delta up"><app-icon name="checkcircle"></app-icon>{{ data.totals.accepted }} accepted</div>
                </div>
                <div class="kpi">
                    <div class="cap">Verified profiles</div>
                    <div class="num">{{ verifiedCount() }}</div>
                    <div class="delta"><app-icon name="verification"></app-icon>with a verified skill badge</div>
                </div>
            </div>

            <div class="split wide" style="margin-bottom: 14px">
                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>Candidates by stage</h2>
                            <div class="card-title-note">Every applicant across your open drives</div>
                        </div>
                    </div>
                    <div class="card-body"><app-bar-chart [data]="stageBars(data.byStage)" unit=" candidates"></app-bar-chart></div>
                </div>
                <div class="card flush">
                    <div class="card-head"><h2>Offer conversion</h2></div>
                    <div class="card-body" style="padding-bottom: 4px">
                        <app-donut [value]="acceptRate(data.totals)" label="Offer accepted" caption="Accepted"></app-donut>
                        <div class="inline" style="justify-content: center; gap: 14px; margin-top: 4px">
                            <span class="tiny muted">{{ data.totals.offers }} offers</span>
                            <span class="tiny muted">{{ data.totals.accepted }} accepted</span>
                        </div>
                    </div>
                    <div class="report-cta">
                        <div class="side-title"><app-icon name="pipeline"></app-icon>Pipeline board</div>
                        <p class="side-sub" style="margin-bottom: 8px">Move candidates stage by stage and book rounds.</p>
                        <a class="btn block" routerLink="/recruiter/pipeline">Open pipeline</a>
                    </div>
                </div>
            </div>

            <div class="split">
                <div class="card">
                    <div class="card-head"><h2>My drives</h2></div>
                    <div class="card-body flush">
                        <div class="table-wrap"><table class="table">
                            <thead><tr><th>Role</th><th>College</th><th class="num">CTC</th><th class="num">Applicants</th><th>Status</th></tr></thead>
                            <tbody>
                                @for (drive of data.drives; track drive.id) {
                                    <tr>
                                        <td>
                                            <div class="cell-strong">{{ drive.roleTitle }}</div>
                                            <div class="cell-sub">{{ drive.company }}</div>
                                        </td>
                                        <td class="cell-sub">{{ drive.college }}</td>
                                        <td class="num">{{ drive.ctc }} LPA</td>
                                        <td class="num">{{ drive.applicants }}</td>
                                        <td><span class="chip" [class.ok]="drive.status === 'open'" [class.warn]="drive.status !== 'open'">{{ drive.status }}</span></td>
                                    </tr>
                                } @empty { <tr><td colspan="5"><div class="empty">No drives yet.</div></td></tr> }
                            </tbody>
                        </table></div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-head"><h2>Pipeline across colleges</h2></div>
                    <div class="card-body stack">
                        @for (row of data.byStage; track row.stage) {
                            <div class="inline" style="justify-content: space-between">
                                <span class="tiny">{{ row.label }}</span>
                                <span class="chip">{{ row.count }}</span>
                            </div>
                        }
                    </div>
                </div>
            </div>
        } @else if (!error()) {
            <div class="empty">Loading your drives...</div>
        }
    `,
})
export class RecruiterDashboardComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly d = signal<RecruiterOverview | null>(null);
    readonly error = signal('');
    readonly colleges = signal<RecruiterLink[]>([]);
    pendingColleges(): RecruiterLink[] { return this.colleges().filter((c) => c.status === 'pending'); }
    readonly verifiedCount = signal(0);

    stageBars(rows: { stage: string; label: string; count: number }[]): BarPoint[] {
        const short: Record<string, string> = {
            applied: 'Applied', shortlisted: 'Shortlist', aptitude: 'Aptitude', technical: 'Technical',
            hr: 'HR round', offer_extended: 'Offer', offer_accepted: 'Accepted', rejected: 'Rejected',
        };
        return rows.map((r) => ({ label: short[r.stage] || r.label, value: r.count }));
    }
    acceptRate(t: { offers: number; accepted: number }): number {
        return t.offers > 0 ? Math.round((t.accepted / t.offers) * 100) : 0;
    }

    ngOnInit(): void {
        this.api.recruiterOverview().subscribe({ next: (res) => this.d.set(res), error: (err) => this.error.set(errorText(err)) });
        this.api.applications().subscribe({ next: (res) => this.verifiedCount.set(res.applications.filter((a) => a.verifiedSkills.length > 0).length) });
        this.api.myColleges().subscribe({ next: (res) => this.colleges.set(res.colleges), error: () => this.colleges.set([]) });
    }
}
