import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, BulkStudentResult, CgpaQueueRow, errorText } from '../../core/api.service';
import { Student } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { SkeletonComponent } from '../../core/skeleton.component';
import { AvatarComponent } from '../../core/avatar.component';
import { AssetCacheService } from '../../core/asset-cache.service';

@Component({
    selector: 'app-tpo-students',
    imports: [SkeletonComponent, FormsModule, IconComponent, AvatarComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Students</h1>
                <p class="sub">Student records, marksheet verification, readiness and application counts for this college.</p>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="tabs" role="tablist" aria-label="Students views">
            <button type="button" class="tab" role="tab" [attr.aria-selected]="tab() === 'students'" [class.is-active]="tab() === 'students'" (click)="tab.set('students')">Students</button>
            <button type="button" class="tab" role="tab" [attr.aria-selected]="tab() === 'cgpa'" [class.is-active]="tab() === 'cgpa'" (click)="tab.set('cgpa')">
                Verification queue
                @if (queue().length) { <span class="chip warn" style="margin-left: 6px">{{ queue().length }} waiting</span> }
            </button>
            <button type="button" class="tab" role="tab" [attr.aria-selected]="tab() === 'add'" [class.is-active]="tab() === 'add'" (click)="tab.set('add')">Add students</button>
        </div>

        @if (tab() === 'cgpa') {
        <div class="card" style="margin-bottom: 14px">
            <div class="card-head">
                <div>
                    <h2>New student verification</h2>
                    <div class="card-title-note">Review each student's marksheet. Unverified students cannot apply to drives.</div>
                </div>
                <span class="right chip" [class.warn]="queue().length > 0">{{ queue().length }} waiting</span>
            </div>
            <div class="card-body flush">
                @if (queue().length) {
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>Student</th><th>Branch</th><th class="num">CGPA</th><th>Submitted</th><th>Marksheet</th><th>Decision</th></tr></thead>
                        <tbody>
                            @for (row of queue(); track row.id) {
                                <tr>
                                    <td>
                                        <div class="inline" style="gap: 8px; align-items: center">
                                            <app-avatar [name]="row.name || ''" [photo]="row.photoUrl" [size]="30" />
                                            <div>
                                                <div class="cell-strong">{{ row.name }}</div>
                                                <div class="cell-sub">{{ row.rollNo }} · {{ row.cgpaStatus === 'rejected' ? 'edit requested' : 'waiting for approval' }}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td class="cell-sub">{{ row.branch }}</td>
                                    <td class="num">{{ row.cgpa }}</td>
                                    <td class="cell-sub">{{ row.submittedAt ? row.submittedAt.slice(0, 10) : 'not submitted' }}</td>
                                    <td>
                                        @if (row.marksheet) {
                                            <a class="btn sm ghost" [href]="marksheetLink(row.id)" target="_blank" rel="noopener"><app-icon name="view"></app-icon>View {{ row.marksheet.filename }}</a>
                                        } @else { <span class="chip warn">Waiting for upload</span> }
                                    </td>
                                    <td>
                                        <div class="inline">
                                            <button type="button" class="btn sm" [disabled]="!row.marksheet" title="Student must upload a marksheet first" (click)="approve(row)"><app-icon name="check"></app-icon>Approve</button>
                                            <button type="button" class="btn sm ghost" (click)="startReject(row)"><app-icon name="edit"></app-icon>Request Edit</button>
                                        </div>
                                        @if (rejecting() === row.id) {
                                            <div class="inline" style="margin-top: 6px">
                                                <input class="input" style="min-width: 160px" placeholder="What should the student correct?" [(ngModel)]="rejectNote" [name]="'note-' + row.id" />
                                                <button type="button" class="btn sm danger" (click)="reject(row)">Send request</button>
                                            </div>
                                        }
                                    </td>
                                </tr>
                            }
                        </tbody>
                    </table></div>
                } @else {
                    <div class="empty">Nothing waiting. Every CGPA from this college is decided.</div>
                }
            </div>
        </div>

        }

        @if (tab() === 'students') {
        <div class="toolbar">
            <input class="input" style="min-width: 232px" placeholder="Search name or roll no." [ngModel]="query()" (ngModelChange)="query.set($event)" name="query" />
            <select class="select" [ngModel]="branch()" (ngModelChange)="branch.set($event)" name="branch">
                <option value="">All branches</option>
                @for (b of branches(); track b) { <option [value]="b">{{ b }}</option> }
            </select>
            <label class="checkline" style="margin: 0"><input type="checkbox" [ngModel]="verifiedOnly()" (ngModelChange)="verifiedOnly.set($event)" name="verifiedOnly" /> Verified badges only</label>
            <span class="spacer"></span>
            <span class="chip">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ filtered().length }} } students</span>
        </div>

        <div class="card">
            <div class="card-body flush">
                <div class="table-wrap students-table-wrap">
                    <table class="table table--students">
                        <colgroup>
                            <col style="width: 190px" /><col style="width: 76px" /><col style="width: 56px" /><col style="width: 90px" />
                            <col /><col style="width: 98px" /><col style="width: 52px" /><col style="width: 326px" />
                        </colgroup>
                        <thead>
                            <tr><th>Student</th><th>Branch</th><th class="num">CGPA</th><th class="num">Backlogs</th><th>Verified skills</th><th>Readiness</th><th class="num">Apps</th><th>Profile</th></tr>
                        </thead>
                        <tbody>
                            @for (s of filtered(); track s.id) {
                                <tr>
                                    <td>
                                        <div class="inline" style="gap: 8px; align-items: center">
                                            <app-avatar [name]="s.name || ''" [photo]="s.photoUrl" [size]="30" />
                                            <div>
                                                <div class="cell-strong">{{ s.name }}</div>
                                                <div class="cell-sub">
                                                    {{ s.rollNo }} ·
                                                    <button type="button" class="linkish email-link" (click)="openEmail(s)" [title]="s.email ? 'Change this email' : 'Add an email for this student'">{{ s.email || 'Add email' }}</button>
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td>{{ s.branch }}</td>
                                    <td class="num">{{ s.cgpa }}</td>
                                    <td class="num">{{ s.backlogs }}</td>
                                    <td>
                                        <div class="inline">
                                            @for (badge of s.skills.filter(verifiedFilter); track badge.id) {
                                                <span class="chip ok">{{ badge.skillName }}{{ badge.score ? ' ' + badge.score : '' }}</span>
                                            } @empty { <span class="cell-sub">None yet</span> }
                                        </div>
                                    </td>
                                    <td>
                                        <div class="inline inline--readiness">
                                            <div class="meter" [class.ok]="s.readiness.score >= 70" [class.warn]="s.readiness.score < 50" style="flex: 1"><span [style.width.%]="s.readiness.score"></span></div>
                                            <span class="tiny mono">{{ s.readiness.score }}</span>
                                        </div>
                                    </td>
                                    <td class="num">{{ s.applications }}</td>
                                    <td class="row-actions-cell">
                                        <div class="inline row-actions">
                                            <button type="button" class="btn sm ghost" (click)="toggleProfile(s)">
                                                <app-icon [name]="s.profileVerified ? 'checkcircle' : 'check'"></app-icon>{{ s.profileVerified ? 'Verified' : 'Verify' }}
                                            </button>
                                            <button type="button" class="btn sm ghost" (click)="makeTempPassword(s)" [disabled]="tempBusy() === s.id">
                                                <app-icon name="clock"></app-icon>{{ tempBusy() === s.id ? 'Making...' : 'Temp password' }}
                                            </button>
                                            <button type="button" class="btn sm ghost icon-only" (click)="openResume(s)" [disabled]="!s.resume"
                                                [title]="s.resume ? 'Open resume' : 'No resume uploaded'" [attr.aria-label]="s.resume ? 'Open resume' : 'No resume uploaded'">
                                                <app-icon name="view"></app-icon>
                                            </button>
                                        </div>
                                        <button type="button" class="btn sm ghost row-more" (click)="actionsFor.set(s)" aria-label="Student actions">
                                            <app-icon name="menu"></app-icon>
                                        </button>
                                    </td>
                                </tr>
                            } @empty {
                                <tr><td colspan="8">@if (loading()) { <app-skeleton kind="rows" [count]="5" /> } @else { <div class="empty">No student matches those filters.</div> }</td></tr>
                            }
                        </tbody>
                    </table>
                </div>
                <div class="s-cards">
                    @for (s of filtered(); track s.id) {
                        <div class="s-card">
                            <div class="s-card-top">
                                <app-avatar [name]="s.name || ''" [photo]="s.photoUrl" [size]="34" />
                                <div class="s-card-id">
                                    <div class="cell-strong">{{ s.name }}</div>
                                    <div class="cell-sub">
                                        {{ s.rollNo }} ·
                                        <button type="button" class="linkish email-link" (click)="openEmail(s)" [title]="s.email ? 'Change this email' : 'Add an email for this student'">{{ s.email || 'Add email' }}</button>
                                    </div>
                                </div>
                                <button type="button" class="btn sm ghost" (click)="actionsFor.set(s)" aria-label="Student actions"><app-icon name="menu"></app-icon></button>
                            </div>
                            <div class="s-card-grid">
                                <div><span class="s-k">Branch</span><span class="s-v">{{ s.branch }}</span></div>
                                <div><span class="s-k">CGPA</span><span class="s-v">{{ s.cgpa }}</span></div>
                                <div><span class="s-k">Backlogs</span><span class="s-v">{{ s.backlogs }}</span></div>
                                <div><span class="s-k">Apps</span><span class="s-v">{{ s.applications }}</span></div>
                            </div>
                            <div class="s-card-meter">
                                <span class="s-k">Readiness</span>
                                <div class="meter" [class.ok]="s.readiness.score >= 70" [class.warn]="s.readiness.score < 50"><span [style.width.%]="s.readiness.score"></span></div>
                                <span class="tiny mono">{{ s.readiness.score }}</span>
                            </div>
                            <div class="inline" style="flex-wrap: wrap">
                                @for (badge of s.skills.filter(verifiedFilter); track badge.id) {
                                    <span class="chip ok">{{ badge.skillName }}{{ badge.score ? ' ' + badge.score : '' }}</span>
                                } @empty { <span class="cell-sub">No verified skills yet</span> }
                            </div>
                        </div>
                    } @empty {
                        @if (loading()) { <app-skeleton kind="rows" [count]="4" /> } @else { <div class="empty">No student matches those filters.</div> }
                    }
                </div>
            </div>
        </div>
        }

        @if (actionsFor(); as a) {
            <button type="button" class="panel-scrim" aria-label="Close" (click)="actionsFor.set(null)"></button>
            <div class="card row-sheet" role="dialog" aria-label="Student actions">
                <div class="card-head">
                    <div>
                        <h2>{{ a.name }}</h2>
                        <div class="card-title-note">{{ a.rollNo }} · {{ a.email }}</div>
                    </div>
                    <button type="button" class="btn ghost sm" (click)="actionsFor.set(null)"><app-icon name="close"></app-icon></button>
                </div>
                <div class="card-body row-sheet-actions">
                    <button type="button" class="btn ghost" (click)="actionsFor.set(null); toggleProfile(a)">
                        <app-icon [name]="a.profileVerified ? 'checkcircle' : 'check'"></app-icon>{{ a.profileVerified ? 'Profile verified' : 'Verify profile' }}
                    </button>
                    <button type="button" class="btn ghost" (click)="actionsFor.set(null); makeTempPassword(a)">
                        <app-icon name="clock"></app-icon>Temp password
                    </button>
                    @if (a.resume) {
                        <button type="button" class="btn ghost" (click)="actionsFor.set(null); openResume(a)">
                            <app-icon name="view"></app-icon>Open resume
                        </button>
                    }
                </div>
            </div>
        }

        @if (emailFor(); as e) {
            <button type="button" class="panel-scrim" aria-label="Close" (click)="closeEmail()"></button>
            <div class="card email-card" role="dialog" aria-label="Student email">
                <div class="card-head">
                    <div>
                        <h2>{{ e.email ? 'Change email' : 'Add email' }}</h2>
                        <div class="card-title-note">{{ e.name }} · {{ e.rollNo }}</div>
                    </div>
                    <button type="button" class="btn ghost sm" (click)="closeEmail()"><app-icon name="close"></app-icon></button>
                </div>
                <div class="card-body">
                    <p class="tiny muted" style="margin-bottom: 12px">
                        Codes and password links go to this address. Without one, the student signs in with their roll number and a
                        temporary password from the placement cell.
                    </p>
                    <div class="field">
                        <label class="label" for="student-email">Email address</label>
                        <input id="student-email" class="input" name="studentEmail" type="email" [(ngModel)]="emailDraft" placeholder="student@college.edu" (keyup.enter)="saveEmail()" />
                    </div>
                    @if (emailError()) { <div class="notice bad" style="margin-bottom: 12px">{{ emailError() }}</div> }
                    <div class="inline" style="justify-content: flex-end; gap: 8px">
                        <button type="button" class="btn ghost" (click)="closeEmail()">Cancel</button>
                        <button type="button" class="btn" [disabled]="emailBusy()" (click)="saveEmail()">{{ emailBusy() ? 'Saving...' : 'Save email' }}</button>
                    </div>
                </div>
            </div>
        }

        @if (tempFor()) {
            <button type="button" class="panel-scrim" aria-label="Close" (click)="closeTemp()"></button>
            <div class="card temp-card" role="dialog" aria-label="Temporary password">
                <div class="card-head">
                    <div>
                        <h2>Temporary password</h2>
                        <div class="card-title-note">{{ tempFor()?.name }} · {{ tempFor()?.email }}</div>
                    </div>
                    <button type="button" class="btn ghost sm" (click)="closeTemp()"><app-icon name="close"></app-icon></button>
                </div>
                <div class="card-body">
                    @if (tempError()) { <div class="notice bad" style="margin-bottom: 12px">{{ tempError() }}</div> }
                    @if (tempResult(); as t) {
                        <p class="muted" style="margin: 0 0 10px">Read this to the student. It is shown once and cannot be looked up again.</p>
                        <div class="temp-pass">
                            <code>{{ t.password }}</code>
                            <button type="button" class="btn sm" (click)="copyTemp(t.password)">
                                <app-icon [name]="copied() ? 'check' : 'export'"></app-icon>{{ copied() ? 'Copied' : 'Copy' }}
                            </button>
                        </div>
                        <div class="temp-meta">
                            <span class="chip" [class.bad]="tempLeft() <= 0" [class.warn]="tempLeft() > 0 && tempLeft() <= 60">
                                {{ tempLeft() > 0 ? 'Dies in ' + tempClock() : 'Expired' }}
                            </span>
                            <span class="tiny muted">Works once. The student must set a new password straight after signing in.</span>
                        </div>
                    } @else {
                        <p class="muted" style="margin: 0">Making a password for this account...</p>
                    }
                </div>
            </div>
        }

        @if (tab() === 'add') {
        <div class="grid g2">
            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>Add one student</h2>
                        <div class="card-title-note">For a student who has not signed up. The CGPA you type counts as checked, so they can apply to drives straight away.</div>
                    </div>
                </div>
                <div class="card-body">
                    <div class="row">
                        <div class="field"><label class="label">Full name</label><input class="input" [(ngModel)]="fresh.name" name="aname" placeholder="Riya Shah" /></div>
                        <div class="field"><label class="label">Roll number</label><input class="input" [(ngModel)]="fresh.rollNo" name="aroll" placeholder="TIT2027042" /></div>
                    </div>
                    <div class="row">
                        <div class="field">
                            <label class="label">Branch</label>
                            <select class="select" [(ngModel)]="fresh.branch" name="abranch">
                                @for (b of formBranches; track b) { <option [value]="b">{{ b }}</option> }
                            </select>
                        </div>
                        <div class="field"><label class="label">Graduation year</label><input class="input" type="number" [(ngModel)]="fresh.gradYear" name="ayear" /></div>
                        <div class="field"><label class="label">CGPA</label><input class="input" type="number" step="0.1" [(ngModel)]="fresh.cgpa" name="acgpa" /></div>
                        <div class="field"><label class="label">Backlogs</label><input class="input" type="number" [(ngModel)]="fresh.backlogs" name="aback" /></div>
                    </div>
                    <div class="row">
                        <div class="field">
                            <label class="label">Email <span class="tiny muted">(optional)</span></label>
                            <input class="input" [(ngModel)]="fresh.email" name="aemail" placeholder="riya@tapi.edu" />
                            <p class="tiny muted" style="margin-top: 5px">The sign-in address for the student. Leave it blank if the student has none: they sign in with their roll number and a temporary password, and you can add the email here later.</p>
                        </div>
                        <div class="field">
                            <label class="label">Starting password <span class="tiny muted">(optional)</span></label>
                            <input class="input" [(ngModel)]="fresh.password" name="apass" placeholder="Leave empty to generate one" />
                        </div>
                    </div>
                    <button type="button" class="btn" [disabled]="adding()" (click)="addOne()">
                        <app-icon name="add"></app-icon>{{ adding() ? 'Adding...' : 'Add student' }}
                    </button>
                    @if (addedLine()) { <div class="notice ok" style="margin-top: 12px">{{ addedLine() }}</div> }
                </div>
            </div>

            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>Upload a CSV</h2>
                        <div class="card-title-note">One row per student. Every row is checked on its own, so one bad line does not stop the rest.</div>
                    </div>
                    <button type="button" class="btn ghost sm" (click)="downloadTemplate()"><app-icon name="download"></app-icon>Template</button>
                </div>
                <div class="card-body">
                    <input #csvInput type="file" accept=".csv,text/csv" hidden (change)="pickCsv($event)" />
                    <div class="inline">
                        <button type="button" class="btn" [disabled]="importing()" (click)="csvInput.click()">
                            <app-icon name="upload"></app-icon>{{ importing() ? 'Importing...' : 'Choose CSV file' }}
                        </button>
                        @if (fileName()) { <span class="chip">{{ fileName() }}</span> }
                    </div>
                    <p class="tiny muted" style="margin-top: 8px">
                        Columns: name, rollNo, branch, gradYear, cgpa, backlogs, email, password (optional). Up to 500 rows.
                    </p>
                    @if (importSummary()) {
                        <div class="notice" [class.ok]="!failedRows()" [class.warn]="failedRows() > 0 && failedRows() < results().length" [class.bad]="results().length > 0 && failedRows() === results().length" style="margin-top: 12px">{{ importSummary() }}</div>
                    }
                    @if (results().length) {
                        <div class="table-wrap" style="margin-top: 12px"><table class="table">
                            <thead><tr><th class="num">Line</th><th>Roll no</th><th>Name</th><th>Result</th></tr></thead>
                            <tbody>
                                @for (row of results(); track row.line) {
                                    <tr>
                                        <td class="num">{{ row.line }}</td>
                                        <td class="mono">{{ row.rollNo }}</td>
                                        <td>{{ row.name }}</td>
                                        <td>
                                            @if (row.ok) { <span class="chip ok">Added</span> }
                                            @else { <span class="tiny" style="color: var(--cpp-bad)">{{ row.error }}</span> }
                                        </td>
                                    </tr>
                                }
                            </tbody>
                        </table></div>
                    }
                </div>
            </div>
        </div>
        }
    `,
})
export class TpoStudentsComponent implements OnInit {
    resumeLink(studentId: string): string { return this.api.resumeLink(studentId); }

    /** Cache first: a resume the TPO already opened today does not come down again. */
    async openResume(s: Student): Promise<void> {
        const href = await this.cache.resumeUrl(s.id, s.resume?.uploadedAt || '');
        window.open(href || this.api.resumeLink(s.id), '_blank', 'noopener');
    }
    marksheetLink(studentId: string): string { return this.api.marksheetLink(studentId); }

    private readonly api = inject(ApiService);
    private readonly cache = inject(AssetCacheService);

    // ---------------------------------------------------------- the college adds its own students
    readonly formBranches = ['CSE', 'IT', 'ECE', 'MECH', 'CIVIL', 'DESIGN', 'BCOM', 'BBA'];
    fresh = { name: '', rollNo: '', branch: 'CSE', gradYear: 2027, cgpa: 7.5, backlogs: 0, email: '', password: '' };
    readonly adding = signal(false);
    // A college can hand one student a five-minute password from their row.
    readonly actionsFor = signal<Student | null>(null);
    readonly emailFor = signal<Student | null>(null);
    readonly emailBusy = signal(false);
    readonly emailError = signal('');
    emailDraft = '';
    readonly tempFor = signal<Student | null>(null);
    readonly tempResult = signal<{ id: string; password: string; expiresAt: string; expiresInSeconds: number; studentName: string; studentEmail: string; note: string } | null>(null);
    readonly tempBusy = signal<string | null>(null);
    readonly tempError = signal('');
    readonly tempLeft = signal(0);
    readonly copied = signal(false);
    private tempTimer: ReturnType<typeof setInterval> | null = null;
    readonly addedLine = signal('');
    readonly importing = signal(false);
    readonly fileName = signal('');
    readonly results = signal<BulkStudentResult[]>([]);
    readonly importSummary = signal('');
    readonly failedRows = computed(() => this.results().filter((r) => !r.ok).length);

    addOne(): void {
        this.error.set('');
        this.addedLine.set('');
        this.adding.set(true);
        this.api.addStudent({ ...this.fresh }).subscribe({
            next: (res) => {
                this.adding.set(false);
                this.addedLine.set(`${res.message} Starting password: ${res.tempPassword}`);
                this.students.set([res.student, ...this.students()]);
                this.fresh = { name: '', rollNo: '', branch: 'CSE', gradYear: 2027, cgpa: 7.5, backlogs: 0, email: '', password: '' };
            },
            error: (err) => { this.adding.set(false); this.error.set(errorText(err)); },
        });
    }

    /** The file the college can fill in: one header row and one example row. */
    downloadTemplate(): void {
        const csv = [
            'name,rollNo,branch,gradYear,cgpa,backlogs,email,password',
            'Riya Shah,TIT2027042,CSE,2027,7.8,0,riya.shah@tapi.edu,',
        ].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'students-template.csv';
        link.click();
        URL.revokeObjectURL(url);
    }

    pickCsv(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        this.error.set('');
        this.importSummary.set('');
        this.results.set([]);
        this.fileName.set(file.name);
        const reader = new FileReader();
        reader.onload = () => this.importText(String(reader.result || ''));
        reader.readAsText(file);
        input.value = '';
    }

    /** Reads the CSV here and posts rows, so the server answers line by line. */
    private importText(text: string): void {
        const rows = this.parseCsv(text);
        if (!rows.length) { this.error.set('That file has no rows. Use the template as a starting point.'); return; }
        this.importing.set(true);
        this.api.bulkStudents(rows).subscribe({
            next: (res) => {
                this.importing.set(false);
                this.results.set(res.results);
                this.importSummary.set(`${res.added} student${res.added === 1 ? '' : 's'} added, ${res.failed} refused.${res.failed ? ' Each refused line says why.' : ''}`);
                this.api.students().subscribe({ next: (r) => this.students.set(r.students), error: () => undefined });
                this.loadQueue();
            },
            error: (err) => { this.importing.set(false); this.error.set(errorText(err)); },
        });
    }

    /** A small CSV reader: quoted fields, a header row, and the column names it expects. */
    private parseCsv(text: string): Record<string, string>[] {
        const clean = text.replace(/\r/g, '').split('\n').filter((line) => line.trim() !== '');
        if (!clean.length) return [];
        const split = (line: string): string[] => {
            const out: string[] = [];
            let value = '';
            let quoted = false;
            for (let i = 0; i < line.length; i += 1) {
                const ch = line[i];
                if (quoted) {
                    if (ch === '"' && line[i + 1] === '"') { value += '"'; i += 1; }
                    else if (ch === '"') quoted = false;
                    else value += ch;
                } else if (ch === '"') quoted = true;
                else if (ch === ',') { out.push(value.trim()); value = ''; }
                else value += ch;
            }
            out.push(value.trim());
            return out;
        };
        // Header names arrive in whatever case and spacing the college typed, so each one
        // is mapped onto the field the server reads.
        const FIELDS: Record<string, string> = {
            name: 'name', studentname: 'name', fullname: 'name',
            rollno: 'rollNo', roll: 'rollNo', rollnumber: 'rollNo', enrollmentno: 'rollNo',
            branch: 'branch', department: 'branch', dept: 'branch',
            gradyear: 'gradYear', year: 'gradYear', graduationyear: 'gradYear', passingyear: 'gradYear',
            cgpa: 'cgpa', backlogs: 'backlogs', activebacklogs: 'backlogs',
            email: 'email', mail: 'email', password: 'password', pass: 'password',
        };
        const header = split(clean[0]).map((h) => FIELDS[h.toLowerCase().replace(/[^a-z]/g, '')] || '');
        return clean.slice(1).map((line) => {
            const cells = split(line);
            const row: Record<string, string> = {};
            header.forEach((key, i) => { if (key) row[key] = cells[i] ?? ''; });
            return row;
        });
    }

    readonly students = signal<Student[]>([]);
    readonly queue = signal<CgpaQueueRow[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly rejecting = signal<string | null>(null);
    readonly tab = signal<'students' | 'cgpa' | 'add'>('students');
    rejectNote = '';
    // Signals, not plain fields: `filtered` is a computed, so a plain property it
    // reads never invalidates it and the list would ignore what was typed.
    readonly query = signal('');
    readonly branch = signal('');
    readonly verifiedOnly = signal(false);

    readonly branches = computed(() => [...new Set(this.students().map((s) => s.branch))].sort());
    readonly filtered = computed(() => {
        const q = this.query().trim().toLowerCase();
        return this.students().filter((s) => {
            const matchQ = !q || s.name.toLowerCase().includes(q) || s.rollNo.toLowerCase().includes(q);
            const matchB = !this.branch() || s.branch === this.branch();
            const matchV = !this.verifiedOnly() || s.skills.some((b) => b.badgeStatus === 'verified');
            return matchQ && matchB && matchV;
        });
    });
    readonly verifiedFilter = (b: { badgeStatus: string }) => b.badgeStatus === 'verified';
    readonly loading = signal(true);

    ngOnInit(): void {
        this.api.students().subscribe({ next: (res) => { this.students.set(res.students); this.loading.set(false); }, error: (err) => { this.loading.set(false); this.error.set(errorText(err)); } });
        this.loadQueue();
    }

    private loadQueue(): void {
        this.api.cgpaQueue().subscribe({ next: (res) => this.queue.set(res.pending), error: (err) => this.error.set(errorText(err)) });
    }

    approve(row: CgpaQueueRow): void {
        this.decide(row, 'approved');
    }

    startReject(row: CgpaQueueRow): void {
        this.rejecting.set(this.rejecting() === row.id ? null : row.id);
        this.rejectNote = '';
    }

    reject(row: CgpaQueueRow): void {
        if (!this.rejectNote.trim()) { this.error.set('Say why the CGPA was rejected so the student can fix it.'); return; }
        this.decide(row, 'rejected', this.rejectNote.trim());
    }

    private decide(row: CgpaQueueRow, status: 'approved' | 'rejected', note?: string): void {
        this.error.set('');
        this.api.decideCgpa(row.id, status, note).subscribe({
            next: (res) => {
                this.message.set(`${res.student.name}'s CGPA was ${status}.`);
                this.rejecting.set(null);
                this.rejectNote = '';
                this.queue.set(this.queue().filter((r) => r.id !== row.id));
                this.students.set(this.students().map((s) => (s.id === row.id ? { ...s, cgpaStatus: status } : s)));
                setTimeout(() => this.message.set(''), 3000);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    toggleProfile(s: Student): void {
        this.api.verifyStudent(s.id, !s.profileVerified).subscribe({
            next: (res) => this.students.set(this.students().map((row) => (row.id === s.id ? res.student : row))),
            error: (err) => this.error.set(errorText(err)),
        });
    }
    /** The college adds or changes the address a student's codes go to. */
    openEmail(s: Student): void {
        this.emailFor.set(s);
        this.emailDraft = s.email || '';
        this.emailError.set('');
    }

    closeEmail(): void {
        this.emailFor.set(null);
        this.emailDraft = '';
        this.emailError.set('');
    }

    saveEmail(): void {
        const student = this.emailFor();
        if (!student) return;
        const email = this.emailDraft.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            this.emailError.set('Enter a valid email address, like riya@tapi.edu.');
            return;
        }
        this.emailBusy.set(true);
        this.emailError.set('');
        this.api.setStudentEmail(student.id, email).subscribe({
            next: (res) => {
                this.emailBusy.set(false);
                this.students.set(this.students().map((row) => (row.id === student.id ? res.student : row)));
                this.closeEmail();
                this.message.set(res.message || 'Email saved.');
                setTimeout(() => this.message.set(''), 4000);
            },
            error: (err) => { this.emailBusy.set(false); this.emailError.set(errorText(err)); },
        });
    }

    /** Generates the five-minute password and starts its countdown. */
    makeTempPassword(student: Student): void {
        this.tempFor.set(student);
        this.tempResult.set(null);
        this.tempError.set('');
        this.copied.set(false);
        this.tempBusy.set(student.id);
        this.api.tempPassword(student.id).subscribe({
            next: (res) => {
                this.tempBusy.set(null);
                this.tempResult.set(res);
                this.startCountdown(res.expiresAt);
            },
            error: (err) => { this.tempBusy.set(null); this.tempError.set(errorText(err)); },
        });
    }

    closeTemp(): void {
        this.tempFor.set(null);
        this.tempResult.set(null);
        this.tempError.set('');
        if (this.tempTimer) { clearInterval(this.tempTimer); this.tempTimer = null; }
    }

    tempClock(): string {
        const left = Math.max(0, this.tempLeft());
        const m = Math.floor(left / 60);
        const s = left % 60;
        return `${m}:${String(s).padStart(2, '0')}`;
    }

    copyTemp(text: string): void {
        navigator.clipboard?.writeText(text).then(() => {
            this.copied.set(true);
            setTimeout(() => this.copied.set(false), 1800);
        }).catch(() => undefined);
    }

    private startCountdown(expiresAt: string): void {
        if (this.tempTimer) clearInterval(this.tempTimer);
        const end = new Date(expiresAt).getTime();
        const tick = () => this.tempLeft.set(Math.max(0, Math.round((end - Date.now()) / 1000)));
        tick();
        this.tempTimer = setInterval(tick, 1000);
    }

}
