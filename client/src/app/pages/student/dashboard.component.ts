import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { Application, Drive, Student } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { MotivationComponent } from '../../core/motivation.component';
import { DonutComponent } from '../../core/charts';
import { SkeletonComponent } from '../../core/skeleton.component';

@Component({
    selector: 'app-student-dashboard',
    imports: [RouterLink, IconComponent, DonutComponent, MotivationComponent, SkeletonComponent],
    template: `
        <div class="page-head dashboard-hero">
            <div>
                <h1>Hi {{ student()?.name?.split(' ')?.[0] || 'there' }}</h1>
                <p class="sub">{{ student()?.branch }} · {{ student()?.rollNo }} · graduating {{ student()?.gradYear }}</p>
            </div>
            <div class="page-actions">
                <a class="btn ghost" routerLink="/student/profile"><app-icon name="edit"></app-icon>Edit profile</a>
                <a class="btn" routerLink="/student/drives"><app-icon name="jobboard"></app-icon>Browse drives</a>
            </div>
        </div>

        <app-motivation />

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        @if (student(); as s) {
            <div class="card" style="margin-bottom: 14px">
                <div class="card-head">
                    <div>
                        <h2>Drives you can act on</h2>
                        <div class="card-title-note">The five closest to you right now, with the reason when one is out of reach.</div>
                    </div>
                    <span class="right inline" style="gap: 8px">
                        <span class="chip ok">{{ eligibleCount() }} eligible</span>
                        <a class="btn ghost sm" routerLink="/student/drives">Job board</a>
                    </span>
                </div>
                <div class="card-body flush">
                    <div class="stage-rows">
                        @for (drive of feed(); track drive.id) {
                            <div class="stage-row">
                                <div class="stage-row-main">
                                    <strong>{{ drive.company?.name }} · {{ drive.roleTitle }}</strong>
                                    <div class="tiny muted">{{ drive.ctc }} LPA · closes {{ drive.deadline.slice(0, 10) }}</div>
                                    @if (drive.applied) {
                                        <div class="tiny muted">You applied · {{ drive.applicationStage }}</div>
                                    } @else if (!drive.eligibility?.eligible) {
                                        <div class="tiny" style="color: var(--cpp-bad)">{{ reasonFor(drive) }}</div>
                                    }
                                </div>
                                <div class="stage-row-acts">
                                    @if (drive.applied) {
                                        <span class="chip accent">Applied</span>
                                    } @else if (drive.eligibility?.eligible) {
                                        <span class="chip ok">Eligible</span>
                                        <a class="btn sm ok" [routerLink]="['/student/drives']" [queryParams]="{ drive: drive.id }"><app-icon name="view"></app-icon>View</a>
                                    } @else {
                                        <span class="chip bad">Not eligible</span>
                                    }
                                </div>
                            </div>
                        } @empty {
                            <div class="empty">No drives open right now.</div>
                        }
                    </div>
                </div>
            </div>

            <div class="grid g4" style="margin-bottom: 14px">
                <div class="kpi">
                    <div class="cap">Applications sent</div>
                    <div class="num">{{ s.applications }}</div>
                    <div class="delta"><app-icon name="applications"></app-icon>{{ s.offers }} offer{{ s.offers === 1 ? '' : 's' }} in hand</div>
                </div>
                <div class="kpi">
                    <div class="cap">Verified skill badges</div>
                    <div class="num">{{ s.readiness.verifiedSkills }}</div>
                    <div class="delta up"><app-icon name="verification"></app-icon>of 5 counted for readiness</div>
                </div>
                <div class="kpi">
                    <div class="cap">CGPA</div>
                    <div class="num">{{ s.cgpa }}</div>
                    <div class="delta"><app-icon name="profile"></app-icon>{{ s.backlogs }} active backlog{{ s.backlogs === 1 ? '' : 's' }}</div>
                </div>
                <div class="kpi">
                    <div class="cap">Assessment average</div>
                    <div class="num">{{ s.readiness.avgAssessment }}%</div>
                    <div class="delta"><app-icon name="skills"></app-icon>across scored skills</div>
                </div>
            </div>

            <div class="split" style="margin-bottom: 14px">
                <div class="card">
                    <div class="card-head"><h2>Readiness score</h2><span class="right chip accent">{{ s.readiness.band }}</span></div>
                    <div class="card-body">
                        <div class="inline" style="gap: 20px; align-items: center; flex-wrap: wrap">
                            <app-donut [value]="s.readiness.score" label="Readiness" caption="Ready"></app-donut>
                            <div class="stack" style="flex: 1; min-width: 180px">
                                <div class="inline" style="justify-content: space-between"><span class="tiny muted">Verified skill coverage</span><span class="tiny mono">{{ s.readiness.verifiedSkills }} of 5</span></div>
                                <div class="inline" style="justify-content: space-between"><span class="tiny muted">Average assessment score</span><span class="tiny mono">{{ s.readiness.avgAssessment }}%</span></div>
                                <div class="inline" style="justify-content: space-between"><span class="tiny muted">Profile completeness</span><span class="tiny mono">{{ s.readiness.profileCompleteness }}%</span></div>
                                <div class="meter" [class.ok]="s.readiness.score >= 70"><span [style.width.%]="s.readiness.score"></span></div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-head"><h2>Next step</h2></div>
                    <div class="card-body stack">
                        <p class="tiny muted">A verified badge and a complete profile are what recruiters filter on first.</p>
                        <a class="btn" routerLink="/student/skills"><app-icon name="skills"></app-icon>Skill badges</a>
                        <a class="btn ghost" routerLink="/student/profile"><app-icon name="profile"></app-icon>Finish profile</a>
                    </div>
                </div>
            </div>

            <div class="split">
                <div class="card">
                    <div class="card-head"><h2>My applications</h2></div>
                    <div class="card-body stack">
                        @for (app of applications().slice(0, 5); track app.id) {
                            <div>
                                <div class="inline" style="justify-content: space-between">
                                    <span class="cell-strong">{{ app.company?.name }}</span>
                                    <span class="chip" [class.ok]="app.currentStage === 'offer_accepted'" [class.accent]="app.currentStage === 'offer_extended'" [class.bad]="app.currentStage === 'rejected'">{{ app.stageLabel }}</span>
                                </div>
                                <div class="tiny muted">{{ app.drive?.roleTitle }}</div>
                            </div>
                        } @empty { <div class="empty">No applications yet. Start with the job board.</div> }
                    </div>
                </div>
            </div>
        } @else if (!error()) {
            <app-skeleton kind="dashboard" />
        }
    `,
})
export class StudentDashboardComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly student = signal<Student | null>(null);
    readonly drives = signal<Drive[]>([]);
    readonly applications = signal<Application[]>([]);
    readonly error = signal('');

    ngOnInit(): void {
        this.api.myProfile().subscribe({ next: (res) => this.student.set(res.student), error: (err) => this.error.set(errorText(err)) });
        this.api.drives().subscribe({ next: (res) => this.drives.set(res.drives.filter((d) => d.status === 'open')) });
        this.api.myApplications().subscribe({ next: (res) => this.applications.set(res.applications) });
    }

    eligibleCount(): number { return this.drives().filter((d) => d.eligibility?.eligible).length; }

    /** The five most relevant drives: what they can act on first, then what is out of reach, applied last. */
    readonly feed = computed(() => {
        const rank = (d: Drive) => (d.applied ? 2 : d.eligibility?.eligible ? 0 : 1);
        return [...this.drives()].sort((a, b) => rank(a) - rank(b)).slice(0, 5);
    });

    /**
     * The first failing eligibility check, said the way a student would say it.
     * The values come from the checks the server already sends; nothing is recalculated here.
     */
    reasonFor(drive: Drive): string {
        const s = this.student();
        const failed = (drive.eligibility?.checks ?? []).filter((c) => !c.pass);
        if (!failed.length) return '';
        const check = failed[0];
        const label = check.label;
        if (label === 'Minimum CGPA') return `Needs ${drive.minCgpa} CGPA, you have ${s?.cgpa}`;
        if (label === 'Backlog limit') return `${drive.maxBacklogs} backlog${drive.maxBacklogs === 1 ? '' : 's'} allowed, you have ${s?.backlogs}`;
        if (label === 'Allowed branch') return `Open to ${drive.allowedBranches.join(', ')} only`;
        if (label === 'Graduation year') return `For the ${drive.gradYear} batch`;
        if (label === 'General aptitude') return drive.minAptitude
            ? `Needs ${drive.minAptitude}% on the general aptitude test, you have ${s?.generalAptitude?.score ?? 'no score yet'}`
            : check.detail;
        if (label === 'Not already applied') return 'You already applied to this drive';
        if (label.endsWith(' verified')) return `Needs the ${label.replace(' verified', '')} badge`;
        return check.detail;
    }
}
