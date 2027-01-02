import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService, errorText } from '../../core/api.service';
import { Application } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { CandidateRecordComponent } from '../../core/candidate-record.component';
import { SkeletonComponent } from '../../core/skeleton.component';
import { MORPH_MS, morphAction } from '../../core/micro';

const COLUMNS = [
    { stage: 'applied', label: 'Applied' },
    { stage: 'shortlisted', label: 'Shortlisted' },
    { stage: 'aptitude', label: 'Aptitude / Test' },
    { stage: 'technical', label: 'Technical' },
    { stage: 'hr', label: 'HR' },
    { stage: 'offer_extended', label: 'Offer extended' },
    { stage: 'offer_accepted', label: 'Offer accepted' },
    { stage: 'rejected', label: 'Rejected' },
];

@Component({
    selector: 'app-recruiter-pipeline',
    imports: [FormsModule, IconComponent, CandidateRecordComponent, SkeletonComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Pipeline & offers</h1>
                <p class="sub">Schedule rounds, record scorecards and extend offers. Students answer the offer themselves.</p>
            </div>
            <div class="page-actions">
                <span class="chip">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ filtered().length }} } candidates</span>
                <button type="button" class="btn ghost sm" [class.active]="viewMode() === 'kanban'" (click)="viewMode.set('kanban')">Board View</button>
                <button type="button" class="btn ghost sm" [class.active]="viewMode() === 'table'" (click)="viewMode.set('table')">Table</button>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="card pipeline-filters">
            <div class="card-body pipeline-filter-grid">
                <label>College
                    <select class="input" [ngModel]="collegeFilter()" (ngModelChange)="collegeFilter.set($event)">
                        <option value="">All colleges</option>
                        @for (college of collegeOptions(); track college) { <option [value]="college">{{ college }}</option> }
                    </select>
                </label>
                <label>Branch
                    <select class="input" [ngModel]="branchFilter()" (ngModelChange)="branchFilter.set($event)">
                        <option value="">All branches</option>
                        @for (branch of branchOptions(); track branch) { <option [value]="branch">{{ branch }}</option> }
                    </select>
                </label>
                <label>Minimum CGPA
                    <input class="input" type="number" min="0" max="10" step="0.1" [ngModel]="minCgpa()" (ngModelChange)="setMinCgpa($event)" placeholder="Any" />
                </label>
                <label>Minimum test score
                    <input class="input" type="number" min="0" max="100" [ngModel]="minTestScore()" (ngModelChange)="setMinTestScore($event)" placeholder="Any" />
                </label>
                <button type="button" class="btn ghost" (click)="clearFilters()">Clear filters</button>
            </div>
        </div>

        <div class="card pipeline-bulk">
            <div class="card-body pipeline-bulk-actions">
                <label class="pipeline-select-all">
                    <input type="checkbox" [checked]="allVisibleSelected()" [indeterminate]="partiallySelected()" (change)="toggleAllVisible()" />
                    Select all filtered @if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { ({{ filtered().length }}) }
                </label>
                <span class="chip">{{ selectedIds().length }} selected</span>
                <button type="button" class="btn sm" [disabled]="!selectedIds().length" (click)="bulkShortlist()">Shortlist selected</button>
                <button type="button" class="btn sm ghost" [disabled]="!selectedIds().length || downloading()" (click)="downloadResumes($event)">
                    <app-icon name="download"></app-icon>{{ downloading() ? 'Creating ZIP...' : 'Download resumes ZIP' }}
                </button>
            </div>
        </div>

        @if (viewMode() === 'table') {
            <div class="card pipeline-table-card">
                <div class="card-body flush table-scroll">
                    <table class="data-table pipeline-table">
                        <thead>
                            <tr>
                                <th><input type="checkbox" [checked]="allVisibleSelected()" [indeterminate]="partiallySelected()" (change)="toggleAllVisible()" /></th>
                                <th>Candidate</th>
                                <th>College</th>
                                <th>Branch</th>
                                <th>CGPA</th>
                                <th>Test score</th>
                                <th>Stage</th>
                                <th>Drive</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            @for (app of filtered(); track app.id) {
                                <tr>
                                    <td><input type="checkbox" [checked]="selectedIds().includes(app.id)" (change)="toggleSelected(app.id)" /></td>
                                    <td><strong>{{ app.student?.name }}</strong><div class="tiny muted">{{ app.student?.rollNo }}</div></td>
                                    <td>{{ app.drive?.college || '-' }}</td>
                                    <td>{{ app.student?.branch }}</td>
                                    <td>{{ app.student?.cgpa }}</td>
                                    <td>{{ testScore(app) ?? '-' }}</td>
                                    <td><span class="chip">{{ app.stageLabel }}</span></td>
                                    <td>{{ app.drive?.roleTitle }}</td>
                                    <td><button type="button" class="btn sm subtle" (click)="record.set(app)">View</button></td>
                                </tr>
                            } @empty {
                                <tr><td colspan="9">
                                    @if (loading()) {
                                        <app-skeleton kind="lines" [rows]="6" />
                                    } @else {
                                        <div class="empty">No candidates match these filters.</div>
                                    }
                                </td></tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        } @else {
            <div class="pipeline-sections">
                @for (col of columns; track col.stage) {
                    <section class="card pipeline-section" [id]="'stage-' + col.stage" [class.is-focus]="stageFilter() === col.stage">
                        <div class="card-head">
                            <h2>{{ col.label }}</h2>
                            <span class="right chip">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ byStage(col.stage).length }} {{ byStage(col.stage).length === 1 ? 'candidate' : 'candidates' }} }</span>
                        </div>
                        <div class="card-body flush">
                            @if (loading()) {
                                <div class="stage-wait"><app-skeleton kind="lines" [count]="3" /></div>
                            } @else if (byStage(col.stage).length) {
                                <div class="stage-rows">
                                    @for (app of byStage(col.stage); track app.id) {
                                        <div class="stage-row">
                                            <input type="checkbox" [checked]="selectedIds().includes(app.id)" (change)="toggleSelected(app.id)" aria-label="Select candidate" />
                                            <div class="stage-row-main">
                                                <strong>{{ app.student?.name }}</strong>
                                                <div class="tiny muted">{{ app.student?.rollNo }} · {{ app.student?.branch }} · CGPA {{ app.student?.cgpa }} · Test {{ testScore(app) ?? '-' }}</div>
                                                <div class="tiny muted">{{ app.drive?.college }} · {{ app.company?.name }} · {{ app.drive?.roleTitle }} · {{ app.drive?.ctc }} LPA</div>
                                            </div>
                                            <div class="stage-row-acts">
                                                @for (next of app.nextStages; track next.stage) {
                                                    <button type="button" class="btn sm" [class.danger]="next.stage === 'rejected'" [class.ghost]="next.stage !== 'rejected'"
                                                        [disabled]="blockedByAptitude(app, next.stage)"
                                                        [title]="blockedByAptitude(app, next.stage) ? aptitudeReason(app) : ''"
                                                        (click)="move(app, next.stage, $event)"><app-icon [name]="next.stage === 'rejected' ? 'close' : 'arrowright'"></app-icon>{{ next.label }}</button>
                                                }
                                                <button type="button" class="btn sm subtle" (click)="record.set(app)">
                                                    <app-icon name="view"></app-icon>View
                                                </button>
                                            </div>
                                        </div>
                                    }
                                </div>
                            } @else {
                                <div class="empty">No candidates in this stage.</div>
                            }
                        </div>
                    </section>
                }
            </div>
        }

        @if (record(); as row) {
            <div class="stage-modal-backdrop" (click)="record.set(null)">
                <div class="stage-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
                    <div class="stage-modal-head">
                        <div>
                            <h2>{{ row.student?.name }}</h2>
                            <div class="sub">{{ row.drive?.roleTitle }} · {{ row.drive?.ctc }} LPA · {{ row.stageLabel }}</div>
                        </div>
                        <button type="button" class="btn ghost sm x-close" (click)="record.set(null)"><app-icon name="close"></app-icon>Close</button>
                    </div>
                    <div class="stage-detail" style="border-top: 1px solid var(--cpp-line)">
                        <app-candidate-record [app]="row" />
                        <div class="stage-detail-block">
                            <div class="rail-title">Schedule a round</div>
                            <div class="inline">
                                <input class="input" type="datetime-local" [(ngModel)]="slot" [name]="'dlg-slot'" style="font-size: clamp(13.2px, calc(12px + 0.18vw), 15px); padding: 5px 8px" />
                                <button type="button" class="btn sm" (click)="schedule(row)"><app-icon name="clock"></app-icon>Save round</button>
                            </div>
                            @if (clashFor() === row.id && clashes().length) {
                                <div class="notice" style="margin-top: 8px">
                                    <div class="cell-strong" style="margin-bottom: 4px">That slot clashes</div>
                                    @for (c of clashes(); track c.scheduledAt + c.role) {
                                        <div class="tiny">{{ c.kind === 'student' ? 'This candidate' : 'You' }} already have an interview at {{ c.scheduledAt.slice(0, 16).replace('T', ' ') }} for {{ c.role }} at {{ c.company }}.</div>
                                    }
                                    <div class="inline" style="margin-top: 8px">
                                        <button type="button" class="btn sm danger" (click)="scheduleAnyway(row)">Schedule anyway</button>
                                        <button type="button" class="btn sm ghost" (click)="clashes.set([]); clashFor.set(null)">Pick another time</button>
                                    </div>
                                </div>
                            }
                        </div>
                    </div>
                </div>
            </div>
        }
    `,
})
export class RecruiterPipelineComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly apps = signal<Application[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly panel = signal<string | null>(null);
    readonly steps = [
        { stage: 'applied', label: 'Applied' },
        { stage: 'shortlisted', label: 'Shortlisted' },
        { stage: 'technical', label: 'Technical' },
        { stage: 'hr', label: 'HR round' },
        { stage: 'offer_extended', label: 'Offer extended' },
        { stage: 'offer_accepted', label: 'Offer accepted' },
    ];
    stepIndex(stage: string): number { return Math.max(0, this.steps.findIndex((s) => s.stage === stage)); }
    matchingSkills(app: Application): string {
        return app.verifiedSkills.map((s) => s.name).join(', ');
    }
    missingSkills(app: Application): string {
        const have = new Set(app.verifiedSkills.map((s) => s.skillId));
        return (app.drive?.requiredSkills || []).filter((r) => !have.has(r.skillId)).map((r) => r.name).join(', ');
    }
    readonly clashes = signal<{ kind: string; studentName: string; company: string; role: string; scheduledAt: string }[]>([]);
    readonly record = signal<Application | null>(null);
    /** The aptitude stage is a hard gate: no override, the test must be passed first. */
    blockedByAptitude(app: Application, to: string): boolean {
        return app.currentStage === 'aptitude' && to !== 'rejected' && !!app.aptitude && !app.aptitude.passed;
    }
    aptitudeReason(app: Application): string {
        const gate = app.aptitude;
        if (!gate) return '';
        return gate.attempted
            ? `Scored ${gate.bestScore}%, needs ${gate.passMark}% on the ${gate.skillName} test`
            : `${gate.skillName} aptitude test not taken yet (pass mark ${gate.passMark}%)`;
    }
    readonly clashFor = signal<string | null>(null);
    readonly columns = COLUMNS;
    readonly stageFilter = signal('');
    readonly viewMode = signal<'kanban' | 'table'>('kanban');
    readonly collegeFilter = signal('');
    readonly branchFilter = signal('');
    readonly minCgpa = signal<number | null>(null);
    readonly minTestScore = signal<number | null>(null);
    readonly selectedIds = signal<string[]>([]);
    readonly downloading = signal(false);
    readonly collegeOptions = computed(() => Array.from(new Set(this.apps()
        .map((app) => app.drive?.college || '')
        .filter((college) => !!college))).sort());
    readonly branchOptions = computed(() => Array.from(new Set(this.apps()
        .map((app) => app.student?.branch || '')
        .filter((branch) => !!branch))).sort());
    readonly filtered = computed(() => {
        const stage = this.stageFilter();
        const college = this.collegeFilter();
        const branch = this.branchFilter();
        const cgpa = this.minCgpa();
        const testScore = this.minTestScore();
        return this.apps().filter((app) => {
            if (stage && app.currentStage !== stage) return false;
            if (college && app.drive?.college !== college) return false;
            if (branch && app.student?.branch !== branch) return false;
            if (cgpa !== null && (app.student?.cgpa ?? 0) < cgpa) return false;
            if (testScore !== null && (this.testScore(app) ?? -1) < testScore) return false;
            return true;
        });
    });
    readonly allVisibleSelected = computed(() => {
        const visible = this.filtered();
        return visible.length > 0 && visible.every((app) => this.selectedIds().includes(app.id));
    });
    readonly partiallySelected = computed(() => {
        const selected = this.filtered().filter((app) => this.selectedIds().includes(app.id)).length;
        return selected > 0 && selected < this.filtered().length;
    });
    private readonly route = inject(ActivatedRoute);
    slot = '';
    interviewer = '';
    readonly loading = signal(true);
    score = 80;
    feedback = '';

    ngOnInit(): void {
        this.load();
        // The navbar pills drive this page: /recruiter/pipeline?stage=hr filters the list.
        this.route.queryParamMap.subscribe((params) => this.stageFilter.set(params.get('stage') || ''));
    }

    load(): void {
        this.loading.set(true);
        this.api.applications().subscribe({
            next: (res) => {
                this.apps.set(res.applications);
                this.loading.set(false);
                const validIds = new Set(res.applications.map((app) => app.id));
                this.selectedIds.set(this.selectedIds().filter((id) => validIds.has(id)));
            },
            error: (err) => { this.loading.set(false); this.error.set(errorText(err)); },
        });
    }

    byStage(stage: string): Application[] { return this.filtered().filter((a) => a.currentStage === stage); }

    testScore(app: Application): number | null {
        if (app.student?.generalAptitude !== null && app.student?.generalAptitude !== undefined) {
            return app.student.generalAptitude;
        }
        return app.aptitude?.attempted ? app.aptitude.bestScore : null;
    }

    setMinCgpa(value: string): void {
        const parsed = Number(value);
        this.minCgpa.set(value !== '' && Number.isFinite(parsed) ? parsed : null);
    }

    setMinTestScore(value: string): void {
        const parsed = Number(value);
        this.minTestScore.set(value !== '' && Number.isFinite(parsed) ? parsed : null);
    }

    clearFilters(): void {
        this.collegeFilter.set('');
        this.branchFilter.set('');
        this.minCgpa.set(null);
        this.minTestScore.set(null);
    }

    toggleSelected(id: string): void {
        this.selectedIds.set(this.selectedIds().includes(id)
            ? this.selectedIds().filter((selectedId) => selectedId !== id)
            : [...this.selectedIds(), id]);
    }

    toggleAllVisible(): void {
        const visibleIds = this.filtered().map((app) => app.id);
        if (this.allVisibleSelected()) {
            this.selectedIds.set(this.selectedIds().filter((id) => !visibleIds.includes(id)));
        } else {
            this.selectedIds.set(Array.from(new Set([...this.selectedIds(), ...visibleIds])));
        }
    }

    bulkShortlist(): void {
        const ids = this.selectedIds();
        if (!ids.length) return;
        this.api.bulkStage(ids, 'shortlisted').subscribe({
            next: (res) => {
                this.message.set(`${res.movedCount} candidate${res.movedCount === 1 ? '' : 's'} shortlisted.${res.refusedCount ? ` ${res.refusedCount} could not be moved.` : ''}`);
                this.selectedIds.set([]);
                this.load();
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    downloadResumes(event?: Event): void {
        const ids = this.selectedIds();
        if (!ids.length) return;
        const btn = (event?.currentTarget as HTMLElement | null) || null;
        this.downloading.set(true);
        this.api.resumeBundle(ids).subscribe({
            next: (res) => {
                const blob = res.body;
                if (!blob) {
                    this.error.set('The resume ZIP could not be created.');
                    this.downloading.set(false);
                    return;
                }
                const disposition = res.headers.get('Content-Disposition') || '';
                const match = disposition.match(/filename="?([^";]+)"?/i);
                const filename = match?.[1] || `resumes-${new Date().toISOString().slice(0, 10)}.zip`;
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = filename;
                link.click();
                URL.revokeObjectURL(url);
                this.message.set(`Downloaded resume bundle for ${ids.length} selected candidate${ids.length === 1 ? '' : 's'}.`);
                this.downloading.set(false);
                morphAction(btn, 'Downloaded');
            },
            error: (err) => {
                this.downloading.set(false);
                this.error.set(errorText(err));
            },
        });
    }

    openPanel(id: string): void {
        this.panel.set(this.panel() === id ? null : id);
        this.slot = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16);
        this.interviewer = 'Nikhil Rao';
    }

    move(app: Application, stage: string, event?: Event): void {
        const btn = (event?.currentTarget as HTMLElement | null) || null;
        this.api.moveStage(app.id, stage).subscribe({
            next: (res) => {
                const label = res.application.stageLabel;
                this.message.set(`${app.student?.name} moved to ${label}.`);
                morphAction(btn, label);
                window.setTimeout(() => this.load(), MORPH_MS);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    scheduleAnyway(app: Application): void {
        this.api.scheduleRound(app.id, { stageName: app.currentStage, scheduledAt: new Date(this.slot).toISOString(), interviewerName: this.interviewer, override: true }).subscribe({
            next: () => { this.message.set('Round scheduled over the clash, and the override was written to the audit log.'); this.panel.set(null); this.clashes.set([]); this.clashFor.set(null); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    schedule(app: Application): void {
        this.api.scheduleRound(app.id, { stageName: app.currentStage, scheduledAt: new Date(this.slot).toISOString(), interviewerName: this.interviewer }).subscribe({
            next: () => { this.message.set('Round scheduled.'); this.panel.set(null); this.clashes.set([]); this.load(); },
            error: (err) => {
                const body = err?.error || {};
                if (err?.status === 409 && body.requiresOverride) {
                    this.clashes.set(body.clashes || []);
                    this.clashFor.set(app.id);
                    this.error.set('');
                    return;
                }
                this.error.set(errorText(err));
            },
        });
    }

    saveScore(app: Application, result: 'pass' | 'fail'): void {
        const round = app.rounds[app.rounds.length - 1];
        if (!round) return;
        this.api.saveScorecard(app.id, { roundId: round.id, score: this.score, feedback: this.feedback, result }).subscribe({
            next: () => { this.message.set('Scorecard saved.'); this.panel.set(null); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
