import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { jsPDF } from 'jspdf';
import { ApiService, errorText } from '../../core/api.service';
import { Student } from '../../core/models';
import { IconComponent } from '../../core/icon.component';

interface ProjectRow { title: string; tech: string; bullets: string }
interface InternshipRow { company: string; role: string; dates: string; bullets: string }

/**
 * ATS resume builder. The form on the left drives a single-column preview on the
 * right, and both the preview and the PDF keep the same order and plain headings:
 * no tables, no columns, no icons, so a parser reads it top to bottom.
 */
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
                    <div class="card-head"><h2>Education</h2></div>
                    <div class="card-body">
                        <div class="pair">
                            <div class="field"><label class="label">Degree</label><input class="input" [(ngModel)]="form.degree" name="degree" placeholder="B.Tech, Computer Engineering" /></div>
                            <div class="field"><label class="label">College</label><input class="input" [(ngModel)]="form.college" name="college" /></div>
                        </div>
                        <div class="pair">
                            <div class="field"><label class="label">Graduating year</label><input class="input" [(ngModel)]="form.year" name="year" /></div>
                            <div class="field"><label class="label">CGPA</label><input class="input" [(ngModel)]="form.cgpa" name="cgpa" /></div>
                        </div>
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
                            <div class="resume-line"><strong>{{ form.degree }}</strong></div>
                            <div class="resume-line">{{ educationDetails() }}</div>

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
    readonly student = signal<Student | null>(null);
    readonly loading = signal(true);
    readonly error = signal('');
    readonly saved = signal('');
    readonly busy = signal(false);

    form = {
        name: '', email: '', phone: '', headline: '',
        degree: '', college: '', year: '', cgpa: '',
        skills: '',
        projects: [{ title: '', tech: '', bullets: '' }] as ProjectRow[],
        internships: [{ company: '', role: '', dates: '', bullets: '' }] as InternshipRow[],
    };

    /** Headline, email and phone on one line, skipping the empty ones. */
    contactLine(): string {
        return [this.form.headline, this.form.email, this.form.phone].filter((value) => !!value).join(' · ');
    }

    educationDetails(): string {
        return [
            this.form.college,
            this.form.year ? `Graduating ${this.form.year}` : '',
            this.form.cgpa ? `CGPA ${this.form.cgpa}` : '',
        ].filter(Boolean).join(' · ');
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
                this.form.degree = s.branch ? `B.Tech, ${s.branch}` : '';
                this.form.year = String(s.gradYear || '');
                this.form.cgpa = String(s.cgpa ?? '');
                this.form.skills = (s.skills || []).filter((b) => b.badgeStatus === 'verified').map((b) => b.skillName || '').filter(Boolean).join(', ');
                this.api.publicTenants().subscribe({
                    next: (res2) => {
                        const mine = res2.tenants.find((t) => t.id === s.tenantId);
                        if (mine) this.form.college = mine.name;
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
            next: (res) => {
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
            next: (res) => {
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
        write(this.form.degree || '', 10, true);
        write(this.educationDetails(), 9);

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
