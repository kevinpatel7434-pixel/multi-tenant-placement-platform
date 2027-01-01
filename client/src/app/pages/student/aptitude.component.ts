import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';

interface PaperQuestion { id: string; section: string; topic: string; prompt: string; options: string[]; }
interface PaperSection { name: string; minutes: number; questions: PaperQuestion[]; }
interface Paper { sections: PaperSection[]; totalQuestions: number; totalMinutes: number; }
interface SectionScore { section: string; total: number; attempted: number; correct: number; accuracy: number; }
interface WeakTopic { section: string; topic: string; total: number; correct: number; wrong: number; accuracy: number; }
interface Scorecard {
    attemptId: string; submittedAt: string; durationSeconds: number | null;
    overall: { total: number; attempted: number; correct: number; wrong: number; accuracy: number };
    perSection: SectionScore[]; weakTopics: WeakTopic[];
    rank: number | null; totalRanked: number; collegeName: string;
}
interface HistoryRow { attemptId: string; submittedAt: string; accuracy: number; correct: number; total: number }

/**
 * The general aptitude test. One section is open at a time, its clock only runs
 * while it is open, and the paper moves on by itself when a section's time ends.
 * Marks are graded on the server; this page only sends what was picked.
 */
@Component({
    selector: 'app-student-aptitude',
    imports: [IconComponent],
    template: `
        <div class="page-head apt-page-head">
            <div>
                <h1>General aptitude</h1>
                <p class="sub">Three sections, one at a time. Each section has its own clock that runs only while it is open.</p>
            </div>
            <div class="page-actions">
                @if (paper(); as p) { <span class="chip">{{ p.totalQuestions }} questions</span> }
                @if (phase() === 'test') { <span class="chip warn">Test running</span> }
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        @if (phase() === 'intro') {
            <div class="card apt-intro">
                <div class="apt-intro-banner">
                    <div class="apt-intro-heading">
                        <span class="apt-eyebrow">Assessment overview</span>
                        <h2>Before you start</h2>
                        <p>Get familiar with the sections and timing before beginning your test.</p>
                    </div>
                    @if (paper(); as p) {
                        <div class="apt-total-stats" aria-label="Test length">
                            <div class="apt-total-stat"><strong>{{ p.totalQuestions }}</strong><span>questions</span></div>
                            <div class="apt-total-stat"><strong>{{ p.totalMinutes }} min</strong><span>total time</span></div>
                        </div>
                    }
                </div>
                <div class="card-body apt-intro-body">
                    @if (paper(); as p) {
                        <div class="apt-section-heading">
                            <h3>Sections in this test</h3>
                            <span>One section at a time</span>
                        </div>
                        <div class="apt-brief">
                            @for (s of p.sections; track s.name; let i = $index) {
                                <div class="apt-brief-row">
                                    <span class="apt-brief-index" aria-hidden="true">{{ i + 1 }}</span>
                                    <div class="apt-brief-content">
                                        <div class="cell-strong">{{ s.name }}</div>
                                        <div class="apt-section-meta">
                                            <span>{{ s.questions.length }} questions</span>
                                            <span>{{ s.minutes }} min</span>
                                        </div>
                                    </div>
                                </div>
                            }
                        </div>
                        <div class="apt-timing-note">
                            <strong>How the timer works</strong>
                            <span>Each section's clock starts when it opens. When time runs out, the test moves to the next section automatically.</span>
                        </div>
                    }
                    <ul class="apt-rules">
                        <li>The test opens in fullscreen. If you leave fullscreen, you'll see a warning; your test is not locked.</li>
                        <li>Use the question palette to jump around, and mark questions you want to review.</li>
                        <li>You can change or clear your answers until the current section's time ends.</li>
                    </ul>
                    <div class="inline apt-start-row">
                        <button type="button" class="btn apt-start-btn" (click)="start()"><app-icon name="play"></app-icon>Start the test</button>
                        @if (history().length) {
                            <span class="cell-sub apt-last-attempt">Last attempt: {{ history()[0].accuracy }}% on {{ history()[0].submittedAt.slice(0, 10) }}</span>
                        }
                    </div>
                </div>
            </div>
        }

        @if (phase() === 'test') {
          @if (section(); as sec) {
            @if (fullscreenWarning()) {
                <div class="notice warn apt-fs-warn">
                    <span>{{ fullscreenWarning() }}</span>
                    <button type="button" class="btn sm ghost" (click)="reenterFullscreen()">Return to fullscreen</button>
                </div>
            }
            <div class="apt-bar card">
                <div class="apt-bar-left">
                    <div class="apt-sec-name">{{ sec.name }}</div>
                    <div class="cell-sub">Section {{ sectionIndex() + 1 }} of {{ paper()!.sections.length }}</div>
                </div>
                <div class="apt-sec-tabs">
                    @for (s of paper()!.sections; track s.name; let i = $index) {
                        <span class="chip" [class.ok]="i < sectionIndex()" [class.warn]="i === sectionIndex()">
                            {{ s.name }}
                        </span>
                    }
                </div>
                <div class="apt-clock" [class.apt-clock-low]="remaining() <= 60">
                    <app-icon name="clock"></app-icon>
                    <span>{{ clock() }}</span>
                </div>
            </div>

            <div class="apt-layout">
                <div class="card apt-question">
                    <div class="card-head">
                        <div>
                            <h2>Question {{ index() + 1 }} of {{ sec.questions.length }}</h2>
                            <div class="card-title-note">{{ current()?.topic }}</div>
                        </div>
                        <button type="button" class="btn sm ghost" (click)="toggleMark()">
                            <app-icon name="star"></app-icon>{{ isMarked(current()?.id) ? 'Unmark' : 'Mark for review' }}
                        </button>
                    </div>
                    <div class="card-body">
                        <p class="apt-prompt">{{ current()?.prompt }}</p>
                        <div class="apt-options">
                            @for (option of current()?.options || []; track $index; let oi = $index) {
                                <button type="button" class="apt-option" [class.apt-option-on]="choiceFor(current()?.id) === oi" (click)="pick(oi)">
                                    <span class="apt-option-key">{{ optionKey(oi) }}</span>
                                    <span>{{ option }}</span>
                                </button>
                            }
                        </div>
                        <div class="inline apt-nav">
                            <button type="button" class="btn ghost" (click)="prev()" [disabled]="index() === 0">Previous</button>
                            @if (index() < sec.questions.length - 1) {
                                <button type="button" class="btn" (click)="next()">Next<app-icon name="arrowright"></app-icon></button>
                            } @else {
                                <button type="button" class="btn ok" (click)="endSection()">
                                    <app-icon name="check"></app-icon>{{ lastSection() ? 'Finish the test' : 'Finish section' }}
                                </button>
                            }
                            <span class="spacer"></span>
                            @if (choiceFor(current()?.id) !== null) {
                                <button type="button" class="btn sm subtle" (click)="clearAnswer()">Clear answer</button>
                            }
                        </div>
                    </div>
                </div>

                <div class="card apt-palette">
                    <div class="card-head"><h2>Palette</h2></div>
                    <div class="card-body">
                        <div class="apt-palette-grid">
                            @for (q of sec.questions; track q.id; let i = $index) {
                                <button type="button" class="apt-cell"
                                    [class.apt-cell-answered]="choiceFor(q.id) !== null"
                                    [class.apt-cell-marked]="isMarked(q.id)"
                                    [class.apt-cell-current]="i === index()"
                                    [class.apt-cell-new]="!isVisited(q.id)"
                                    (click)="goTo(i)">
                                    {{ i + 1 }}
                                </button>
                            }
                        </div>
                        <div class="apt-legend">
                            <span><i class="apt-dot apt-cell-answered"></i>Answered</span>
                            <span><i class="apt-dot apt-cell-marked"></i>Marked for review</span>
                            <span><i class="apt-dot apt-cell-new"></i>Not visited</span>
                        </div>
                        <div class="apt-counts">
                            <span>{{ answeredInSection() }} answered</span>
                            <span>{{ markedInSection() }} marked</span>
                            <span>{{ sec.questions.length - answeredInSection() }} left</span>
                        </div>
                        <button type="button" class="btn sm" style="width: 100%; margin-top: 10px" (click)="endSection()">
                            <app-icon name="check"></app-icon>{{ lastSection() ? 'Finish the test' : 'Finish section' }}
                        </button>
                    </div>
                </div>
            </div>
          }
        }

        @if (phase() === 'result') {
          @if (scorecard(); as card) {
            <div class="apt-score-hero card">
                <div>
                    <div class="cell-sub">Overall accuracy</div>
                    <div class="apt-score-big">{{ card.overall.accuracy }}%</div>
                    <div class="cell-sub">{{ card.overall.correct }} of {{ card.overall.total }} correct · {{ card.overall.attempted }} attempted</div>
                </div>
                <div class="apt-rank">
                    @if (card.rank) {
                        <div class="cell-sub">Rank in {{ card.collegeName || 'your college' }}</div>
                        <div class="apt-rank-big">#{{ card.rank }} <span class="cell-sub">of {{ card.totalRanked }}</span></div>
                        <div class="cell-sub">Among students of your college who have taken this test.</div>
                    } @else {
                        <div class="cell-sub">No rank yet.</div>
                    }
                </div>
            </div>

            <div class="apt-result-grid">
                <div class="card">
                    <div class="card-head"><h2>Section accuracy</h2></div>
                    <div class="card-body">
                        @for (s of card.perSection; track s.section) {
                            <div class="apt-sec-row">
                                <div class="cell-strong">{{ s.section }}</div>
                                <div class="apt-meter"><i [style.width.%]="s.accuracy"></i></div>
                                <div class="cell-sub">{{ s.correct }}/{{ s.total }} · {{ s.accuracy }}%</div>
                            </div>
                        }
                    </div>
                </div>
                <div class="card">
                    <div class="card-head"><h2>Where to work next</h2></div>
                    <div class="card-body">
                        @if (card.weakTopics.length) {
                            <p class="tiny muted">Topics with the most wrong answers in this attempt.</p>
                            <div class="apt-weak">
                                @for (t of card.weakTopics; track t.section + t.topic) {
                                    <div class="apt-weak-row">
                                        <span class="chip bad">{{ t.topic }}</span>
                                        <span class="cell-sub">{{ t.section }} · {{ t.wrong }} wrong of {{ t.total }} · {{ t.accuracy }}% right</span>
                                    </div>
                                }
                            </div>
                        } @else {
                            <p class="cell-sub">No wrong answers to report from this attempt.</p>
                        }
                    </div>
                </div>
            </div>

            <div class="card" style="margin-top: 14px">
                <div class="card-body inline">
                    <button type="button" class="btn" (click)="retake()"><app-icon name="refresh"></app-icon>Take it again</button>
                    <span class="cell-sub">Graded on the server at {{ card.submittedAt.slice(0, 16).replace('T', ' ') }}.</span>
                </div>
            </div>
          }
        }

        @if (phase() === 'intro' && history().length) {
            <div class="card" style="margin-top: 14px">
                <div class="card-head"><h2>Past attempts</h2></div>
                <div class="card-body flush">
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>When</th><th class="num">Score</th><th class="num">Correct</th><th></th></tr></thead>
                        <tbody>
                            @for (row of history(); track row.attemptId) {
                                <tr>
                                    <td class="cell-sub">{{ row.submittedAt.slice(0, 16).replace('T', ' ') }}</td>
                                    <td class="num">{{ row.accuracy }}%</td>
                                    <td class="num">{{ row.correct }} / {{ row.total }}</td>
                                    <td><button type="button" class="btn sm ghost" (click)="openScorecard(row.attemptId)">View scorecard</button></td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                </div>
            </div>
        }
    `,
})
export class StudentAptitudeComponent implements OnInit, OnDestroy {
    private readonly api = inject(ApiService);

    readonly paper = signal<Paper | null>(null);
    readonly phase = signal<'intro' | 'test' | 'result'>('intro');
    readonly sectionIndex = signal(0);
    readonly index = signal(0);
    readonly remaining = signal(0);
    readonly answers = signal<Record<string, number>>({});
    readonly marked = signal<Record<string, boolean>>({});
    readonly visited = signal<Record<string, boolean>>({});
    readonly spent = signal<Record<string, number>>({});
    readonly error = signal('');
    readonly scorecard = signal<Scorecard | null>(null);
    readonly history = signal<HistoryRow[]>([]);
    readonly fullscreenWarning = signal('');

    readonly section = computed(() => this.paper()?.sections[this.sectionIndex()] ?? null);
    readonly current = computed(() => this.section()?.questions[this.index()] ?? null);
    readonly lastSection = computed(() => {
        const p = this.paper();
        return !!p && this.sectionIndex() === p.sections.length - 1;
    });
    readonly clock = computed(() => {
        const total = Math.max(0, this.remaining());
        const m = Math.floor(total / 60);
        const s = total % 60;
        return `${m}:${s < 10 ? '0' + s : s}`;
    });
    readonly answeredInSection = computed(() => {
        const sec = this.section();
        if (!sec) return 0;
        const answers = this.answers();
        return sec.questions.filter((q) => answers[q.id] != null).length;
    });
    readonly markedInSection = computed(() => {
        const sec = this.section();
        if (!sec) return 0;
        const marked = this.marked();
        return sec.questions.filter((q) => marked[q.id]).length;
    });

    private ticker: ReturnType<typeof setInterval> | null = null;
    private startedAt = '';
    private readonly onFullscreenChange = () => {
        if (this.phase() !== 'test') { this.fullscreenWarning.set(''); return; }
        if (document.fullscreenElement) {
            this.fullscreenWarning.set('');
        } else {
            this.fullscreenWarning.set('You left fullscreen. The test is still running and the clock has not stopped. Return to fullscreen to continue in the intended view.');
        }
    };

    ngOnInit(): void {
        this.load();
        document.addEventListener('fullscreenchange', this.onFullscreenChange);
    }

    ngOnDestroy(): void {
        this.stopTicker();
        document.removeEventListener('fullscreenchange', this.onFullscreenChange);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    }

    load(): void {
        this.api.aptitudePaper().subscribe({
            next: (res) => { this.paper.set(res.paper); if (res.lastAttempt) this.loadHistory(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    loadHistory(): void {
        this.api.aptitudeHistory().subscribe({
            next: (res) => this.history.set(res.attempts),
            error: () => this.history.set([]),
        });
    }

    start(): void {
        const paper = this.paper();
        if (!paper) return;
        this.error.set('');
        this.scorecard.set(null);
        this.answers.set({});
        this.marked.set({});
        this.visited.set({});
        this.spent.set({});
        this.sectionIndex.set(0);
        this.index.set(0);
        this.startedAt = new Date().toISOString();
        this.phase.set('test');
        this.enterFullscreen();
        this.beginSection(0);
        document.querySelector<HTMLElement>('main')?.scrollTo(0, 0);
        this.loadHistory();
    }

    private async enterFullscreen(): Promise<void> {
        // A refused request is not a failure: the test carries on and the page
        // says so, rather than blocking the student out of the paper.
        try {
            if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                await document.documentElement.requestFullscreen();
            }
        } catch {
            this.fullscreenWarning.set('This browser refused the fullscreen request. You can still take the test; keep this tab in front until you finish.');
        }
    }

    reenterFullscreen(): void {
        this.enterFullscreen();
    }

    private beginSection(index: number): void {
        const paper = this.paper();
        if (!paper) return;
        const sec = paper.sections[index];
        this.sectionIndex.set(index);
        this.index.set(0);
        this.remaining.set(sec.minutes * 60);
        this.markVisited(sec.questions[0]?.id);
        this.startTicker();
    }

    private startTicker(): void {
        this.stopTicker();
        this.ticker = setInterval(() => {
            const next = this.remaining() - 1;
            const current = this.current();
            if (current) {
                this.spent.update((map) => ({ ...map, [current.id]: (map[current.id] || 0) + 1 }));
            }
            if (next <= 0) {
                this.remaining.set(0);
                this.endSection();
                return;
            }
            this.remaining.set(next);
        }, 1000);
    }

    private stopTicker(): void {
        if (this.ticker) { clearInterval(this.ticker); this.ticker = null; }
    }

    endSection(): void {
        const paper = this.paper();
        if (!paper) return;
        if (this.lastSection()) { this.submit(); return; }
        this.stopTicker();
        this.beginSection(this.sectionIndex() + 1);
    }

    private markVisited(id: string | undefined): void {
        if (!id) return;
        this.visited.update((map) => ({ ...map, [id]: true }));
    }

    goTo(index: number): void {
        this.index.set(index);
        this.markVisited(this.section()?.questions[index]?.id);
    }

    next(): void {
        const sec = this.section();
        if (!sec) return;
        this.goTo(Math.min(sec.questions.length - 1, this.index() + 1));
    }

    prev(): void {
        this.goTo(Math.max(0, this.index() - 1));
    }

    pick(option: number): void {
        const q = this.current();
        if (!q) return;
        this.answers.update((map) => ({ ...map, [q.id]: option }));
        this.markVisited(q.id);
    }

    clearAnswer(): void {
        const q = this.current();
        if (!q) return;
        this.answers.update((map) => {
            const copy = { ...map };
            delete copy[q.id];
            return copy;
        });
    }

    toggleMark(): void {
        const q = this.current();
        if (!q) return;
        this.marked.update((map) => ({ ...map, [q.id]: !map[q.id] }));
    }

    choiceFor(id: string | undefined): number | null {
        if (!id) return null;
        const value = this.answers()[id];
        return value == null ? null : value;
    }

    isMarked(id: string | undefined): boolean {
        return !!id && !!this.marked()[id];
    }

    isVisited(id: string | undefined): boolean {
        return !!id && !!this.visited()[id];
    }

    optionKey(index: number): string {
        return ['A', 'B', 'C', 'D'][index] || String(index + 1);
    }

    private submit(): void {
        const paper = this.paper();
        if (!paper) return;
        this.stopTicker();
        const answers = paper.sections.flatMap((sec) =>
            sec.questions.map((q) => ({ id: q.id, choice: this.choiceFor(q.id), seconds: this.spent()[q.id] || 0 })),
        );
        this.api.submitAptitude({ startedAt: this.startedAt, endedAt: new Date().toISOString(), answers }).subscribe({
            next: (res) => {
                this.scorecard.set(res.scorecard);
                this.phase.set('result');
                this.exitFullscreen();
                this.loadHistory();
            },
            error: (err) => {
                this.error.set(errorText(err));
                this.phase.set('intro');
                this.exitFullscreen();
            },
        });
    }

    private exitFullscreen(): void {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    }

    openScorecard(attemptId: string): void {
        this.api.aptitudeScorecard(attemptId).subscribe({
            next: (res) => { this.scorecard.set(res.scorecard); this.phase.set('result'); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    retake(): void {
        this.phase.set('intro');
        this.scorecard.set(null);
        this.error.set('');
        this.load();
    }
}
