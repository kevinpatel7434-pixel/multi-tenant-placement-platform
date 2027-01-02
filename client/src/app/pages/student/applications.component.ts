import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { Application } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { SkeletonComponent } from '../../core/skeleton.component';

@Component({
    selector: 'app-student-applications',
    imports: [RouterLink, IconComponent, SkeletonComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>My applications</h1>
                <p class="sub">Live stage, interview schedule and offers in one place.</p>
            </div>
            <div class="page-actions"><span class="chip">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ apps().length }} } applications</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="stack">
            @for (app of apps(); track app.id) {
                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>{{ app.company?.name }} · {{ app.drive?.roleTitle }}</h2>
                            <p class="tiny muted">Applied {{ app.appliedAt.slice(0, 10) }} · {{ app.drive?.ctc }} LPA</p>
                        </div>
                        <div class="right inline">
                            <span class="chip" [class.ok]="app.currentStage === 'offer_accepted'" [class.accent]="app.currentStage === 'offer_extended'" [class.bad]="app.currentStage === 'rejected'" [class.warn]="!['offer_accepted','offer_extended','rejected'].includes(app.currentStage)">
                                {{ app.stageLabel }}
                            </span>
                            @if (canWithdraw(app)) {
                                <button type="button" class="btn sm ghost" [class.danger]="withdrawing() === app.id" (click)="askWithdraw(app)">
                                    <app-icon name="close"></app-icon>{{ withdrawing() === app.id ? 'Confirm withdraw' : 'Withdraw' }}
                                </button>
                            }
                        </div>
                    </div>
                    <div class="card-body">
                        <div class="stepper">
                            @for (step of steps(app); track step.label; let last = $last) {
                                <div class="step" [class.done]="step.state === 'done'" [class.current]="step.state === 'current'" [class.stopped]="step.state === 'stopped'">
                                    <span class="dot"></span>
                                    <span class="label">{{ step.label }}</span>
                                    @if (!last) { <span class="bar"></span> }
                                </div>
                            }
                        </div>

                        @if (app.aptitude && app.currentStage === 'aptitude') {
                            <div class="notice" [class.accent]="app.aptitude.passed" style="margin-bottom: 12px">
                                <div class="cell-strong">{{ app.aptitude.skillName }} aptitude test</div>
                                <div class="tiny" style="margin-top: 4px">
                                    Pass mark {{ app.aptitude.passMark }}% · attempts {{ app.aptitude.attempts }} of {{ app.aptitude.maxAttempts }} · best score {{ app.aptitude.bestScore }}%
                                </div>
                                <div class="tiny muted" style="margin-top: 4px">
                                    {{ app.aptitude.passed ? 'Passed. The placement cell can move you forward.' : 'You must pass this test before the application can leave the aptitude stage.' }}
                                </div>
                                @if (!app.aptitude.passed) {
                                    <div class="inline" style="margin-top: 8px">
                                        <a class="btn sm" [routerLink]="['/student/skills']" [queryParams]="{ skill: app.aptitude.skillId }"><app-icon name="play"></app-icon>Open the test</a>
                                    </div>
                                }
                            </div>
                        }

                        @if (app.offer && app.currentStage === 'offer_extended') {
                            <div class="notice accent" style="margin-bottom: 12px">
                                Offer of {{ app.offer.ctc }} LPA is waiting for your answer.
                                <div class="inline" style="margin-top: 8px">
                                    <button type="button" class="btn sm" (click)="respond(app, true)"><app-icon name="check"></app-icon>Accept offer</button>
                                    <button type="button" class="btn sm danger" (click)="respond(app, false)"><app-icon name="close"></app-icon>Decline</button>
                                </div>
                            </div>
                        }
                        @if (app.currentStage === 'offer_accepted' && app.offer) {
                            <div class="notice ok" style="margin-bottom: 12px">Offer accepted at {{ app.offer.ctc }} LPA.</div>
                        }

                        @if (app.rounds.length) {
                            <div class="tiny muted" style="margin-bottom: 6px">Interview rounds</div>
                            <div class="table-wrap"><table class="table">
                                <thead><tr><th>Round</th><th>When</th><th>Interviewer</th><th>Result</th></tr></thead>
                                <tbody>
                                    @for (round of app.rounds; track round.id) {
                                        <tr>
                                            <td>{{ round.stageName }}</td>
                                            <td class="mono">{{ round.scheduledAt.slice(0, 16).replace('T', ' ') }}</td>
                                            <td>{{ round.interviewerName }}</td>
                                            <td><span class="chip" [class.ok]="round.result === 'pass'" [class.bad]="round.result === 'fail'">{{ round.result }}</span></td>
                                        </tr>
                                    }
                                </tbody>
                            </table></div>
                        }
                    </div>
                </div>
            } @empty {
                @if (loading()) {
                    <div class="card"><app-skeleton kind="rows" [rows]="4" /></div>
                } @else {
                    <div class="card"><div class="empty">No applications yet.</div></div>
                }
            }
        </div>
    `,
})
export class StudentApplicationsComponent implements OnInit {
    /** The application whose Withdraw button is waiting for its second click. */
    readonly withdrawing = signal<string | null>(null);

    /** Withdrawing is only possible before an offer is on the table. */
    canWithdraw(app: Application): boolean {
        if (app.withdrawn) return false;
        return ['applied', 'shortlisted', 'aptitude', 'technical', 'hr'].includes(app.currentStage);
    }

    /** Two clicks, because a withdrawal cannot be undone from this page. */
    askWithdraw(app: Application): void {
        this.error.set('');
        if (this.withdrawing() !== app.id) {
            this.withdrawing.set(app.id);
            this.message.set(`Press Confirm withdraw to take yourself out of ${app.company?.name || 'this drive'}.`);
            return;
        }
        this.withdrawing.set(null);
        this.api.withdrawApplication(app.id).subscribe({
            next: (res) => {
                this.apps.set(this.apps().map((row) => (row.id === app.id ? res.application : row)));
                this.message.set(`You withdrew from ${app.company?.name || 'the drive'}.`);
                setTimeout(() => this.message.set(''), 4000);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }
    /** The four stages a candidate walks, in order. */
    private readonly STEP_LABELS = ['Applied', 'Test', 'Interview', 'Offer'];

    /** Which of the four a raw stage belongs to. */
    private stepIndex(stage: string): number {
        if (['applied', 'shortlisted'].includes(stage)) return 0;
        if (stage === 'aptitude') return 1;
        if (['technical', 'hr'].includes(stage)) return 2;
        if (['offer_extended', 'offer_accepted'].includes(stage)) return 3;
        return 0;
    }

    /**
     * The stepper for one application: done, current, and for a rejection the stage it
     * stopped at, taken from the history the API already sends.
     */
    steps(app: Application): { label: string; state: 'done' | 'current' | 'stopped' | 'todo' }[] {
        const rejected = app.currentStage === 'rejected';
        let current = this.stepIndex(app.currentStage);
        if (rejected) {
            const beforeRejection = [...app.stageHistory].reverse().find((h) => h.to !== 'rejected');
            current = this.stepIndex(beforeRejection?.to || 'applied');
        }
        return this.STEP_LABELS.map((label, i) => {
            if (i < current) return { label, state: 'done' as const };
            if (i === current) return { label, state: (rejected ? 'stopped' : 'current') as 'stopped' | 'current' };
            return { label, state: 'todo' as const };
        });
    }

    private readonly api = inject(ApiService);
    readonly apps = signal<Application[]>([]);
    readonly loading = signal(true);
    readonly error = signal('');
    readonly message = signal('');

    ngOnInit(): void { this.load(); }

    load(): void {
        this.loading.set(true);
        this.api.myApplications().subscribe({
            next: (res) => { this.apps.set(res.applications); this.loading.set(false); },
            error: (err) => { this.loading.set(false); this.error.set(errorText(err)); },
        });
    }

    respond(app: Application, accept: boolean): void {
        this.api.respondOffer(app.id, accept).subscribe({
            next: (res) => { this.message.set(`Offer ${accept ? 'accepted' : 'declined'} for ${app.company?.name}.`); this.load(); void res; },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
