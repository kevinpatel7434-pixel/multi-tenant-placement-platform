import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, errorText } from '../../core/api.service';
import { DRIVE_CATEGORIES, Drive, DriveCategory, Skill, Tenant, aptitudeIsCompulsory } from '../../core/models';
import { IconComponent } from '../../core/icon.component';

@Component({
    selector: 'app-recruiter-drives',
    imports: [FormsModule, IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Drives</h1>
                <p class="sub">One drive per target college, so each applicant pool stays isolated.</p>
            </div>
            <div class="page-actions"><button type="button" class="btn" (click)="showForm.set(!showForm())"><app-icon [name]="showForm() ? 'close' : 'add'"></app-icon>{{ showForm() ? 'Cancel' : 'New drive' }}</button></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        @if (showForm()) {
            <div class="form-split" style="margin-bottom: 16px">
                <div class="card">
                    <div class="card-head"><h2>Company details</h2></div>
                    <div class="card-body">
                        <div class="field">
                            <label class="label">Company</label>
                            <select class="select" [(ngModel)]="form.companyId" name="companyId">
                                @for (c of companies(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
                            </select>
                        </div>
                        <div class="field"><label class="label">Industry</label><input class="input" [value]="selectedCompany()?.industry || ''" disabled /></div>
                        <div class="field"><label class="label">Website</label><input class="input" [value]="selectedCompany()?.website || ''" disabled /></div>
                        <p class="tiny muted">Your account posts only for its own company. A college TPO edits company records.</p>
                    </div>
                </div>

                <div class="card">
                <div class="card-head"><h2>Post a job</h2></div>
                <div class="card-body">
                    <div class="pair">
                        <div class="field"><label class="label">Role title</label><input class="input" [(ngModel)]="form.roleTitle" name="roleTitle" placeholder="Backend Engineer" /></div>
                        <div class="field"><label class="label">CTC (LPA)</label><input class="input" type="number" step="0.5" [(ngModel)]="form.ctc" name="ctc" /></div>
                        <div class="field"><label class="label">Min CGPA</label><input class="input" type="number" step="0.1" [(ngModel)]="form.minCgpa" name="minCgpa" /></div>
                        <div class="field"><label class="label">Max backlogs</label><input class="input" type="number" [(ngModel)]="form.maxBacklogs" name="maxBacklogs" /></div>
                        <div class="field"><label class="label">Seats</label><input class="input" type="number" [(ngModel)]="form.seats" name="seats" /></div>
                        <div class="field">
                            <label class="label">Category</label>
                            <select class="select" [(ngModel)]="form.category" name="category">
                                @for (c of categories; track c) { <option [value]="c">{{ c }}</option> }
                            </select>
                        </div>
                        <div class="field">
                            <label class="label">Min general aptitude (%)</label>
                            <input class="input" type="number" min="1" max="100" [(ngModel)]="form.minAptitude" name="minAptitude" placeholder="No cutoff" />
                            <div class="tiny muted" style="margin-top: 4px">Blank means no cutoff.</div>
                        </div>
                        <div class="field" style="flex: 0 0 auto">
                            <label class="label">Aptitude test</label>
                            <label class="inline" style="gap: 6px">
                                <input type="checkbox" [checked]="compulsoryAptitude() || form.requiresAptitude" [disabled]="compulsoryAptitude()" (change)="form.requiresAptitude = $any($event.target).checked" name="reqapt" />
                                <span class="tiny">Required before the technical round</span>
                            </label>
                            @if (compulsoryAptitude()) {
                                <div class="tiny muted" style="margin-top: 4px">Locked on: aptitude is compulsory for {{ form.category }} drives, so the stage can never be skipped.</div>
                            } @else {
                                <div class="tiny muted" style="margin-top: 4px">Optional here: on {{ form.category }} drives the portfolio and skill-test score carry more weight.</div>
                            }
                        </div>
                        <div class="field"><label class="label">Deadline</label><input class="input" type="date" [(ngModel)]="form.deadline" name="deadline" /></div>
                    </div>
                    <div class="field">
                        <label class="label">Target colleges</label>
                        <div class="inline">
                            @for (t of tenants(); track t.id) {
                                <label class="checkline" style="margin: 0">
                                    <input type="checkbox" [checked]="form.targetTenantIds.includes(t.id)" (change)="toggleTenant(t.id)" /> {{ t.name }}
                                </label>
                            }
                        </div>
                    </div>
                    <div class="field">
                        <label class="label">Mandatory verified skills</label>
                        <div class="inline">
                            @for (s of skills(); track s.id) {
                                <label class="checkline" style="margin: 0">
                                    <input type="checkbox" [checked]="hasSkill(s.id)" (change)="toggleSkill(s.id)" /> {{ s.name }}
                                </label>
                            }
                        </div>
                    </div>
                    <button type="button" class="btn" (click)="create()"><app-icon name="add"></app-icon>Post job</button>
                </div>
                </div>
            </div>
        }

        <div class="card">
            <div class="card-head"><h2>My drives</h2><span class="right chip">{{ drives().length }}</span></div>
            <div class="card-body flush">
                <div class="table-wrap"><table class="table">
                    <thead><tr><th>Role</th><th>College</th><th class="num">CTC</th><th>Skills required</th><th>Deadline</th><th class="num">Applicants</th><th>Status</th><th></th></tr></thead>
                    <tbody>
                        @for (drive of drives(); track drive.id) {
                            <tr>
                                <td>
                                    <div class="cell-strong">{{ drive.roleTitle }}</div>
                                    <div class="cell-sub">{{ drive.company?.name }} · {{ drive.category }}</div>
                                </td>
                                <td class="cell-sub">{{ drive.college }}</td>
                                <td class="num">{{ drive.ctc }} LPA</td>
                                <td>
                                    <div class="inline">
                                        @for (req of drive.requiredSkills; track req.skillId) { <span class="chip accent">{{ req.name }}</span> }
                                        <span class="chip" [class.warn]="!drive.requiresAptitude">{{ drive.requiresAptitude ? 'Aptitude test' : 'No aptitude test' }}</span>
                                        @if (drive.minAptitude) { <span class="chip accent">Gen. aptitude {{ drive.minAptitude }}%+</span> }
                                    </div>
                                </td>
                                <td class="cell-sub">{{ drive.deadline.slice(0, 10) }}</td>
                                <td class="num">{{ drive.applications }}</td>
                                <td><span class="chip" [class.ok]="drive.status === 'open'" [class.warn]="drive.status !== 'open'">{{ drive.status }}</span></td>
                                <td><button type="button" class="btn sm ghost" (click)="toggle(drive)"><app-icon [name]="drive.status === 'open' ? 'close' : 'refresh'"></app-icon>{{ drive.status === 'open' ? 'Close' : 'Reopen' }}</button></td>
                            </tr>
                        } @empty { <tr><td colspan="8"><div class="empty">No drives yet.</div></td></tr> }
                    </tbody>
                </table></div>
            </div>
        </div>
    `,
})
export class RecruiterDrivesComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly drives = signal<Drive[]>([]);
    readonly skills = signal<Skill[]>([]);
    readonly companies = signal<{ id: string; name: string; industry?: string; website?: string }[]>([]);
    readonly tenants = signal<Tenant[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly showForm = signal(false);
    selectedCompany() { return this.companies().find((c) => c.id === this.form.companyId) || null; }
    readonly categories = DRIVE_CATEGORIES;
    compulsoryAptitude(): boolean { return aptitudeIsCompulsory(this.form.category); }
    form = {
        companyId: '', roleTitle: '', category: 'Software' as DriveCategory, minAptitude: null as number | null,
        ctc: 9, minCgpa: 6.5, maxBacklogs: 2, seats: 2,
        deadline: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
        targetTenantIds: ['t-tapi'] as string[],
        requiresAptitude: true,
        requiredSkills: [] as { skillId: string; minScore: number }[],
    };

    ngOnInit(): void {
        this.load();
        this.api.skills().subscribe({ next: (res) => this.skills.set(res.skills) });
        this.api.companies().subscribe({ next: (res) => { this.companies.set(res.companies); if (res.companies[0]) this.form.companyId = res.companies[0].id; } });
        this.api.publicTenants().subscribe({ next: (res) => this.tenants.set(res.tenants.filter((t) => t.status === 'active')) });
    }

    load(): void {
        this.api.drives().subscribe({ next: (res) => this.drives.set(res.drives), error: (err) => this.error.set(errorText(err)) });
    }

    toggleTenant(id: string): void {
        this.form.targetTenantIds = this.form.targetTenantIds.includes(id)
            ? this.form.targetTenantIds.filter((t) => t !== id)
            : [...this.form.targetTenantIds, id];
    }

    hasSkill(id: string): boolean { return this.form.requiredSkills.some((r) => r.skillId === id); }

    toggleSkill(id: string): void {
        this.form.requiredSkills = this.hasSkill(id)
            ? this.form.requiredSkills.filter((r) => r.skillId !== id)
            : [...this.form.requiredSkills, { skillId: id, minScore: 60 }];
    }

    create(): void {
        this.error.set('');
        this.api.createDrive({ ...this.form, requiresAptitude: this.compulsoryAptitude() ? true : this.form.requiresAptitude }).subscribe({
            next: (res) => { this.message.set(`${res.drives.length} drive record${res.drives.length === 1 ? '' : 's'} created, one per college.`); this.showForm.set(false); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    toggle(drive: Drive): void {
        this.api.setDriveStatus(drive.id, drive.status === 'open' ? 'closed' : 'open').subscribe({ next: () => this.load(), error: (err) => this.error.set(errorText(err)) });
    }
}
