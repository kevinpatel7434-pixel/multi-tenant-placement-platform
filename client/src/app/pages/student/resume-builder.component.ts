import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { jsPDF } from 'jspdf';
import { ApiService, errorText } from '../../core/api.service';
import { Student } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { AssetCacheService } from '../../core/asset-cache.service';

interface ProjectRow { title: string; tech: string; bullets: string }
interface InternshipRow { company: string; role: string; dates: string; bullets: string }

/**
 * ATS resume builder. The form on the left drives a single-column preview on the
 * right, and both the preview and the PDF keep the same order and plain headings:
 * no tables, no columns, no icons, so a parser reads it top to bottom.
 */
type EducationRow = {
    degree: string; field: string; institute: string;
    startYear: string; endYear: string; pursuing: boolean; grade: string;
};

const blankEducation = (): EducationRow => ({ degree: '', field: '', institute: '', startYear: '', endYear: '', pursuing: false, grade: '' });

@Component({
    selector: 'app-student-resume-builder',
    imports: [FormsModule, IconComponent, DatePipe],
    template: `
        <div class="page-head">
            <div>
                <h1>Resume builder</h1>
                <p class="sub">A plain, single-column resume an ATS can read. It updates as you type.</p>
            </div>
            @if (!loading() && student() && !student()?.resume) {
                <div class="page-actions">
                    <button type="button" class="btn ghost" (click)="downloadPdf()"><app-icon name="download"></app-icon>Download PDF</button>
                    <button type="button" class="btn" [disabled]="busy()" (click)="saveAsResume()">
                        <app-icon name="save"></app-icon>{{ busy() ? 'Saving...' : 'Save as my resume' }}
                    </button>
                </div>
            }
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (saved()) { <div class="notice ok" style="margin-bottom: 14px">{{ saved() }}</div> }

        @if (loading()) {
            <div class="card"><div class="card-body muted">Loading your saved resume...</div></div>
        } @else {
            @if (student(); as s) {
                @if (s.resume; as resume) {
                    <div class="card">
                        <div class="card-head">
                            <div>
                                <h2>Saved resume</h2>
                                <div class="tiny muted">Resume Builder is view-only until you delete this resume.</div>
                            </div>
                            <span class="right chip">View only</span>
                        </div>
                        <div class="card-body stack">
                            <div>
                                <strong>{{ resume.filename }}</strong>
                                <div class="tiny muted">{{ sizeKb(resume.bytes) }} KB · Uploaded {{ resume.uploadedAt | date:'mediumDate' }}</div>
                            </div>
                            <div class="page-actions">
                                <a class="btn" [href]="resumeHref()" target="_blank" rel="noopener"><app-icon name="view"></app-icon>View resume</a>
                                <button type="button" class="btn danger" [disabled]="busy()" (click)="deleteResume()">
                                    <app-icon name="delete"></app-icon>{{ busy() ? 'Deleting...' : 'Delete resume to edit' }}
                                </button>
                            </div>
                            <p class="tiny muted">Deleting the saved resume unlocks the builder so you can create a new one.</p>
                        </div>
                    </div>
                } @else {
        <div class="resume-builder">
            <div class="stack">
                <div class="card">
                    <div class="card-head"><h2>Who you are</h2></div>
                    <div class="card-body">
                        <div class="field"><label class="label">Full name</label><input class="input" [(ngModel)]="form.name" name="name" /></div>
                        <div class="pair">
                            <div class="field"><label class="label">Email</label><input class="input" [(ngModel)]="form.email" name="email" /></div>
                            <div class="field"><label class="label">Phone</label><input class="input" [(ngModel)]="form.phone" name="phone" /></div>
                        </div>
                        <div class="field"><label class="label">Headline</label><input class="input" [(ngModel)]="form.headline" name="headline" placeholder="Backend and data engineering intern" /></div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>Education</h2>
                            <div class="card-title-note">Every degree, in this order: bachelor's, master's, PhD. The resume prints them all.</div>
                        </div>
                        <span class="right"><button type="button" class="btn sm ghost" (click)="addEducation()"><app-icon name="add"></app-icon>Add education</button></span>
                    </div>
                    <div class="card-body stack">
                        @for (row of form.education; track $index; let i = $index; let first = $first; let last = $last) {
                            <div class="stack" style="border-top: 1px solid var(--cpp-line); padding-top: 10px">
                                <div class="inline" style="align-items: center; gap: 6px">
                                    <span class="chip">{{ i + 1 }}</span>
                                    <span class="tiny muted">{{ row.degree || 'New education entry' }}</span>
                                    <span class="spacer"></span>
                                    <button type="button" class="btn sm ghost" (click)="moveEducation(i, -1)" [disabled]="first" title="Move up" aria-label="Move up"><app-icon name="arrowup"></app-icon></button>
                                    <button type="button" class="btn sm ghost" (click)="moveEducation(i, 1)" [disabled]="last" title="Move down" aria-label="Move down"><app-icon name="arrowdown"></app-icon></button>
                                    <button type="button" class="btn sm ghost" (click)="removeEducation(i)" [disabled]="form.education.length === 1" title="Remove" aria-label="Remove this education"><app-icon name="close"></app-icon></button>
                                </div>
                                <div class="pair">
                                    <div class="field"><label class="label">Degree</label><input class="input" [(ngModel)]="row.degree" [name]="'ed' + i" placeholder="B.Tech" /></div>
                                    <div class="field"><label class="label">Field / specialisation</label><input class="input" [(ngModel)]="row.field" [name]="'ef' + i" placeholder="Computer Engineering" /></div>
                                </div>
                                <div class="field"><label class="label">Institute</label><input class="input" [(ngModel)]="row.institute" [name]="'ei' + i" placeholder="Tapi Institute of Technology" /></div>
                                <div class="pair">
                                    <div class="field"><label class="label">Start year</label><input class="input" [(ngModel)]="row.startYear" [name]="'es' + i" placeholder="2023" /></div>
                                    <div class="field">
                                        <label class="label">End year</label>
                                        <input class="input" [(ngModel)]="row.endYear" [name]="'ee' + i" [disabled]="row.pursuing" placeholder="2027" />
                                        <label class="tiny" style="display: flex; align-items: center; gap: 6px; margin-top: 6px; font-weight: 400">
                                            <input type="checkbox" [(ngModel)]="row.pursuing" [name]="'ep' + i" /> Still pursuing
                                        </label>
                                    </div>
                                </div>
                                <div class="field"><label class="label">Grade / CGPA</label><input class="input" [(ngModel)]="row.grade" [name]="'eg' + i" placeholder="CGPA 8.4 / 10" /></div>
                            </div>
                        }
                    </div>
                </div>

                <div class="card">
                    <div class="card-head"><h2>Skills</h2></div>
                    <div class="card-body">
                        <div class="field">
                            <label class="label">Skills, comma separated</label>
                            <input class="input" [(ngModel)]="form.skills" name="skills" placeholder="Python, SQL, React, Data Structures" />
                            <div class="tiny muted" style="margin-top: 4px">Prefilled from your verified badges. Anything you add here is your own claim.</div>
                        </div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-head">
                        <h2>Projects</h2>
                        <span class="right"><button type="button" class="btn sm ghost" (click)="addProject()"><app-icon name="add"></app-icon>Add</button></span>
                    </div>
                    <div class="card-body stack">
                        @for (row of form.projects; track $index; let i = $index) {
                            <div class="stack" style="border-top: 1px solid var(--cpp-line); padding-top: 10px">
                                <div class="pair">
                                    <div class="field"><label class="label">Title</label><input class="input" [(ngModel)]="row.title" [name]="'pt' + i" placeholder="Placement analytics dashboard" /></div>
                                    <div class="field"><label class="label">Tech</label><input class="input" [(ngModel)]="row.tech" [name]="'ptech' + i" placeholder="React, Node.js, Postgres" /></div>
                                </div>
                                <div class="field">
                                    <label class="label">Bullets, one per line</label>
                                    <textarea class="input" rows="3" [(ngModel)]="row.bullets" [name]="'pb' + i" placeholder="Built the eligibility checker used by 900 students"></textarea>
                                </div>
                                <button type="button" class="btn sm ghost" (click)="removeProject(i)"><app-icon name="close"></app-icon>Remove</button>
                            </div>
                        }
                    </div>
                </div>

                <div class="card">
                    <div class="card-head">
                        <h2>Internships</h2>
                        <span class="right"><button type="button" class="btn sm ghost" (click)="addInternship()"><app-icon name="add"></app-icon>Add</button></span>
                    </div>
                    <div class="card-body stack">
                        @for (row of form.internships; track $index; let i = $index) {
                            <div class="stack" style="border-top: 1px solid var(--cpp-line); padding-top: 10px">
                                <div class="pair">
                                    <div class="field"><label class="label">Company</label><input class="input" [(ngModel)]="row.company" [name]="'ic' + i" /></div>
                                    <div class="field"><label class="label">Role</label><input class="input" [(ngModel)]="row.role" [name]="'ir' + i" /></div>
                                </div>
                                <div class="field"><label class="label">Dates</label><input class="input" [(ngModel)]="row.dates" [name]="'id' + i" placeholder="May 2026 - Jul 2026" /></div>
                                <div class="field">
                                    <label class="label">Bullets, one per line</label>
                                    <textarea class="input" rows="3" [(ngModel)]="row.bullets" [name]="'ib' + i"></textarea>
                                </div>
                                <button type="button" class="btn sm ghost" (click)="removeInternship(i)"><app-icon name="close"></app-icon>Remove</button>
                            </div>
                        }
                    </div>
                </div>
            </div>

            <div class="resume-preview-wrap">
                <div class="card">
                    <div class="card-head"><h2>Preview</h2><span class="right chip">A4 · single column</span></div>
                    <div class="card-body">
                        <div class="resume-sheet">
                            <h1>{{ form.name || 'Student' }}</h1>
                            <div class="resume-contact">{{ contactLine() }}</div>

                            <h2>Education</h2>
                            @for (row of form.education; track $index) {
                                @if (row.degree || row.institute) {
                                    <div class="resume-line"><strong>{{ degreeLine(row) }}</strong></div>
                                    <div class="resume-line">{{ educationDetails(row) }}</div>
                                }
                            }

                            <h2>Skills</h2>
                            <div class="resume-line">{{ form.skills }}</div>

                            <h2>Projects</h2>
                            @for (row of form.projects; track $index) {
                                @if (row.title || row.bullets) {
                                    <div class="resume-line"><strong>{{ row.title }}{{ row.tech ? ' — ' + row.tech : '' }}</strong></div>
                                    <ul>
                                        @for (b of bullets(row.bullets); track $index) { <li>{{ b }}</li> }
                                    </ul>
                                }
                            }

                            <h2>Internships</h2>
                            @for (row of form.internships; track $index) {
                                @if (row.company || row.bullets) {
                                    <div class="resume-line"><strong>{{ row.role || 'Intern' }}{{ row.company ? ' — ' + row.company : '' }}{{ row.dates ? ' (' + row.dates + ')' : '' }}</strong></div>
                                    <ul>
                                        @for (b of bullets(row.bullets); track $index) { <li>{{ b }}</li> }
                                    </ul>
                                }
                            }
                        </div>
                    </div>
                </div>
            </div>
        </div>
                }
            }
        }
    `,
})
export class StudentResumeBuilderComponent implements OnInit {
    private readonly api = inject(ApiService);
    private readonly cache = inject(AssetCacheService);
    readonly student = signal<Student | null>(null);
    readonly loading = signal(true);
    readonly error = signal('');
    readonly saved = signal('');
    readonly busy = signal(false);

    form = {
        name: '', email: '', phone: '', headline: '',
        // One row per degree. A master's or a PhD is a second and third row, and the
        // preview and the PDF print them in this order.
        education: [blankEducation()] as EducationRow[],
        skills: '',
        projects: [{ title: '', tech: '', bullets: '' }] as ProjectRow[],
        internships: [{ company: '', role: '', dates: '', bullets: '' }] as InternshipRow[],
    };

    /** Headline, email and phone on one line, skipping the empty ones. */
    contactLine(): string {
        return [this.form.headline, this.form.email, this.form.phone].filter((value) => !!value).join(' · ');
    }

    /** "B.Tech, Computer Engineering": the degree and the field it was in. */
    degreeLine(row: EducationRow): string {
        return [row.degree, row.field].filter(Boolean).join(', ');
    }

    /** The years, then the institute, then the grade, skipping whatever is empty. */
    educationDetails(row: EducationRow): string {
        const years = row.startYear && row.pursuing ? `${row.startYear} - pursuing`
            : row.startYear && row.endYear ? `${row.startYear} - ${row.endYear}`
            : row.pursuing ? 'Pursuing'
            : row.endYear || '';
        return [years, row.institute, row.grade].filter(Boolean).join(' · ');
    }

    addEducation(): void { this.form.education = [...this.form.education, blankEducation()]; }
    removeEducation(i: number): void {
        if (this.form.education.length === 1) return;
        this.form.education = this.form.education.filter((_, n) => n !== i);
    }
    /** Moves one entry one place up or down; the resume prints them in list order. */
    moveEducation(i: number, delta: number): void {
        const to = i + delta;
        if (to < 0 || to >= this.form.education.length) return;
        const rows = [...this.form.education];
        const [row] = rows.splice(i, 1);
        rows.splice(to, 0, row);
        this.form.education = rows;
    }

    ngOnInit(): void {
        this.api.myProfile().subscribe({
            next: (res) => {
                const s = res.student;
                this.student.set(s);
                this.loading.set(false);
                this.form.name = s.name || '';
                this.form.email = s.email || '';
                this.form.phone = s.phone || '';
                this.form.headline = s.headline || '';
                // The first row is the student's own degree, so the empty state is
                // already filled with what the college knows.
                this.form.education = [{
                    degree: s.branch ? 'B.Tech' : '',
                    field: s.branch || '',
                    institute: '',
                    startYear: s.gradYear ? String(s.gradYear - 4) : '',
                    endYear: s.gradYear ? String(s.gradYear) : '',
                    pursuing: false,
                    grade: s.cgpa != null ? `CGPA ${s.cgpa}` : '',
                }];
                this.form.skills = (s.skills || []).filter((b) => b.badgeStatus === 'verified').map((b) => b.skillName || '').filter(Boolean).join(', ');
                this.api.publicTenants().subscribe({
                    next: (res2) => {
                        const mine = res2.tenants.find((t) => t.id === s.tenantId);
                        if (mine) this.form.education[0].institute = mine.name;
                    },
                });
            },
            error: (err) => {
                this.loading.set(false);
                this.error.set(errorText(err));
            },
        });
    }

    bullets(text: string): string[] { return (text || '').split('\n').map((l) => l.trim()).filter(Boolean); }
    sizeKb(bytes: number): number { return Math.max(1, Math.round(bytes / 1024)); }
    resumeHref(): string {
        const s = this.student();
        return s ? this.api.resumeLink(s.id) : '';
    }

    addProject(): void { this.form.projects = [...this.form.projects, { title: '', tech: '', bullets: '' }]; }
    removeProject(i: number): void { this.form.projects = this.form.projects.filter((_, n) => n !== i); }
    addInternship(): void { this.form.internships = [...this.form.internships, { company: '', role: '', dates: '', bullets: '' }]; }
    removeInternship(i: number): void { this.form.internships = this.form.internships.filter((_, n) => n !== i); }

    fileName(): string {
        const slug = (this.form.name || 'student').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        return `${slug || 'student'}-resume.pdf`;
    }

    downloadPdf(): void {
        this.error.set('');
        try { this.buildPdf().save(this.fileName()); }
        catch (err) { this.error.set('The PDF could not be built in this browser.'); }
    }

    /** Generate the same PDF the preview shows and upload it as the student's resume. */
    saveAsResume(): void {
        this.error.set('');
        this.saved.set('');
        this.busy.set(true);
        let file: File;
        try {
            const blob = this.buildPdf().output('blob');
            file = new File([blob], this.fileName(), { type: 'application/pdf' });
        } catch (err) {
            this.busy.set(false);
            this.error.set('The PDF could not be built in this browser.');
            return;
        }
        this.api.uploadResume(file).subscribe({
            next: async (res) => {
                // The new PDF replaces the old one on this device in the same step, so
                // the previous version can never be opened from the cache afterwards.
                const stamp = res.student?.resume?.uploadedAt || '';
                if (res.student?.id) await this.cache.putNow('resume', `${res.student.id}@${stamp}`, file, 'application/pdf');
                this.student.set(res.student);
                this.busy.set(false);
                this.saved.set('Resume saved. It is now view-only here; delete it to unlock the builder again.');
            },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }

    deleteResume(): void {
        this.error.set('');
        this.saved.set('');
        this.busy.set(true);
        this.api.deleteResume().subscribe({
            next: async (res) => {
                if (res.student?.id) await this.cache.dropOwner('resume', res.student.id);
                this.student.set(res.student);
                this.busy.set(false);
                this.saved.set('Resume deleted. You can now edit and build a new resume.');
            },
            error: (err) => {
                this.busy.set(false);
                this.error.set(errorText(err));
            },
        });
    }

    /** A4 pages in the same plain, single-column order as the live preview. */
    private buildPdf(): jsPDF {
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        const margin = 48;
        const width = doc.internal.pageSize.getWidth() - margin * 2;
        const bottom = doc.internal.pageSize.getHeight() - margin;
        const top = 56;
        let y = top;
        const addPage = (): void => {
            doc.addPage();
            y = top;
        };
        const write = (text: string, size: number, bold = false, gap = 3): void => {
            if (!text) return;
            const font = bold ? 'bold' : 'normal';
            doc.setFont('helvetica', font);
            doc.setFontSize(size);
            for (const line of doc.splitTextToSize(text, width) as string[]) {
                if (y + size > bottom) addPage();
                doc.setFont('helvetica', font);
                doc.setFontSize(size);
                doc.text(line, margin, y);
                y += size + gap;
            }
        };
        const heading = (text: string): void => {
            if (y + 28 > bottom) addPage();
            y += 8;
            write(text.toUpperCase(), 10, true, 4);
            doc.setDrawColor(150);
            doc.line(margin, y - 5, margin + width, y - 5);
            y += 6;
        };

        write(this.form.name || 'Student', 18, true, 2);
        write([this.form.headline, this.form.email, this.form.phone].filter(Boolean).join(' · '), 9);

        heading('Education');
        for (const row of this.form.education) {
            if (!row.degree && !row.institute) continue;
            write(this.degreeLine(row), 10, true);
            write(this.educationDetails(row), 9);
        }

        heading('Skills');
        write(this.form.skills, 9);

        heading('Projects');
        for (const row of this.form.projects) {
            if (!row.title && !row.bullets) continue;
            write(`${row.title}${row.tech ? ` — ${row.tech}` : ''}`, 10, true);
            for (const b of this.bullets(row.bullets)) write(`• ${b}`, 9);
        }

        heading('Internships');
        for (const row of this.form.internships) {
            if (!row.company && !row.bullets) continue;
            const head = `${row.role || 'Intern'}${row.company ? ` — ${row.company}` : ''}${row.dates ? ` (${row.dates})` : ''}`;
            write(head, 10, true);
            for (const b of this.bullets(row.bullets)) write(`• ${b}`, 9);
        }
        return doc;
    }
}
