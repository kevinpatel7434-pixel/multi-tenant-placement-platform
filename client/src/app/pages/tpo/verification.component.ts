import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiService, errorText } from '../../core/api.service';
import { Badge } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { AvatarComponent } from '../../core/avatar.component';

@Component({
    selector: 'app-tpo-verification',
    imports: [IconComponent, AvatarComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Verification queue</h1>
                <p class="sub">Credentials and portfolio links waiting for a TPO decision.</p>
            </div>
            <div class="page-actions"><span class="chip warn">{{ pending().length }} pending</span></div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="card" style="margin-bottom: 16px">
            <div class="card-head"><h2>Waiting for review</h2></div>
            <div class="card-body flush">
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>Student</th><th>Skill</th><th>Evidence</th><th>Submitted</th><th>Decision</th></tr></thead>
                        <tbody>
                            @for (badge of pending(); track badge.id) {
                                <tr>
                                    <td>
                                        <div class="inline" style="gap: 8px; align-items: center">
                                            <app-avatar [name]="badge.studentName || ''" [photo]="badge.photoUrl" [size]="30" />
                                            <div>
                                                <div class="cell-strong">{{ badge.studentName }}</div>
                                                <div class="cell-sub">{{ badge.rollNo }} · {{ badge.branch }}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td><span class="chip accent">{{ badge.skillName }}</span></td>
                                    <td class="cell-sub mono">{{ badge.evidenceUrl || 'No file attached' }}</td>
                                    <td class="cell-sub">{{ badge.updatedAt.slice(0, 10) }}</td>
                                    <td>
                                        <div class="inline">
                                            <button type="button" class="btn sm" (click)="decide(badge, 'verified')"><app-icon name="check"></app-icon>Approve</button>
                                            <button type="button" class="btn sm danger" (click)="decide(badge, 'rejected')"><app-icon name="close"></app-icon>Reject</button>
                                        </div>
                                    </td>
                                </tr>
                            } @empty {
                                <tr><td colspan="5"><div class="empty">Queue is clear. Every credential has been reviewed.</div></td></tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <div class="card">
            <div class="card-head"><h2>Recent decisions</h2></div>
            <div class="card-body flush">
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>Student</th><th>Skill</th><th>Decision</th><th>Date</th></tr></thead>
                        <tbody>
                            @for (badge of recent(); track badge.id) {
                                <tr>
                                    <td class="cell-strong">{{ badge.studentName }}</td>
                                    <td>{{ badge.skillName }}</td>
                                    <td><span class="chip" [class.ok]="badge.badgeStatus === 'verified'" [class.bad]="badge.badgeStatus === 'rejected'">{{ badge.badgeStatus }}</span></td>
                                    <td class="cell-sub">{{ badge.verifiedAt?.slice(0, 10) }}</td>
                                </tr>
                            } @empty { <tr><td colspan="4"><div class="empty">No decisions yet.</div></td></tr> }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `,
})
export class TpoVerificationComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly pending = signal<Badge[]>([]);
    readonly recent = signal<Badge[]>([]);
    readonly error = signal('');
    readonly message = signal('');

    ngOnInit(): void { this.load(); }

    load(): void {
        this.api.pendingBadges().subscribe({
            next: (res) => { this.pending.set(res.pending); this.recent.set(res.recent); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    decide(badge: Badge, status: 'verified' | 'rejected'): void {
        this.api.verifyBadge(badge.id, status, status === 'rejected' ? 'Evidence did not match the claim.' : undefined).subscribe({
            next: () => { this.message.set(`${badge.studentName}'s ${badge.skillName} badge is now ${status}.`); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
