import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, errorText } from '../../core/api.service';
import { Student } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { BusyDirective } from '../../core/busy.directive';
import { PhotoUploadComponent } from '../../core/photo-upload.component';
import { EmailPrefsCardComponent } from '../../core/email-prefs.component';
import { AssetCacheService } from '../../core/asset-cache.service';

@Component({
    selector: 'app-student-profile',
    imports: [FormsModule, IconComponent, PhotoUploadComponent, BusyDirective, EmailPrefsCardComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>My profile</h1>
                <p class="sub">This is what recruiters see when you apply.</p>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (saved()) { <div class="notice ok" style="margin-bottom: 14px">Profile saved.</div> }

        @if (student(); as s) {
            <div class="card" style="margin-bottom: 16px">
                <div class="card-body">
                    <app-photo-upload [name]="s.name || ''" [photoUrl]="s.photoUrl || null" />
                </div>
            </div>

            <div class="card" style="margin-bottom: 16px">
                <div class="card-head">
                    <h2>Resume</h2>
                    <span class="right">
                        @if (s.resume) { <span class="chip ok">Uploaded</span> } @else { <span class="chip warn">Not uploaded</span> }
                    </span>
                </div>
                <div class="card-body">
                    @if (resumeError()) { <div class="notice bad" style="margin-bottom: 10px">{{ resumeError() }}</div> }
                    @if (resumeMessage()) { <div class="notice ok" style="margin-bottom: 10px">{{ resumeMessage() }}</div> }

                    @if (s.resume; as r) {
                        <div class="inline" style="justify-content: space-between; gap: 10px">
                            <div>
                                <div class="cell-strong">{{ r.filename }}</div>
                                <div class="cell-sub">{{ sizeKb(r.bytes) }} KB · uploaded {{ r.uploadedAt.slice(0, 10) }} · stored on {{ r.provider === 'cloudinary' ? 'Cloudinary' : 'this server' }}</div>
                            </div>
                            <div class="inline">
                                <button type="button" class="btn ghost sm" (click)="openResume(s.id, r.uploadedAt)"><app-icon name="view"></app-icon>View</button>
                                <button type="button" class="btn ghost sm" (click)="fileInput.click()" [appBusy]="uploading()"><app-icon name="replace"></app-icon>{{ uploading() ? 'Uploading...' : 'Replace' }}</button>
                                <button type="button" class="btn danger sm" (click)="removeResume()" [disabled]="uploading()"><app-icon name="delete"></app-icon>Delete</button>
                            </div>
                        </div>
                    } @else {
                        <p class="tiny muted" style="margin-bottom: 10px">PDF only, up to 5 MB. Recruiters see it on your applications; your TPO sees it in the student list.</p>
                        <button type="button" class="btn" (click)="fileInput.click()" [appBusy]="uploading()"><app-icon name="upload"></app-icon>{{ uploading() ? 'Uploading...' : 'Upload resume' }}</button>
                    }
                    <input #fileInput type="file" accept="application/pdf,.pdf" hidden (change)="pick($event)" />
                    <p class="tiny muted" style="margin-top: 10px">
                        {{ storageMode() === 'cloudinary' ? 'Uploads go to Cloudinary (keys configured in server/.env).' : 'Uploads are saved on this server (add Cloudinary keys in server/.env to use Cloudinary).' }}
                    </p>
                </div>
            </div>

            <div class="card" style="margin-bottom: 16px">
                <div class="card-head">
                    <div>
                        <h2>CGPA marksheet</h2>
                        <div class="card-title-note">TPO must verify this document before you can apply to drives.</div>
                    </div>
                    <span class="right chip" [class.ok]="s.cgpaStatus === 'approved'" [class.warn]="s.cgpaStatus === 'pending'" [class.bad]="s.cgpaStatus === 'rejected'">{{ cgpaLabel() }}</span>
                </div>
                <div class="card-body">
                    @if (marksheetError()) { <div class="notice bad" style="margin-bottom: 10px">{{ marksheetError() }}</div> }
                    @if (marksheetMessage()) { <div class="notice ok" style="margin-bottom: 10px">{{ marksheetMessage() }}</div> }
                    @if (s.cgpaNote) { <div class="notice" style="margin-bottom: 10px">TPO request: {{ s.cgpaNote }}</div> }
                    @if (s.marksheet; as m) {
                        <div class="inline" style="justify-content: space-between; gap: 10px">
                            <div>
                                <div class="cell-strong">{{ m.filename }}</div>
                                <div class="cell-sub">{{ sizeKb(m.bytes) }} KB · uploaded {{ m.uploadedAt.slice(0, 10) }}</div>
                            </div>
                            <div class="inline">
                                <a class="btn ghost sm" [href]="marksheetHref()" target="_blank" rel="noopener"><app-icon name="view"></app-icon>View</a>
                                <button type="button" class="btn ghost sm" (click)="marksheetInput.click()" [disabled]="marksheetUploading()"><app-icon name="replace"></app-icon>{{ marksheetUploading() ? 'Uploading...' : 'Replace' }}</button>
                            </div>
                        </div>
                    } @else {
                        <p class="tiny muted" style="margin-bottom: 10px">Upload a clear PDF copy of your latest marksheet (up to 5 MB).</p>
                        <button type="button" class="btn" (click)="marksheetInput.click()" [disabled]="marksheetUploading()"><app-icon name="upload"></app-icon>{{ marksheetUploading() ? 'Uploading...' : 'Upload marksheet' }}</button>
                    }
                    <input #marksheetInput type="file" accept="application/pdf,.pdf" hidden (change)="pickMarksheet($event)" />
                </div>
            </div>

            @if (!editing()) {
                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>Student Profile</h2>
                            <div class="card-title-note">Profile completion: {{ s.readiness.profileCompleteness }}%</div>
                        </div>
                        <button type="button" class="btn sm" (click)="startEdit()" style="margin-left: auto"><app-icon name="edit"></app-icon>Edit</button>
                    </div>
                    <div class="card-body">
                        <div class="kv">
                            <div><div class="k">Name</div><div class="v">{{ s.name }}</div></div>
                            <div><div class="k">Email</div><div class="v">{{ s.email }}</div></div>
                            <div><div class="k">Phone</div><div class="v">{{ s.phone || 'Not added' }}</div></div>
                            <div><div class="k">USN / Roll number</div><div class="v">{{ s.rollNo }}</div></div>
                            <div><div class="k">Branch</div><div class="v">{{ s.branch }}</div></div>
                            <div>
                                <div class="k">CGPA</div>
                                <div class="v">{{ s.cgpa }} <span class="chip" [class.ok]="s.cgpaStatus === 'approved'" [class.warn]="s.cgpaStatus === 'pending'" [class.bad]="s.cgpaStatus === 'rejected'" style="margin-left: 6px">{{ cgpaLabel() }}</span></div>
                                @if (s.cgpaNote) { <div class="tiny muted">{{ s.cgpaNote }}</div> }
                            </div>
                            <div><div class="k">Active backlogs</div><div class="v">{{ s.backlogs }}</div></div>
                            <div><div class="k">Graduation year</div><div class="v">{{ s.gradYear }}</div></div>
                            <div><div class="k">Headline</div><div class="v">{{ s.headline || 'Not added' }}</div></div>
                            <div>
                                <div class="k">General aptitude</div>
                                <div class="v">
                                    @if (s.generalAptitude) {
                                        <span class="chip ok">{{ s.generalAptitude.score }}/100</span>
                                        <span class="tiny muted">Quant {{ s.generalAptitude.quantitative }} · Logical {{ s.generalAptitude.logical }} · Verbal {{ s.generalAptitude.verbal }} · taken {{ s.generalAptitude.takenAt.slice(0, 10) }}</span>
                                    } @else {
                                        <span class="chip warn">Not taken</span>
                                    }
                                </div>
                            </div>
                            <div><div class="k">Portfolio</div><div class="v">{{ s.portfolioUrl || 'Not added' }}</div></div>
                            <div><div class="k">Profile verified by TPO</div><div class="v"><span class="chip" [class.ok]="s.profileVerified">{{ s.profileVerified ? 'Verified' : 'Pending' }}</span></div></div>
                            <div style="grid-column: 1 / -1">
                                <div class="k">Skills</div>
                                <div class="v inline" style="gap: 6px; margin-top: 4px">
                                    @for (badge of s.skills; track badge.id) {
                                        <span class="chip" [class.ok]="badge.badgeStatus === 'verified'" [class.warn]="badge.badgeStatus === 'pending'">{{ badge.skillName }}</span>
                                    } @empty { <span class="cell-sub">No skills claimed yet</span> }
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            } @else {
                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>Edit profile</h2>
                            <div class="card-title-note">A changed CGPA goes back to the placement cell for approval</div>
                        </div>
                    </div>
                    <div class="card-body">
                        <div class="field"><label class="label">Headline</label><input class="input" [(ngModel)]="form.headline" name="headline" maxlength="140" placeholder="One line about what you are looking for" /></div>
                        <div class="pair">
                            <div class="field"><label class="label">Phone</label><input class="input" [(ngModel)]="form.phone" name="phone" placeholder="+91 ..." /></div>
                            <div class="field">
                                <label class="label">CGPA</label>
                                <input class="input" type="number" step="0.1" [(ngModel)]="form.cgpa" name="cgpa" />
                                <div class="inline" style="margin-top: 6px">
                                    <span class="chip" [class.ok]="student()?.cgpaStatus === 'approved'" [class.warn]="student()?.cgpaStatus === 'pending'" [class.bad]="student()?.cgpaStatus === 'rejected'">{{ cgpaLabel() }}</span>
                                </div>
                                <div class="tiny muted" style="margin-top: 4px">Only an approved CGPA counts towards a drive's minimum.</div>
                            </div>
                            <div class="field"><label class="label">Active backlogs</label><input class="input" type="number" [(ngModel)]="form.backlogs" name="backlogs" /></div>
                            <div class="field">
                                <label class="label">Portfolio link</label>
                                <input class="input" [(ngModel)]="form.portfolio" name="portfolio" placeholder="https://dribbble.com/you" />
                                <div class="tiny muted" style="margin-top: 4px">Shown to recruiters. On Design, Video Editing, Content Writing and Pure Coding / Hackathon drives this and your skill-test scores carry more weight than aptitude.</div>
                            </div>
                            <div class="field"><label class="label">USN / Roll number</label><input class="input" [value]="s.rollNo" disabled /></div>
                            <div class="field"><label class="label">Branch</label><input class="input" [value]="s.branch" disabled /></div>
                            <div class="field"><label class="label">Graduation year</label><input class="input" [value]="s.gradYear" disabled /></div>
                        </div>

                        <div class="field">
                            <label class="label">Skills</label>
                            <div class="skill-grid">
                                @for (skill of allSkills(); track skill.id) {
                                    <label class="skill-check" [class.on]="hasSkill(skill.id)">
                                        <input type="checkbox" [checked]="hasSkill(skill.id)" (change)="toggleSkill(skill.id, $event)" />
                                        {{ skill.name }}
                                    </label>
                                }
                            </div>
                            <div class="tiny muted" style="margin-top: 6px">Ticking a skill claims it. A verified badge still needs an assessment or the placement cell's review.</div>
                        </div>

                        <div class="inline">
                            <button type="button" class="btn" [appBusy]="saving()" (click)="save()"><app-icon name="save"></app-icon>Save profile</button>
                            <button type="button" class="btn ghost" (click)="editing.set(false)">Cancel</button>
                        </div>
                    </div>
                </div>
            }
        } @else if (!error()) {
            <div class="empty">Loading profile...</div>
        }
        <app-email-prefs />
    `,
})
export class StudentProfileComponent implements OnInit {
    private readonly api = inject(ApiService);
    private readonly cache = inject(AssetCacheService);
    readonly student = signal<Student | null>(null);
    readonly error = signal('');
    readonly saved = signal(false);
    form = { headline: '', phone: '', cgpa: 0, backlogs: 0, portfolio: '' };
    readonly editing = signal(false);
    readonly allSkills = signal<{ id: string; name: string }[]>([]);

    startEdit(): void { this.editing.set(true); }
    hasSkill(id: string): boolean { return (this.student()?.skills || []).some((b) => b.skillId === id); }
    toggleSkill(id: string, event: Event): void {
        const checked = (event.target as HTMLInputElement).checked;
        if (!checked) return;   // a claimed skill is withdrawn from the skills page, not here
        this.api.claimSkill(id).subscribe({
            next: () => this.reload(),
            error: (err) => this.error.set(errorText(err)),
        });
    }

    cgpaLabel(): string {
        const status = this.student()?.cgpaStatus || 'not_submitted';
        if (status === 'approved') return 'CGPA approved';
        if (status === 'pending') return 'Waiting for approval';
        if (status === 'rejected') return 'Edit requested: resubmit';
        return 'Not submitted yet';
    }
    readonly uploading = signal(false);
    readonly saving = signal(false);
    readonly resumeError = signal('');
    readonly resumeMessage = signal('');
    readonly storageMode = signal<'local' | 'cloudinary'>('local');
    readonly marksheetUploading = signal(false);
    readonly marksheetError = signal('');
    readonly marksheetMessage = signal('');

    ngOnInit(): void {
        this.reload();
        this.api.skills().subscribe({ next: (res) => this.allSkills.set(res.skills), error: () => undefined });
        this.api.health().subscribe({
            next: (res) => this.storageMode.set(res.resumes?.mode === 'cloudinary' ? 'cloudinary' : 'local'),
            error: () => this.storageMode.set('local'),
        });
    }

    private reload(): void {
        this.api.myProfile().subscribe({
            next: (res) => {
                this.student.set(res.student);
                this.form = {
                    headline: res.student.headline, phone: res.student.phone, cgpa: res.student.cgpa,
                    portfolio: res.student.portfolioUrl || '',
                    backlogs: res.student.backlogs,
                };
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    /** The resume opens from the device cache when it is fresh, the server otherwise. */
    async openResume(studentId: string, stamp?: string | null): Promise<void> {
        const href = await this.cache.resumeUrl(studentId, stamp || '');
        window.open(href || this.api.resumeLink(studentId), '_blank', 'noopener');
    }

    resumeHref(): string {
        const s = this.student();
        return s ? this.api.resumeLink(s.id) : '#';
    }

    marksheetHref(): string {
        const s = this.student();
        return s ? this.api.marksheetLink(s.id) : '#';
    }

    pickMarksheet(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        this.marksheetError.set('');
        this.marksheetMessage.set('');
        if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) {
            this.marksheetError.set('Choose a PDF file.');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            this.marksheetError.set('That file is larger than 5 MB.');
            return;
        }
        this.marksheetUploading.set(true);
        this.api.uploadMarksheet(file).subscribe({
            next: (res) => {
                this.student.set(res.student);
                this.marksheetUploading.set(false);
                this.marksheetMessage.set('Marksheet uploaded. Your CGPA is waiting for TPO verification.');
            },
            error: (err) => {
                this.marksheetUploading.set(false);
                this.marksheetError.set(errorText(err));
            },
        });
    }

    sizeKb(bytes: number): number { return Math.max(1, Math.round((bytes || 0) / 1024)); }

    pick(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        this.resumeError.set('');
        this.resumeMessage.set('');
        if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) {
            this.resumeError.set('Choose a PDF file.');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            this.resumeError.set('That file is larger than 5 MB.');
            return;
        }
        const replacing = !!this.student()?.resume;
        this.uploading.set(true);
        this.api.uploadResume(file).subscribe({
            next: (res) => {
                this.student.set(res.student);
                this.uploading.set(false);
                this.resumeMessage.set(replacing ? 'Resume replaced.' : 'Resume uploaded.');
                setTimeout(() => this.resumeMessage.set(''), 3000);
            },
            error: (err) => { this.uploading.set(false); this.resumeError.set(errorText(err)); },
        });
    }

    removeResume(): void {
        this.resumeError.set('');
        this.resumeMessage.set('');
        this.uploading.set(true);
        this.api.deleteResume().subscribe({
            next: (res) => { this.student.set(res.student); this.uploading.set(false); this.resumeMessage.set('Resume deleted.'); },
            error: (err) => { this.uploading.set(false); this.resumeError.set(errorText(err)); },
        });
    }

    save(): void {
        this.saving.set(true);
        this.api.saveProfile({
            headline: this.form.headline, phone: this.form.phone, cgpa: this.form.cgpa,
            portfolioUrl: this.form.portfolio,
            backlogs: this.form.backlogs,
        }).subscribe({
            next: (res) => { this.student.set(res.student); this.saving.set(false); this.saved.set(true); setTimeout(() => this.saved.set(false), 2500); },
            error: (err) => { this.saving.set(false); this.error.set(errorText(err)); },
        });
    }
}
