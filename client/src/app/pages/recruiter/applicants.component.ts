import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, LockedDrive, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';
import { SkeletonComponent } from '../../core/skeleton.component';
import { AvatarComponent } from '../../core/avatar.component';
import { AssetCacheService } from '../../core/asset-cache.service';
import { Application, Drive, Skill } from '../../core/models';

@Component({
    selector: 'app-recruiter-applicants',
    imports: [SkeletonComponent, FormsModule, IconComponent, AvatarComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Applicants</h1>
                <p class="sub">Filter by stage or by a verified skill badge before you shortlist.</p>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        @if (locked().length) {
            <div class="notice accent" style="margin-bottom: 14px">
                <strong>Shortlists locked.</strong>
                <p style="margin-top: 6px">A drive's shortlist opens when you spend a credit on it. A locked drive shows how many candidates are behind it, never who they are.</p>
                <div class="inline" style="gap: 8px; margin-top: 10px; flex-wrap: wrap">
                    @for (row of locked(); track row.driveId) {
                        <button type="button" class="btn sm" [disabled]="busy()" (click)="unlock(row.driveId)">
                            <app-icon name="open"></app-icon>{{ row.roleTitle }} · {{ row.candidates }} {{ row.candidates === 1 ? 'candidate' : 'candidates' }} · unlock
                        </button>
                    }
                </div>
            </div>
        }

        <div class="toolbar">
            <select class="select" [(ngModel)]="driveId" name="driveId" (ngModelChange)="load()">
                <option value="">All drives</option>
                @for (d of drives(); track d.id) { <option [value]="d.id">{{ d.roleTitle }} · {{ d.college }}</option> }
            </select>
            <select class="select" [(ngModel)]="stage" name="stage">
                <option value="">Every stage</option>
                @for (s of stages; track s) { <option [value]="s">{{ label(s) }}</option> }
            </select>
            <select class="select" [(ngModel)]="skillId" name="skillId">
                <option value="">Any skill</option>
                @for (s of skills(); track s.id) { <option [value]="s.id">{{ s.name }} verified</option> }
            </select>
            <span class="spacer"></span>
            <span class="chip">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ filtered().length }} } candidates</span>
        </div>

        <div class="card">
            <div class="card-body flush">
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>Candidate</th><th>College</th><th class="num">CGPA</th><th>Verified badges</th><th>Stage</th><th>Move to</th></tr></thead>
                        <tbody>
                            @for (app of filtered(); track app.id) {
                                <tr>
                                    <td>
                                        <div class="inline" style="gap: 8px; align-items: flex-start">
                                            <app-avatar [name]="app.student?.name || ''" [photo]="app.student?.photoUrl" [size]="30" />
                                            <div>
                                                <div class="cell-strong">{{ app.student?.name }}</div>
                                                <div class="cell-sub">{{ app.student?.rollNo }} · {{ app.drive?.roleTitle }}</div>
                                            </div>
                                        </div>
                                        @if (app.student?.resume) {
                                            <button type="button" class="tiny resume-open" (click)="openResume(app.student!)">Resume</button>
                                        } @else {
                                            <div class="cell-sub">No resume</div>
                                        }
                                    </td>
                                    <td class="cell-sub">{{ app.drive?.tenantId === 't-tapi' ? 'Tapi Institute of Technology' : app.drive?.tenantId }}</td>
                                    <td class="num">{{ app.student?.cgpa }}</td>
                                    <td>
                                        <div class="inline">
                                            @for (badge of app.verifiedSkills; track badge.skillId) { <span class="chip ok">{{ badge.name }} {{ badge.score }}</span> }
                                            @empty { <span class="cell-sub">No verified badges</span> }
                                        </div>
                                    </td>
                                    <td><span class="chip accent">{{ app.stageLabel }}</span></td>
                                    <td>
                                        <select class="select" style="min-width: 150px" [ngModel]="''" (ngModelChange)="move(app, $event)" [attr.data-move]="app.id" [name]="'move-' + app.id">
                                            <option value="">Choose...</option>
                                            @for (next of app.nextStages; track next.stage) { <option [value]="next.stage">{{ next.label }}</option> }
                                        </select>
                                    </td>
                                </tr>
                            } @empty {
                                <tr><td colspan="6">@if (loading()) { <app-skeleton kind="rows" [count]="5" /> } @else { <div class="empty">No candidate matches those filters.</div> }</td></tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `,
})
export class RecruiterApplicantsComponent implements OnInit {
    resumeLink(studentId: string): string { return this.api.resumeLink(studentId); }

    /** Cache first, so re-opening the same candidate's resume does not re-download it. */
    async openResume(student: { id: string; resume?: { uploadedAt?: string } | null }): Promise<void> {
        const href = await this.cache.resumeUrl(student.id, student.resume?.uploadedAt || '');
        window.open(href || this.api.resumeLink(student.id), '_blank', 'noopener');
    }

    private readonly api = inject(ApiService);
    private readonly cache = inject(AssetCacheService);
    readonly drives = signal<Drive[]>([]);
    readonly apps = signal<Application[]>([]);
    readonly skills = signal<Skill[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly locked = signal<LockedDrive[]>([]);
    readonly busy = signal(false);
    readonly loading = signal(true);
    readonly stages = ['applied', 'shortlisted', 'aptitude', 'technical', 'hr', 'offer_extended', 'offer_accepted', 'rejected'];
    driveId = '';
    stage = '';
    skillId = '';

    ngOnInit(): void {
        this.api.drives().subscribe({ next: (res) => this.drives.set(res.drives) });
        this.api.skills().subscribe({ next: (res) => this.skills.set(res.skills) });
        this.load();
    }

    load(): void {
        this.api.applications().subscribe({
            next: (res) => { this.apps.set(res.applications); this.locked.set(res.locked || []); this.loading.set(false); },
            error: (err) => { this.loading.set(false); this.error.set(errorText(err)); },
        });
    }

    filtered(): Application[] {
        return this.apps().filter((a) => {
            const byDrive = !this.driveId || a.driveId === this.driveId;
            const byStage = !this.stage || a.currentStage === this.stage;
            const bySkill = !this.skillId || a.verifiedSkills.some((s) => s.skillId === this.skillId);
            return byDrive && byStage && bySkill;
        });
    }

    unlock(driveId: string): void {
        this.busy.set(true);
        this.error.set('');
        this.api.unlockShortlist(driveId).subscribe({
            next: () => { this.busy.set(false); this.message.set('Shortlist unlocked with one credit.'); this.load(); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }

    label(stage: string): string {
        return stage.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    }

    move(app: Application, stage: string): void {
        if (!stage) return;
        this.api.moveStage(app.id, stage).subscribe({
            next: (res) => { this.message.set(`${app.student?.name} moved to ${res.application.stageLabel}.`); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
