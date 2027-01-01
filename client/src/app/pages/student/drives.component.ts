import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { Drive } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { MORPH_MS, morphAction } from '../../core/micro';

@Component({
    selector: 'app-student-drives',
    imports: [IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Job board</h1>
                <p class="sub">Every drive open to your college, with the eligibility checks already run for you.</p>
            </div>
            <div class="page-actions"><span class="chip">{{ open().length }} open drives</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="grid g2">
            @for (drive of drives(); track drive.id) {
                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>{{ drive.company?.name }}</h2>
                            <p class="tiny muted">{{ drive.roleTitle }} · {{ drive.ctc }} LPA · {{ drive.seats }} seat{{ drive.seats === 1 ? '' : 's' }}</p>
                        </div>
                        <span class="right">
                            @if (drive.applied) { <span class="chip accent">{{ drive.applicationStage }}</span> }
                            @else if (drive.eligibility?.eligible) { <span class="chip ok">Eligible</span> }
                            @else { <span class="chip bad">Not eligible</span> }
                        </span>
                    </div>
                    <div class="card-body">
                        <div class="inline" style="margin-bottom: 10px">
                            @for (req of drive.requiredSkills; track req.skillId) { <span class="chip accent">{{ req.name }} {{ req.minScore }}+</span> }
                            <span class="chip">CGPA {{ drive.minCgpa }}+</span>
                            <span class="chip">{{ drive.maxBacklogs }} backlog max</span>
                            @if (drive.category) { <span class="chip">{{ drive.category }}</span> }
                            @if (drive.minAptitude) { <span class="chip accent">Aptitude {{ drive.minAptitude }}%+</span> }
                        </div>
                        <div class="stack">
                            @for (check of drive.eligibility?.checks ?? []; track check.label) {
                                <div class="inline" style="justify-content: space-between">
                                    <span class="tiny" [style.color]="check.pass ? 'var(--cpp-ink-2)' : 'var(--cpp-bad)'">{{ check.pass ? '✓' : '✕' }} {{ check.label }}</span>
                                    <span class="tiny muted">{{ check.detail }}</span>
                                </div>
                            }
                        </div>
                    </div>
                    <div class="card-foot">
                        <span class="tiny muted">Closes {{ drive.deadline.slice(0, 10) }}@if (!drive.requiresAptitude) { · no aptitude gate, portfolio and skill test carry the weight }</span>
                        <span class="spacer"></span>
                        <button type="button" class="btn sm ok" (click)="view(drive)">
                            <app-icon name="view"></app-icon>View
                        </button>
                    </div>
                </div>
            } @empty {
                <div class="card"><div class="empty">No drives posted for your college yet.</div></div>
            }
        </div>

        @if (selected(); as drive) {
            <div class="stage-modal-backdrop" (click)="selected.set(null)">
                <div class="stage-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
                    <div class="stage-modal-head">
                        <div>
                            <h2>{{ drive.company?.name }} <span class="chip">{{ drive.category || 'Drive' }}</span></h2>
                            <div class="sub">{{ drive.roleTitle }} · {{ drive.ctc }} LPA · {{ drive.seats }} seat{{ drive.seats === 1 ? '' : 's' }}</div>
                        </div>
                        <button type="button" class="btn ghost sm" (click)="selected.set(null)"><app-icon name="close"></app-icon>Close</button>
                    </div>
                    <div class="stage-detail" style="border-top: 1px solid var(--cpp-line)">
                        <div class="stage-detail-block">
                            <div class="rail-title">About this drive</div>
                            <p class="tiny">
                                {{ drive.roleTitle }} at {{ drive.company?.name }} for the {{ drive.gradYear }} batch, posted as a
                                {{ drive.category || 'placement' }} role. {{ drive.ctc }} LPA across {{ drive.seats }} seat{{ drive.seats === 1 ? '' : 's' }},
                                open to {{ drive.allowedBranches.join(', ') }}. Applications close {{ drive.deadline.slice(0, 10) }}.
                            </p>
                        </div>
                        <div class="stage-detail-block">
                            <div class="rail-title">Package and seats</div>
                            <div class="kv">
                                <div><span>Package</span><strong>{{ drive.ctc }} LPA</strong></div>
                                <div><span>Seats</span><strong>{{ drive.seats }}</strong></div>
                                <div><span>Category</span><strong>{{ drive.category || 'Not set' }}</strong></div>
                                <div><span>Closes</span><strong>{{ drive.deadline.slice(0, 10) }}</strong></div>
                                <div><span>Batch</span><strong>{{ drive.gradYear }}</strong></div>
                                <div><span>Branches</span><strong>{{ drive.allowedBranches.join(', ') }}</strong></div>
                            </div>
                        </div>
                        <div class="stage-detail-block">
                            <div class="rail-title">What the drive asks for</div>
                            <div class="chips">
                                <span class="chip">CGPA {{ drive.minCgpa }}+</span>
                                <span class="chip">{{ drive.maxBacklogs }} backlog max</span>
                                @if (drive.minAptitude) { <span class="chip accent">General aptitude {{ drive.minAptitude }}%+</span> }
                                <span class="chip" [class.warn]="!drive.requiresAptitude">{{ drive.requiresAptitude ? 'Aptitude test before the technical round' : 'No aptitude gate' }}</span>
                                @for (req of drive.requiredSkills; track req.skillId) { <span class="chip accent">{{ req.name }} {{ req.minScore }}+</span> }
                            </div>
                        </div>
                        <div class="stage-detail-block">
                            <div class="rail-title">Eligibility check</div>
                            <div class="stack">
                                @for (check of drive.eligibility?.checks ?? []; track check.label) {
                                    <div class="inline" style="justify-content: space-between">
                                        <span class="tiny" [style.color]="check.pass ? 'var(--cpp-ink-2)' : 'var(--cpp-bad)'">{{ check.pass ? '✓' : '✕' }} {{ check.label }}</span>
                                        <span class="tiny muted">{{ check.detail }}</span>
                                    </div>
                                }
                            </div>
                        </div>
                        <div class="stage-detail-block">
                            <div class="inline">
                                <button type="button" class="btn" [disabled]="!drive.eligibility?.eligible || drive.applied" (click)="applyFromDetail(drive, $event)">
                                    <app-icon name="submit"></app-icon>{{ drive.applied ? 'Applied' : 'Apply' }}
                                </button>
                                @if (drive.applied) { <span class="chip accent">You applied · {{ drive.applicationStage }}</span> }
                                @else if (!drive.eligibility?.eligible) { <span class="tiny muted">Apply unlocks when every check above passes.</span> }
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        }
    `,
})
export class StudentDrivesComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly drives = signal<Drive[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    /** The drive open in the detail panel. */
    readonly selected = signal<Drive | null>(null);

    private readonly route = inject(ActivatedRoute);
    private wanted = '';

    ngOnInit(): void {
        // The dashboard's View link carries ?drive=<id>, so the board opens on that drive.
        this.route.queryParamMap.subscribe((params) => {
            this.wanted = params.get('drive') || '';
            this.openWanted();
        });
        this.load();
    }

    private openWanted(): void {
        if (!this.wanted) return;
        const match = this.drives().find((d) => d.id === this.wanted);
        if (match) this.selected.set(match);
    }

    load(): void {
        this.api.drives().subscribe({
            next: (res) => { this.drives.set(res.drives); this.openWanted(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    open(): Drive[] { return this.drives().filter((d) => d.status === 'open'); }

    view(drive: Drive): void { this.selected.set(drive); }

    /** Apply, then let the button say Applied before the card closes and reloads. */
    applyFromDetail(drive: Drive, event: Event): void {
        const btn = event.currentTarget as HTMLElement | null;
        this.error.set('');
        this.api.apply(drive.id).subscribe({
            next: () => {
                this.message.set(`Applied to ${drive.company?.name} for ${drive.roleTitle}.`);
                morphAction(btn, 'Applied');
                window.setTimeout(() => { this.selected.set(null); this.load(); }, MORPH_MS);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
