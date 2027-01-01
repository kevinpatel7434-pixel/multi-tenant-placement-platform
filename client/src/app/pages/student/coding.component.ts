import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';

interface SampleCase { input: string; output: string }
interface CodingProblem {
    id: string; title: string; difficulty: string; statement: string; constraints: string[];
    samples: SampleCase[]; submitCase: SampleCase; starterCode: Record<string, string>;
}
interface LanguageOption { id: string; label: string; executes: boolean }
interface RunRow { label: string; input: string; expected: string; actual: string; state: 'pass' | 'fail' | 'idle' }
interface AttemptRow { id: string; problemTitle: string; language: string; verdict: string; executed: boolean; submittedAt: string }
interface RunResult { output?: string; error?: string; timedOut?: boolean }

/**
 * Split-screen coding practice. JavaScript runs for real inside a web worker with
 * a hard time limit. C++, Java and Python cannot execute in this build: those runs
 * and submissions are marked simulated everywhere they appear.
 */
@Component({
    selector: 'app-student-coding',
    imports: [FormsModule, IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Coding practice</h1>
                <p class="sub">Choose a challenge, write <code>solve(input)</code>, then run the sample tests. JavaScript executes; other languages are simulated.</p>
            </div>
            <div class="page-actions">
                <label class="field-inline code-language-picker">
                    <span class="label">Language</span>
                    <select class="select" [ngModel]="language()" (ngModelChange)="setLanguage($event)" name="language">
                        @for (lang of languages(); track lang.id) { <option [value]="lang.id">{{ lang.label }}</option> }
                    </select>
                </label>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        <section class="code-problem-picker" aria-label="Choose a coding problem">
            <div class="code-problem-heading">
                <div>
                    <h2>Choose a problem</h2>
                    <p class="cell-sub">Pick a challenge to see its instructions and examples.</p>
                </div>
                <span class="chip">{{ problems().length }} available</span>
            </div>
            <div class="code-tabs">
                @for (p of problems(); track p.id) {
                    <button type="button" class="code-tab" [class.code-tab-on]="p.id === problem()?.id"
                        [attr.aria-pressed]="p.id === problem()?.id" (click)="selectProblem(p)">
                        <span class="code-tab-title">{{ p.title }}</span>
                        <span class="chip" [class.code-difficulty-medium]="p.difficulty.toLowerCase() === 'medium'">{{ p.difficulty }}</span>
                    </button>
                }
            </div>
        </section>

        @if (problem(); as p) {
            @if (!runsForReal()) {
                <div class="notice warn code-simulation-note">
                    <strong>{{ languageLabel() }} is simulated in this build.</strong>
                    Your code will not execute; results show the expected output for comparison.
                </div>
            }

            <div class="code-split">
                <div class="card code-left">
                    <div class="card-head">
                        <div>
                            <h2>{{ p.title }}</h2>
                            <div class="card-title-note">Implement <code>solve(input)</code> and return the answer as text.</div>
                        </div>
                        <span class="chip" [class.code-difficulty-medium]="p.difficulty.toLowerCase() === 'medium'">{{ p.difficulty }}</span>
                    </div>
                    <div class="card-body">
                        <p class="code-statement">{{ p.statement }}</p>
                        <h3 class="code-h3">Constraints</h3>
                        <ul class="code-list">
                            @for (c of p.constraints; track c) { <li>{{ c }}</li> }
                        </ul>
                        <h3 class="code-h3">Sample cases</h3>
                        @for (s of p.samples; track $index; let i = $index) {
                            <div class="code-sample">
                                <div class="code-sample-head">Sample {{ i + 1 }}</div>
                                <div class="code-sample-row"><span class="cell-sub">Input</span><code>{{ s.input }}</code></div>
                                <div class="code-sample-row"><span class="cell-sub">Output</span><code>{{ s.output }}</code></div>
                            </div>
                        }
                    </div>
                </div>

                <div class="card code-right">
                    <div class="card-head">
                        <div>
                            <h2>{{ languageLabel() }} editor</h2>
                            <div class="card-title-note">Write your solution, then run the sample tests.</div>
                        </div>
                        <span class="chip" [class.ok]="runsForReal()" [class.warn]="!runsForReal()">{{ runsForReal() ? 'Executes for real' : 'Simulated' }}</span>
                    </div>
                    <div class="card-body">
                        <textarea class="code-editor" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off"
                            aria-label="Code editor" [(ngModel)]="code" name="code" [placeholder]="starter"></textarea>
                        <div class="inline code-actions">
                            <button type="button" class="btn" (click)="run()" [disabled]="busy()">
                                <app-icon name="play"></app-icon>{{ runsForReal() ? 'Run sample' : 'Run sample (simulated)' }}
                            </button>
                            <button type="button" class="btn ok" (click)="submit()" [disabled]="busy()">
                                <app-icon name="submit"></app-icon>{{ runsForReal() ? 'Submit' : 'Submit (simulated)' }}
                            </button>
                            <button type="button" class="btn ghost sm" (click)="resetCode()"><app-icon name="refresh"></app-icon>Reset to starter</button>
                            <span class="spacer"></span>
                            @if (busy()) { <span class="cell-sub">Running...</span> }
                        </div>

                        @if (verdict(); as v) {
                            <div class="notice" [class.ok]="v.kind === 'pass'" [class.bad]="v.kind === 'fail'" [class.warn]="v.kind === 'simulated'" style="margin-top: 12px">
                                <strong>{{ v.title }}</strong> {{ v.detail }}
                            </div>
                        }

                        @if (rows().length) {
                            <div class="code-runs">
                                @for (row of rows(); track row.label) {
                                    <div class="code-run" [class.code-run-pass]="row.state === 'pass'" [class.code-run-fail]="row.state === 'fail'">
                                        <div class="code-run-head">
                                            <span class="cell-strong">{{ row.label }}</span>
                                            @if (row.state === 'pass') { <span class="chip ok">matches</span> }
                                            @else if (row.state === 'fail') { <span class="chip bad">differs</span> }
                                            @else { <span class="chip">not executed</span> }
                                        </div>
                                        <div class="code-sample-row"><span class="cell-sub">Input</span><code>{{ row.input }}</code></div>
                                        <div class="code-sample-row"><span class="cell-sub">Expected</span><code>{{ row.expected }}</code></div>
                                        <div class="code-sample-row"><span class="cell-sub">{{ runsForReal() ? 'Your output' : 'Your output (not run)' }}</span><code>{{ row.actual }}</code></div>
                                    </div>
                                }
                            </div>
                        }
                    </div>
                </div>
            </div>
        }

        @if (attempts().length) {
            <div class="card" style="margin-top: 14px">
                <div class="card-head"><h2>Your submissions</h2></div>
                <div class="card-body flush">
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Problem</th><th>Language</th><th>Verdict</th><th>When</th></tr></thead>
                        <tbody>
                            @for (row of attempts(); track row.id) {
                                <tr>
                                    <td class="cell-strong">{{ row.problemTitle }}</td>
                                    <td class="cell-sub">{{ languageName(row.language) }}</td>
                                    <td>
                                        @if (!row.executed) { <span class="chip warn">simulated · not executed</span> }
                                        @else if (row.verdict === 'passed') { <span class="chip ok">passed</span> }
                                        @else { <span class="chip bad">failed</span> }
                                    </td>
                                    <td class="cell-sub">{{ row.submittedAt.slice(0, 16).replace('T', ' ') }}</td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                </div>
            </div>
        }
    `,
})
export class StudentCodingComponent implements OnInit {
    private readonly api = inject(ApiService);

    readonly problems = signal<CodingProblem[]>([]);
    readonly languages = signal<LanguageOption[]>([]);
    readonly problem = signal<CodingProblem | null>(null);
    readonly language = signal('javascript');
    // Plain strings: ngModel writes back to them directly.
    code = '';
    starter = '';
    readonly busy = signal(false);
    readonly error = signal('');
    readonly rows = signal<RunRow[]>([]);
    readonly verdict = signal<{ kind: 'pass' | 'fail' | 'simulated'; title: string; detail: string } | null>(null);
    readonly attempts = signal<AttemptRow[]>([]);

    private drafts: Record<string, string> = {};

    ngOnInit(): void {
        this.api.codingProblems().subscribe({
            next: (res) => {
                this.problems.set(res.problems);
                this.languages.set(res.languages);
                const first = res.problems[0];
                if (first) this.selectProblem(first);
                this.loadAttempts();
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    loadAttempts(): void {
        this.api.codingAttempts().subscribe({
            next: (res) => this.attempts.set(res.attempts),
            error: () => this.attempts.set([]),
        });
    }

    selectProblem(problem: CodingProblem): void {
        this.problem.set(problem);
        this.rows.set([]);
        this.verdict.set(null);
        this.applyDraft();
    }

    setLanguage(id: string): void {
        const problem = this.problem();
        if (problem) this.drafts[this.draftKey(problem.id)] = this.code;
        this.language.set(id);
        this.rows.set([]);
        this.verdict.set(null);
        this.applyDraft();
    }

    private draftKey(problemId: string): string {
        return `${problemId}:${this.language()}`;
    }

    private applyDraft(): void {
        const problem = this.problem();
        if (!problem) return;
        const starter = problem.starterCode[this.language()] || '';
        this.starter = starter;
        this.code = this.drafts[this.draftKey(problem.id)] ?? starter;
    }

    resetCode(): void {
        const problem = this.problem();
        if (!problem) return;
        this.drafts[this.draftKey(problem.id)] = this.starter;
        this.code = this.starter;
        this.rows.set([]);
        this.verdict.set(null);
    }

    runsForReal(): boolean {
        return this.language() === 'javascript';
    }

    languageLabel(): string {
        return this.languages().find((l) => l.id === this.language())?.label || this.language();
    }

    languageName(id: string): string {
        return this.languages().find((l) => l.id === id)?.label || id;
    }

    async run(): Promise<void> {
        const problem = this.problem();
        if (!problem || this.busy()) return;
        this.busy.set(true);
        this.verdict.set(null);
        const rows: RunRow[] = [];
        if (this.runsForReal()) {
            for (const [i, sample] of problem.samples.entries()) {
                const result = await this.runJavascript(this.code, sample.input);
                const actual = this.describe(result);
                rows.push({
                    label: `Sample ${i + 1}`,
                    input: sample.input,
                    expected: sample.output,
                    actual,
                    state: this.sameOutput(actual, sample.output) ? 'pass' : 'fail',
                });
            }
            this.rows.set(rows);
            const passed = rows.filter((r) => r.state === 'pass').length;
            this.verdict.set(passed === rows.length
                ? { kind: 'pass', title: 'All samples match.', detail: `Your code ran in a sandboxed worker and matched all ${rows.length} sample outputs.` }
                : { kind: 'fail', title: `${passed} of ${rows.length} samples match.`, detail: 'Your code ran in a sandboxed worker. Compare your output with the expected output above.' });
        } else {
            // Nothing is executed for these languages. The expected outputs are
            // shown side by side and the row says so.
            for (const [i, sample] of problem.samples.entries()) {
                rows.push({
                    label: `Sample ${i + 1}`,
                    input: sample.input,
                    expected: sample.output,
                    actual: 'not executed in this build',
                    state: 'idle',
                });
            }
            this.rows.set(rows);
            this.verdict.set({
                kind: 'simulated',
                title: 'Simulated in this build.',
                detail: `${this.languageLabel()} cannot run in this app, so nothing was executed. The expected outputs are shown for comparison.`,
            });
        }
        this.busy.set(false);
    }

    async submit(): Promise<void> {
        const problem = this.problem();
        if (!problem || this.busy()) return;
        this.busy.set(true);
        const executed = this.runsForReal();
        if (executed) {
            const result = await this.runJavascript(this.code, problem.submitCase.input);
            const actual = this.describe(result);
            const passed = this.sameOutput(actual, problem.submitCase.output);
            this.verdict.set(passed
                ? { kind: 'pass', title: 'Passed the hidden case.', detail: 'Your code ran in a sandboxed worker and matched the expected output for the case that is not shown.' }
                : { kind: 'fail', title: 'Did not pass the hidden case.', detail: `Your code ran in a sandboxed worker. Output: ${actual || '(empty)'}` });
            this.api.submitCoding({
                problemId: problem.id, language: this.language(), code: this.code,
                verdict: passed ? 'passed' : 'failed', output: actual,
            }).subscribe({
                next: () => this.loadAttempts(),
                error: (err) => this.error.set(errorText(err)),
            });
        } else {
            // The build cannot run this language, so the attempt is recorded as
            // simulated rather than as a pass or a fail.
            this.verdict.set({
                kind: 'simulated',
                title: 'Recorded as simulated.',
                detail: `${this.languageLabel()} was not executed. Your submission is saved as a simulated attempt, and the expected output for the hidden case is "${problem.submitCase.output}".`,
            });
            this.api.submitCoding({
                problemId: problem.id, language: this.language(), code: this.code,
                verdict: 'simulated', output: '',
            }).subscribe({
                next: () => this.loadAttempts(),
                error: (err) => this.error.set(errorText(err)),
            });
        }
        this.busy.set(false);
    }

    private sameOutput(actual: string, expected: string): boolean {
        return actual.trim() === expected.trim();
    }

    private describe(result: RunResult): string {
        if (result.timedOut) return 'Time limit exceeded (3s).';
        if (result.error) return `Error: ${result.error}`;
        return result.output ?? '';
    }

    /**
     * Runs the student's code inside a throwaway web worker. The worker is built
     * from a blob whose source embeds the code as written, so no page globals are
     * reachable, and the worker is terminated at the time limit.
     */
    private runJavascript(code: string, input: string): Promise<RunResult> {
        return new Promise((resolve) => {
            let settled = false;
            let worker: Worker | null = null;
            const source =
                'self.onmessage = function (event) {\n' +
                '  var input = event.data;\n' +
                '  var result;\n' +
                '  try {\n' +
                '    result = (function () {\n' + code + '\n' +
                "      if (typeof solve !== 'function') throw new Error('Define a function named solve(input).');\n" +
                '      return solve(input);\n' +
                '    })();\n' +
                '  } catch (err) {\n' +
                "    self.postMessage({ error: String((err && err.message) || err) });\n" +
                '    return;\n' +
                '  }\n' +
                "  self.postMessage({ output: result === undefined || result === null ? '' : String(result) });\n" +
                '};\n';
            let runner: Worker;
            let release = () => { /* nothing to release */ };
            try {
                const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
                runner = new Worker(url);
                worker = runner;
                // Revoking the blob URL before the worker has loaded can make the load
                // fail, which surfaces as an empty error event. Keep it alive until the
                // run finishes.
                release = () => { try { URL.revokeObjectURL(url); } catch { /* already gone */ } };
            } catch {
                resolve({ error: 'The sandbox could not start in this browser.' });
                return;
            }
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                worker?.terminate();
                resolve({ timedOut: true });
            }, 3000);
            const finish = (result: RunResult) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                worker?.terminate();
                release();
                resolve(result);
            };
            runner.onmessage = (event) => {
                const data = (event.data || {}) as { output?: string; error?: string };
                finish({ output: data.output, error: data.error });
            };
            runner.onerror = (event) => finish({ error: event.message || 'The code could not be parsed or threw an error.' });
            runner.postMessage(input);
        });
    }
}
