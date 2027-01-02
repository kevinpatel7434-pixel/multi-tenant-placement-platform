import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { Drive } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { SkeletonComponent } from '../../core/skeleton.component';
import { MORPH_MS, morphAction } from '../../core/micro';
import { TiltDirective } from '../../core/tilt';

@Component({
    selector: 'app-student-drives',
    imports: [IconComponent, TiltDirective, FormsModule, SkeletonComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Job board</h1>
                <p class="sub">Every drive open to your college, with the eligibility checks already run for you.</p>
            </div>
            <div class="page-actions"><span class="chip">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ open().length }} } open drives</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="toolbar">
            <input class="input" placeholder="Search company or role" [ngModel]="query()" (ngModelChange)="query.set($event)" name="driveQuery" />
            <select class="select" [ngModel]="category()" (ngModelChange)="category.set($event)" name="driveCategory">
                <option value="">All categories</option>
                @for (c of categories(); track c) { <option [value]="c">{{ c }}</option> }
            </select>
            <select class="select" [ngModel]="ctc()" (ngModelChange)="ctc.set($event)" name="driveCtc">
                <option value="">Any package</option>
                <option value="6">6 LPA and above</option>
                <option value="10">10 LPA and above</option>
                <option value="15">15 LPA and above</option>
            </select>
            <label class="checkline" style="margin: 0"><input type="checkbox" [ngModel]="eligibleOnly()" (ngModelChange)="eligibleOnly.set($event)" name="driveEligible" /> Eligible only</label>
            @if (filtersOn()) { <button type="button" class="btn ghost sm" (click)="clearFilters()">Clear filters</button> }
            <span class="spacer"></span>
            @if (loading()) { <span class="chip"><span class="chip-wait" aria-hidden="true"></span> open drives</span> } @else { <span class="chip">{{ visible().length }} of {{ open().length }} open drives</span> }
        </div>

        <div class="grid g2">
            @for (drive of visible(); track drive.id) {
                <div class="card tilt drive-card" appTilt>
                    <div class="drive-top">
                        <div class="drive-mark" [class.bad]="!drive.eligibility?.eligible">{{ initials(drive.company?.name) }}</div>
                        <div class="drive-id">
                            <h2>{{ drive.company?.name }}</h2>
                            <p class="tiny muted">{{ drive.roleTitle }}</p>
                        </div>
                        <span class="right">
                            @if (drive.applied) { <span class="chip accent">{{ stageText(drive.applicationStage) }}</span> }
                            @else if (drive.eligibility?.eligible) { <span class="chip ok">Eligible</span> }
                            @else { <span class="chip bad">Not eligible</span> }
                        </span>
                    </div>
                    <div class="drive-figures">
                        <div class="drive-fig"><span class="fig">{{ drive.ctc }}</span><span class="tiny muted">LPA CTC</span></div>
                        <div class="drive-fig"><span class="fig">{{ drive.seats }}</span><span class="tiny muted">seat{{ drive.seats === 1 ? '' : 's' }}</span></div>
                        <div class="drive-fig"><span class="fig">{{ daysLeft(drive.deadline) }}</span><span class="tiny muted">{{ daysLeft(drive.deadline) ? 'days left' : 'closed' }}</span></div>
                    </div>
                    <div class="inline chips-row">
                        @for (req of drive.requiredSkills.slice(0, 3); track req.skillId) { <span class="chip accent">{{ req.name }} {{ req.minScore }}+</span> }
                        @if (drive.requiredSkills.length > 3) { <span class="chip">+{{ drive.requiredSkills.length - 3 }} more</span> }
                        <span class="chip">CGPA {{ drive.minCgpa }}+</span>
                        @if (drive.category) { <span class="chip">{{ drive.category }}</span> }
                    </div>
                    <button type="button" class="drive-checkline" (click)="toggleChecks(drive.id)">
                        <span class="meter"><span class="meter-fill" [class.bad]="!drive.eligibility?.eligible" [style.width.%]="passPct(drive)"></span></span>
                        <span class="tiny">{{ passed(drive) }} of {{ total(drive) }} checks passed</span>
                        <span class="spacer"></span>
                        <span class="tiny muted">{{ expanded().has(drive.id) ? 'Hide' : 'See checks' }}</span>
                    </button>
                    @if (expanded().has(drive.id)) {
                        <div class="stack drive-checks">
                            @for (check of drive.eligibility?.checks ?? []; track check.label) {
                                <div class="inline" style="justify-content: space-between">
                                    <span class="tiny" [style.color]="check.pass ? 'var(--cpp-ink-2)' : 'var(--cpp-bad)'">{{ check.pass ? '✓' : '✕' }} {{ check.label }}</span>
                                    <span class="tiny muted">{{ check.detail }}</span>
                                </div>
                            }
                        </div>
                    }
                    <div class="card-foot">
                        <span class="tiny muted">Closes {{ drive.deadline.slice(0, 10) }}</span>
                        <span class="spacer"></span>
                        <button type="button" class="btn sm ok" (click)="view(drive)">
                            <app-icon name="view"></app-icon>View
                        </button>
                    </div>
                </div>
            } @empty {
                @if (loading()) {
                    <div class="card"><app-skeleton kind="rows" [rows]="5" /></div>
                } @else {
                    <div class="card"><div class="empty">No drives posted for your college yet.</div></div>
                }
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
    // The job board is a list to be searched, not only scrolled: these four narrow it.
    readonly query = signal('');
    readonly category = signal('');
    readonly ctc = signal('');
    readonly eligibleOnly = signal(false);
    readonly filtersOn = computed(() => !!(this.query().trim() || this.category() || this.ctc() || this.eligibleOnly()));
    readonly categories = computed(() =>
        [...new Set(this.drives().map((d) => d.category).filter(Boolean) as string[])].sort());
    readonly visible = computed(() => {
        const q = this.query().trim().toLowerCase();
        const minCtc = Number(this.ctc() || 0);
        return this.open().filter((d) => {
            const matchQ = !q
                || (d.company?.name || '').toLowerCase().includes(q)
                || (d.roleTitle || '').toLowerCase().includes(q);
            const matchC = !this.category() || d.category === this.category();
            const matchP = !minCtc || Number(d.ctc) >= minCtc;
            const matchE = !this.eligibleOnly() || !!d.eligibility?.eligible;
            return matchQ && matchC && matchP && matchE;
        });
    });
    clearFilters(): void {
        this.query.set('');
        this.category.set('');
        this.ctc.set('');
        this.eligibleOnly.set(false);
    }
    readonly error = signal('');
    readonly message = signal('');
    /** The drive open in the detail panel. */
    readonly selected = signal<Drive | null>(null);
    /** Drive ids whose full eligibility checklist is open. */
    readonly expanded = signal<Set<string>>(new Set());

    initials(name?: string): string {
        return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    }
    daysLeft(deadline: string): number {
        const diff = new Date(deadline).getTime() - Date.now();
        return Math.max(0, Math.ceil(diff / 86400000));
    }
    /** offer_extended -> Offer extended, so stages never show raw snake_case. */
    stageText(stage?: string | null): string {
        const text = (stage || '').replace(/_/g, ' ').trim();
        return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
    }
    passed(drive: Drive): number {
        return (drive.eligibility?.checks ?? []).filter((c) => c.pass).length;
    }
    total(drive: Drive): number {
        return (drive.eligibility?.checks ?? []).length;
    }
    passPct(drive: Drive): number {
        const total = this.total(drive);
        return total ? Math.round((this.passed(drive) * 100) / total) : 0;
    }
    toggleChecks(id: string): void {
        const next = new Set(this.expanded());
        if (next.has(id)) next.delete(id); else next.add(id);
        this.expanded.set(next);
    }

    private readonly route = inject(ActivatedRoute);
    private wanted = '';
    readonly loading = signal(true);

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
        this.loading.set(true);
        this.api.drives().subscribe({
            next: (res) => { this.drives.set(res.drives); this.loading.set(false); this.openWanted(); },
            error: (err) => { this.loading.set(false); this.error.set(errorText(err)); },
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
