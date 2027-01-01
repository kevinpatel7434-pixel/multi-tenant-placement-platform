import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, AssessmentSettings, AttemptRow, errorText } from '../../core/api.service';
import { Assessment, Badge, Skill, Student } from '../../core/models';
import { IconComponent } from '../../core/icon.component';

@Component({
    selector: 'app-student-skills',
    imports: [FormsModule, IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Skills & assessments</h1>
                <p class="sub">A badge becomes verified through a timed assessment or a TPO-reviewed credential.</p>
            </div>
            <div class="page-actions"><span class="chip ok">{{ verifiedCount() }} verified</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        @if (active(); as a) {
            <div class="card" style="margin-bottom: 16px; border-color: var(--cpp-accent)">
                <div class="card-head">
                    <h2>{{ a.skillName }} assessment</h2>
                    <span class="right chip" [class.warn]="seconds() < 60">{{ minutes() }}:{{ seconds() < 10 ? '0' + seconds() : seconds() }}</span>
                </div>
                <div class="card-body">
                    <p class="tiny muted" style="margin-bottom: 12px">Three questions, two correct answers verify the skill. The score is graded on the server.</p>
                    @for (q of a.questions; track $index; let qIndex = $index) {
                        <div style="margin-bottom: 14px">
                            <div class="cell-strong" style="margin-bottom: 6px">{{ qIndex + 1 }}. {{ q.q }}</div>
                            @for (option of q.options; track $index; let oIndex = $index) {
                                <label class="checkline">
                                    <input type="radio" [name]="'q' + qIndex" (change)="answer(qIndex, oIndex)" />
                                    {{ option }}
                                </label>
                            }
                        </div>
                    }
                    <button type="button" class="btn" (click)="submit()"><app-icon name="submit"></app-icon>Submit answers</button>
                    <button type="button" class="btn ghost" style="margin-left: 8px" (click)="cancel()"><app-icon name="close"></app-icon>Cancel</button>
                </div>
            </div>
        }

        <div class="card">
            <div class="card-head"><h2>Skill badges</h2></div>
            <div class="card-body flush">
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>Skill</th><th>Category</th><th>Badge</th><th class="num">Score</th><th>Actions</th></tr></thead>
                        <tbody>
                            @for (skill of skills(); track skill.id) {
                                <tr>
                                    <td class="cell-strong">{{ skill.name }}</td>
                                    <td class="cell-sub">{{ skill.category }}</td>
                                    <td>
                                        @if (badgeFor(skill.id); as badge) {
                                            <span class="chip" [class.ok]="badge.badgeStatus === 'verified'" [class.warn]="badge.badgeStatus === 'pending'" [class.bad]="badge.badgeStatus === 'rejected'">
                                                {{ badge.badgeStatus.replace('_', ' ') }}
                                            </span>
                                        } @else {
                                            <span class="chip">not started</span>
                                        }
                                    </td>
                                    <td class="num">{{ badgeFor(skill.id)?.score ?? '-' }}</td>
                                    <td>
                                        <div class="inline">
                                            @if (badgeFor(skill.id)?.badgeStatus !== 'verified') {
                                                <button type="button" class="btn sm" (click)="start(skill)"><app-icon name="play"></app-icon>Take assessment</button>
                                                <button type="button" class="btn sm ghost" (click)="claim(skill)"><app-icon name="star"></app-icon>Claim</button>
                                                <button type="button" class="btn sm subtle" (click)="toggleEvidence(skill.id)"><app-icon name="add"></app-icon>Add evidence</button>
                                            } @else {
                                                <span class="cell-sub">Verified {{ badgeFor(skill.id)?.note }}</span>
                                            }
                                        </div>
                                        @if (evidenceFor() === skill.id) {
                                            <div class="inline" style="margin-top: 8px">
                                                <input class="input" [(ngModel)]="evidenceUrl" [name]="'ev-' + skill.id" placeholder="Certificate file name or portfolio URL" style="min-width: 240px" />
                                                <button type="button" class="btn sm" (click)="submitEvidence(skill)"><app-icon name="submit"></app-icon>Send for review</button>
                                            </div>
                                        }
                                    </td>
                                </tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="card" style="margin-top: 14px">
                <div class="card-head">
                    <div>
                        <h2>Attempt history</h2>
                        <div class="card-title-note">
                            {{ attempts().length }} attempt{{ attempts().length === 1 ? '' : 's' }} · {{ settings().bankSize }} questions drawn from each bank · {{ settings().passThreshold }}% to pass · {{ settings().timeLimitMinutes }} minute limit
                        </div>
                    </div>
                </div>
                <div class="card-body flush">
                    @if (attempts().length) {
                        <div class="table-wrap"><table class="table">
                            <thead><tr><th>Skill</th><th class="num">Score</th><th class="num">Correct</th><th>Result</th><th>When</th></tr></thead>
                            <tbody>
                                @for (row of attempts(); track row.id) {
                                    <tr>
                                        <td class="cell-strong">{{ row.skillName }}</td>
                                        <td class="num">{{ row.score }}%</td>
                                        <td class="num">{{ row.correct }} / {{ row.total }}</td>
                                        <td>
                                            @if (row.timedOut) { <span class="chip warn">Time ran out</span> }
                                            @else if (row.passed) { <span class="chip ok">Passed</span> }
                                            @else { <span class="chip bad">Not passed</span> }
                                        </td>
                                        <td class="cell-sub">{{ row.submittedAt.slice(0, 16).replace('T', ' ') }}</td>
                                    </tr>
                                }
                            </tbody>
                        </table></div>
                    } @else {
                        <div class="empty">No attempts yet. Take an assessment to verify a skill.</div>
                    }
                </div>
            </div>
        </div>
    `,
})
export class StudentSkillsComponent implements OnInit, OnDestroy {
    private readonly api = inject(ApiService);
    readonly student = signal<Student | null>(null);
    readonly skills = signal<Skill[]>([]);
    readonly active = signal<Assessment | null>(null);
    readonly error = signal('');
    readonly message = signal('');
    readonly attempts = signal<AttemptRow[]>([]);
    readonly settings = signal<AssessmentSettings>({ bankSize: 5, passThreshold: 67, timeLimitMinutes: 10, cooldownMinutes: 60 });
    readonly evidenceFor = signal<string | null>(null);
    readonly remaining = signal(300);
    readonly seconds = signal(0);
    evidenceUrl = '';
    answers: number[] = [];
    private timer: ReturnType<typeof setInterval> | null = null;

    ngOnInit(): void {
        this.api.myAttempts().subscribe({
            next: (res) => { this.attempts.set(res.attempts); this.settings.set(res.settings); },
        });
        this.load();
        this.api.skills().subscribe({ next: (res) => this.skills.set(res.skills) });
    }

    ngOnDestroy(): void { this.stopTimer(); }

    load(): void {
        this.api.myProfile().subscribe({ next: (res) => this.student.set(res.student), error: (err) => this.error.set(errorText(err)) });
    }

    badgeFor(skillId: string): Badge | undefined {
        return this.student()?.skills.find((b) => b.skillId === skillId);
    }

    verifiedCount(): number { return this.student()?.skills.filter((b) => b.badgeStatus === 'verified').length ?? 0; }

    minutes(): string { return String(Math.floor(this.seconds() / 60)).padStart(2, '0'); }

    start(skill: Skill): void {
        this.error.set('');
        this.api.startAssessment(skill.id).subscribe({
            next: (res) => {
                this.active.set(res.assessment);
                this.answers = new Array(res.assessment.questions.length).fill(-1);
                this.remaining.set(res.assessment.durationSeconds);
                this.seconds.set(res.assessment.durationSeconds);
                this.startTimer();
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    answer(question: number, option: number): void { this.answers[question] = option; }

    submit(): void {
        const assessment = this.active();
        if (!assessment) return;
        if (this.answers.some((a) => a < 0)) { this.error.set(`Answer all ${assessment.questions.length} questions before submitting.`); return; }
        this.api.submitAssessment(assessment.skillId, assessment.token, this.answers).subscribe({
            next: (res) => {
                this.stopTimer();
                this.active.set(null);
                this.message.set(`${assessment.skillName}: ${res.result.correct} of ${res.result.total} correct, score ${res.result.score}. ${res.result.passed ? 'Badge verified.' : 'Not verified yet, try again.'}`);
                this.load();
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    cancel(): void { this.stopTimer(); this.active.set(null); }

    toggleEvidence(id: string): void {
        this.evidenceFor.set(this.evidenceFor() === id ? null : id);
        this.evidenceUrl = '';
    }

    claim(skill: Skill): void {
        this.api.claimSkill(skill.id).subscribe({
            next: () => { this.message.set(`${skill.name} added as self-claimed. Add evidence to send it for verification.`); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    submitEvidence(skill: Skill): void {
        if (!this.evidenceUrl.trim()) { this.error.set('Add a certificate file name or portfolio URL.'); return; }
        this.api.claimSkill(skill.id, this.evidenceUrl.trim()).subscribe({
            next: () => { this.message.set(`${skill.name} sent to the TPO verification queue.`); this.evidenceFor.set(null); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    private startTimer(): void {
        this.stopTimer();
        this.timer = setInterval(() => {
            this.seconds.update((s) => Math.max(0, s - 1));
            if (this.seconds() === 0) this.cancel();
        }, 1000);
    }

    private stopTimer(): void {
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
    }
}
