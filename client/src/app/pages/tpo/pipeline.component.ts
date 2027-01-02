import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService, TimelineEvent, errorText } from '../../core/api.service';
import { Application } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { SkeletonComponent } from '../../core/skeleton.component';
import { CandidateRecordComponent } from '../../core/candidate-record.component';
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
    selector: 'app-tpo-pipeline',
    imports: [SkeletonComponent, FormsModule, IconComponent, CandidateRecordComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Pipeline &amp; offers</h1>
                <p class="sub">Schedule rounds, review candidates and move them through each hiring stage.</p>
            </div>
            <div class="page-actions"><span class="chip">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ apps().length }} } candidates</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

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
                                        <div class="stage-row-main">
                                            <strong>{{ app.student?.name }}</strong>
                                            <div class="tiny muted">{{ app.student?.rollNo }} · {{ app.student?.email }} · {{ app.student?.branch }} · CGPA {{ app.student?.cgpa }}</div>
                                            <div class="tiny muted">{{ app.company?.name }} · {{ app.drive?.roleTitle }}</div>
                                        </div>
                                        <div class="stage-row-acts">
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

        @if (record(); as row) {
            <div class="stage-modal-backdrop" (click)="record.set(null)">
                <div class="stage-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
                    <div class="stage-modal-head">
                        <div>
                            <h2>{{ row.student?.name }}</h2>
                            <div class="sub">{{ row.company?.name }} · {{ row.drive?.roleTitle }}</div>
                        </div>
                        <button type="button" class="btn ghost sm x-close" (click)="record.set(null)"><app-icon name="close"></app-icon>Close</button>
                    </div>
                    <div class="stage-detail" style="border-top: 1px solid var(--cpp-line)">
                        <app-candidate-record [app]="row" />
                        <div class="stage-detail-block">
                            <div class="rail-title">Move to next stage</div>
                            @if (row.nextStages.length) {
                                <div class="inline">
                                    @for (next of row.nextStages; track next.stage) {
                                        <button type="button" class="btn sm" [class.danger]="next.stage === 'rejected'" [class.ghost]="next.stage !== 'rejected'"
                                            [disabled]="blockedByAptitude(row, next.stage)"
                                            [title]="blockedByAptitude(row, next.stage) ? aptitudeReason(row) : ''"
                                            (click)="move(row, next.stage, $event)"><app-icon [name]="next.stage === 'rejected' ? 'close' : 'arrowright'"></app-icon>{{ next.label }}</button>
                                    }
                                </div>
                            } @else {
                                <div class="tiny muted">This candidate is at a final stage.</div>
                            }
                        </div>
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
export class TpoPipelineComponent implements OnInit {
    readonly loading = signal(true);
    private readonly api = inject(ApiService);
    readonly apps = signal<Application[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly scheduling = signal<string | null>(null);
    readonly clashes = signal<{ kind: string; studentName: string; company: string; role: string; scheduledAt: string }[]>([]);
    readonly clashFor = signal<string | null>(null);
    readonly historyFor = signal<string | null>(null);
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
    readonly history = signal<TimelineEvent[]>([]);
    readonly columns = COLUMNS;
    readonly stageFilter = signal('');
    readonly filtered = computed(() => {
        const stage = this.stageFilter();
        return stage ? this.apps().filter((a) => a.currentStage === stage) : this.apps();
    });
    private readonly route = inject(ActivatedRoute);
    slot = '';

    ngOnInit(): void {
        this.load();
        // The navbar pills drive this page: /tpo/pipeline?stage=technical filters the list.
        this.route.queryParamMap.subscribe((params) => this.stageFilter.set(params.get('stage') || ''));
    }

    load(): void {
        this.api.applications().subscribe({ next: (res) => { this.apps.set(res.applications); this.loading.set(false); }, error: (err) => { this.loading.set(false); this.error.set(errorText(err)); } });
    }

    byStage(stage: string): Application[] { return this.apps().filter((a) => a.currentStage === stage); }
    stageLabel(stage: string): string { return this.columns.find((col) => col.stage === stage)?.label || stage; }

    move(app: Application, stage: string, event?: Event): void {
        const btn = (event?.currentTarget as HTMLElement | null) || null;
        this.api.moveStage(app.id, stage).subscribe({
            next: (res) => {
                const label = res.application.stageLabel;
                this.message.set(`${app.student?.name} moved to ${label}.`);
                // The button says where the candidate went, then the board reloads.
                morphAction(btn, label);
                window.setTimeout(() => { this.record.set(res.application); this.load(); }, MORPH_MS);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    toggleSchedule(id: string): void {
        this.scheduling.set(this.scheduling() === id ? null : id);
        this.slot = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16);
    }

    toggleHistory(id: string): void {
        if (this.historyFor() === id) { this.historyFor.set(null); this.history.set([]); return; }
        this.historyFor.set(id);
        this.history.set([]);
        this.api.timeline(id).subscribe({
            next: (res) => this.history.set(res.timeline),
            error: (err) => this.error.set(errorText(err)),
        });
    }

    scheduleAnyway(app: Application): void {
        this.api.scheduleRound(app.id, { stageName: app.currentStage, scheduledAt: new Date(this.slot).toISOString(), interviewerName: 'Placement cell', override: true }).subscribe({
            next: () => { this.message.set('Round scheduled over the clash, and the override was written to the audit log.'); this.scheduling.set(null); this.clashes.set([]); this.clashFor.set(null); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    schedule(app: Application): void {
        this.api.scheduleRound(app.id, { stageName: app.currentStage, scheduledAt: new Date(this.slot).toISOString(), interviewerName: 'Placement cell' }).subscribe({
            next: () => { this.message.set('Round scheduled.'); this.scheduling.set(null); this.clashes.set([]); this.load(); },
            error: (err) => {
                // 409 means the slot clashes: show what it clashes with and let the
                // officer schedule anyway, which is recorded in the audit log.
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
}
