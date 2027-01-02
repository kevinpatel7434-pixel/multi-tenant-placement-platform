import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ActivityResponse, ActivityRow, ApiService, errorText } from './api.service';
import { IconComponent } from './icon.component';

/**
 * The accounts the platform should look at first: a recruiter reported for asking a
 * student for money after an offer, a mentor who keeps moving paid sessions. Both are
 * counted from the records that already exist, and both can be acted on from here.
 */
@Component({
    selector: 'app-attention',
    imports: [FormsModule, RouterLink, IconComponent],
    template: `
        @if (loading()) {
            <div class="card" style="margin-bottom: 14px"><div class="card-body"><span class="tiny muted">Checking recruiter and mentor activity...</span></div></div>
        } @else if (rows().length) {
            <div class="card attention" style="margin-bottom: 14px">
                <div class="card-head">
                    <div>
                        <h2>Attention chahiye</h2>
                        <div class="card-title-note">Recruiters and mentors flagged by their own activity. Warn, suspend or block right here.</div>
                    </div>
                    <div class="inline" style="gap: 8px">
                        <span class="chip bad">{{ rows().length }} flagged</span>
                        <a class="btn ghost sm" routerLink="/admin/activity">Full activity</a>
                    </div>
                </div>
                <div class="card-body flush">
                    <div class="table-wrap">
                        <table class="table table--attention">
                            <thead><tr><th>Account</th><th>Why it is flagged</th><th>Status</th><th>Action</th></tr></thead>
                            <tbody>
                                @for (row of rows(); track row.id) {
                                    <tr>
                                        <td>
                                            <div class="cell-strong">{{ row.name }}</div>
                                            <div class="cell-sub">{{ row.role === 'mentor' ? 'Mentor' : 'Recruiter' }}@if (row.company) { · {{ row.company }} }</div>
                                        </td>
                                        <td><ul class="flag-list">@for (f of row.flags; track f) { <li>{{ f }}</li> }</ul></td>
                                        <td>
                                            <span class="chip" [class.ok]="row.status === 'active'" [class.warn]="row.status === 'suspended'" [class.bad]="row.status === 'blocked'">{{ statusLabel(row.status) }}</span>
                                            @if (row.warnings) { <div class="cell-sub">{{ row.warnings }} warning{{ row.warnings > 1 ? 's' : '' }}</div> }
                                        </td>
                                        <td>
                                            <div class="inline" style="gap: 6px; flex-wrap: wrap">
                                                <button type="button" class="btn ghost sm" [disabled]="busy() === row.id" (click)="start(row, 'warn')">Warn</button>
                                                <button type="button" class="btn ghost sm" [disabled]="busy() === row.id" (click)="start(row, 'suspend')">Suspend</button>
                                                <button type="button" class="btn ghost sm" [disabled]="busy() === row.id" (click)="start(row, 'block')">Block</button>
                                            </div>
                                        </td>
                                    </tr>
                                    @if (pending()?.id === row.id) {
                                        <tr>
                                            <td colspan="4">
                                                <div class="action-strip">
                                                    <strong>{{ actionLabel(pendingAction()) }} {{ row.name }}</strong>
                                                    <span class="tiny muted">{{ actionHint(pendingAction()) }}</span>
                                                    <input class="input" [(ngModel)]="note" [id]="'note-' + row.id" [attr.aria-label]="'Reason for ' + row.name" placeholder="Reason (kept in the audit log, shown to the account)" />
                                                    <div class="inline" style="gap: 8px">
                                                        <button type="button" class="btn sm" [disabled]="busy() === row.id" (click)="confirm()">{{ busy() === row.id ? 'Saving...' : actionLabel(pendingAction()) }}</button>
                                                        <button type="button" class="btn ghost sm" (click)="cancel()">Cancel</button>
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    }
                                }
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }
        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
    `,
})
export class AttentionComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly loading = signal(true);
    readonly rows = signal<ActivityRow[]>([]);
    readonly pending = signal<ActivityRow | null>(null);
    readonly pendingAction = signal<'warn' | 'suspend' | 'block'>('warn');
    readonly busy = signal<string | null>(null);
    readonly message = signal('');
    readonly error = signal('');
    note = '';

    ngOnInit(): void { this.load(); }

    load(): void {
        this.loading.set(true);
        this.api.adminActivity().subscribe({
            next: (res: ActivityResponse) => {
                this.loading.set(false);
                this.rows.set(res.flagged.map((r) => ({ ...r })));
            },
            error: (err) => { this.loading.set(false); this.error.set(errorText(err)); },
        });
    }

    start(row: ActivityRow, action: 'warn' | 'suspend' | 'block'): void {
        this.pending.set(row);
        this.pendingAction.set(action);
        this.note = '';
        this.message.set('');
    }

    cancel(): void { this.pending.set(null); }

    confirm(): void {
        const row = this.pending();
        if (!row) return;
        this.busy.set(row.id);
        this.api.moderateUser(row.id, this.pendingAction(), this.note).subscribe({
            next: (res) => {
                this.busy.set(null);
                this.pending.set(null);
                this.message.set(res.message);
                setTimeout(() => this.message.set(''), 5000);
                this.load();
            },
            error: (err) => { this.busy.set(null); this.error.set(errorText(err)); },
        });
    }

    statusLabel(status: string): string {
        return status === 'suspended' ? 'Suspended' : status === 'blocked' ? 'Blocked' : 'Active';
    }

    actionLabel(action: string): string {
        return action === 'suspend' ? 'Suspend' : action === 'block' ? 'Block' : 'Warn';
    }

    actionHint(action: string): string {
        if (action === 'warn') return 'A warning is recorded on the account and the account is told.';
        if (action === 'suspend') return 'The account cannot sign in until the platform lifts the suspension.';
        return 'The account is closed and signed out everywhere.';
    }
}
