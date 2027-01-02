import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, RecruiterLink, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';
import { MORPH_MS, morphAction } from '../../core/micro';

@Component({
    selector: 'app-tpo-recruiters',
    imports: [FormsModule, IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Recruiters</h1>
                <p class="sub">Companies that asked to hire from this college. Approve the ones you want on your drives.</p>
            </div>
            <div class="page-actions"><span class="chip warn">@if (loading()) { <span class="chip-wait" aria-hidden="true"></span> } @else { {{ pending().length }} } waiting</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="card" style="margin-bottom: 14px">
            <div class="card-head"><h2>Waiting for approval</h2></div>
            <div class="card-body card-body--flush">
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>Company</th><th>Recruiter</th><th>Website</th><th>Asked on</th><th>Decision</th></tr></thead>
                        <tbody>
                            @for (row of pending(); track row.id) {
                                <tr>
                                    <td>
                                        <div class="cell-strong">{{ row.company?.name }}</div>
                                        <div class="tiny muted">{{ row.company?.industry }}</div>
                                    </td>
                                    <td>
                                        <div>{{ row.recruiter?.name }}</div>
                                        <div class="tiny muted">{{ row.recruiter?.email }}</div>
                                    </td>
                                    <td class="tiny muted">{{ row.company?.website || 'not given' }}</td>
                                    <td class="tiny muted">{{ row.requestedAt.slice(0, 10) }}</td>
                                    <td>
                                        <div class="inline">
                                            <button type="button" class="btn sm" (click)="approve(row, $event)"><app-icon name="check"></app-icon>Approve</button>
                                            <button type="button" class="btn sm danger" (click)="startReject(row)"><app-icon name="close"></app-icon>Reject</button>
                                        </div>
                                    </td>
                                </tr>
                                @if (rejecting() === row.id) {
                                    <tr>
                                        <td colspan="5">
                                            <div class="inline">
                                                <input class="input" [(ngModel)]="reason" [name]="'reason-' + row.id" placeholder="Why are you declining? The recruiter sees this." style="flex: 1" />
                                                <button type="button" class="btn sm danger" (click)="reject(row, $event)">Send rejection</button>
                                                <button type="button" class="btn sm ghost" (click)="rejecting.set(null)">Cancel</button>
                                            </div>
                                        </td>
                                    </tr>
                                }
                            } @empty {
                                <tr><td colspan="5"><div class="empty">No recruiter is waiting. Approvals show up here.</div></td></tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-head"><h2>Approved recruiters</h2><span class="chip ok">{{ approved().length }}</span></div>
            <div class="card-body card-body--flush">
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>Company</th><th>Recruiter</th><th>Approved by</th><th>Since</th></tr></thead>
                        <tbody>
                            @for (row of approved(); track row.id) {
                                <tr>
                                    <td class="cell-strong">{{ row.company?.name }}</td>
                                    <td><div>{{ row.recruiter?.name }}</div><div class="tiny muted">{{ row.recruiter?.email }}</div></td>
                                    <td class="tiny muted">{{ row.decidedBy }}</td>
                                    <td class="tiny muted">{{ row.decidedAt?.slice(0, 10) }}</td>
                                </tr>
                            } @empty {
                                <tr><td colspan="4"><div class="empty">No recruiter approved yet.</div></td></tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `,
})
export class TpoRecruitersComponent implements OnInit {
    readonly loading = signal(true);
    private readonly api = inject(ApiService);
    readonly pending = signal<RecruiterLink[]>([]);
    readonly approved = signal<RecruiterLink[]>([]);
    readonly rejected = signal<RecruiterLink[]>([]);
    readonly error = signal('');
    readonly message = signal('');
    readonly rejecting = signal<string | null>(null);
    reason = '';

    ngOnInit(): void { this.load(); }

    load(): void {
        this.api.tpoRecruiters().subscribe({
            next: (res) => { this.pending.set(res.pending); this.approved.set(res.approved); this.rejected.set(res.rejected); this.loading.set(false); },
            error: (err) => { this.loading.set(false); this.error.set(errorText(err)); },
        });
    }

    startReject(row: RecruiterLink): void { this.rejecting.set(row.id); this.reason = ''; }

    approve(row: RecruiterLink, event?: Event): void {
        const btn = (event?.currentTarget as HTMLElement | null) || null;
        this.error.set(''); this.message.set('');
        this.api.approveRecruiter(row.id).subscribe({
            next: () => {
                this.message.set(`${row.company?.name} can now post drives at this college.`);
                morphAction(btn, 'Approved');
                window.setTimeout(() => this.load(), MORPH_MS);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    reject(row: RecruiterLink, event?: Event): void {
        const btn = (event?.currentTarget as HTMLElement | null) || null;
        this.error.set(''); this.message.set('');
        if (this.reason.trim().length < 3) { this.error.set('Give a reason, so the recruiter knows what to fix.'); return; }
        this.api.rejectRecruiter(row.id, this.reason.trim()).subscribe({
            next: () => {
                this.message.set(`${row.company?.name} was declined and told why.`);
                morphAction(btn, 'Declined');
                window.setTimeout(() => { this.rejecting.set(null); this.load(); }, MORPH_MS);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
