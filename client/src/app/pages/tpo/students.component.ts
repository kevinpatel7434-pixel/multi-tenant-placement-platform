import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, CgpaQueueRow, errorText } from '../../core/api.service';
import { Student } from '../../core/models';
import { IconComponent } from '../../core/icon.component';

@Component({
    selector: 'app-tpo-students',
    imports: [FormsModule, IconComponent],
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
                                        <div class="cell-strong">{{ row.name }}</div>
                                        <div class="cell-sub">{{ row.rollNo }} · {{ row.cgpaStatus === 'rejected' ? 'edit requested' : 'waiting for approval' }}</div>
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
            <input class="input" placeholder="Search name or roll number" [ngModel]="query()" (ngModelChange)="query.set($event)" name="query" />
            <select class="select" [ngModel]="branch()" (ngModelChange)="branch.set($event)" name="branch">
                <option value="">All branches</option>
                @for (b of branches(); track b) { <option [value]="b">{{ b }}</option> }
            </select>
            <label class="checkline" style="margin: 0"><input type="checkbox" [ngModel]="verifiedOnly()" (ngModelChange)="verifiedOnly.set($event)" name="verifiedOnly" /> Verified badges only</label>
            <span class="spacer"></span>
            <span class="chip">{{ filtered().length }} students</span>
        </div>

        <div class="card">
            <div class="card-body flush">
                <div class="table-wrap">
                    <table class="table table--students">
                        <thead>
                            <tr><th>Student</th><th>Branch</th><th class="num">CGPA</th><th class="num">Backlogs</th><th>Verified skills</th><th>Readiness</th><th class="num">Apps</th><th>Profile</th></tr>
                        </thead>
                        <tbody>
                            @for (s of filtered(); track s.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ s.name }}</div>
                                        <div class="cell-sub">{{ s.rollNo }} · {{ s.email }}</div>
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
                                    <td>
                                        <div class="inline">
                                            <button type="button" class="btn sm ghost" (click)="toggleProfile(s)">
                                                <app-icon [name]="s.profileVerified ? 'checkcircle' : 'check'"></app-icon>{{ s.profileVerified ? 'Verified' : 'Verify' }}
                                            </button>
                                            @if (s.resume) {
                                                <a class="btn sm ghost" [href]="resumeLink(s.id)" target="_blank" rel="noopener"><app-icon name="view"></app-icon>Resume</a>
                                            } @else {
                                                <span class="cell-sub">No resume</span>
                                            }
                                        </div>
                                    </td>
                                </tr>
                            } @empty {
                                <tr><td colspan="8"><div class="empty">No student matches those filters.</div></td></tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
        }
    `,
})
export class TpoStudentsComponent implements OnInit {
    resumeLink(studentId: string): string { return this.api.resumeLink(studentId); }
    marksheetLink(studentId: string): string { return this.api.marksheetLink(studentId); }

    private readonly api = inject(ApiService);
    readonly students = signal<Student[]>([]);
    readonly queue = signal<CgpaQueueRow[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly rejecting = signal<string | null>(null);
    readonly tab = signal<'students' | 'cgpa'>('students');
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

    ngOnInit(): void {
        this.api.students().subscribe({ next: (res) => this.students.set(res.students), error: (err) => this.error.set(errorText(err)) });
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
}
