import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, errorText } from './api.service';
import { AuthService } from './auth.service';
import { ROLE_LABELS } from './models';
import { PhotoUploadComponent } from './photo-upload.component';

/**
 * The account section every role's profile page carries: the name on the account,
 * the sign-in address (fixed), the role, and a password change. One component so
 * all five roles see the same fields in the same order.
 */
@Component({
    selector: 'app-account-card',
    imports: [FormsModule, PhotoUploadComponent],
    template: `
        <div class="card account-form">
            <div class="card-head">
                <div>
                    <h2>Your account</h2>
                    <div class="card-title-note">The name people see, your sign-in address and your password.</div>
                </div>
            </div>
            <div class="card-body">
                <app-photo-upload [name]="auth.user()?.name || ''" [photoUrl]="auth.user()?.photoUrl || null" />
                <div class="account-divider"></div>

                @if (nameError()) { <div class="notice bad" style="margin-bottom: 12px">{{ nameError() }}</div> }
                @if (nameMessage()) { <div class="notice ok" style="margin-bottom: 12px">{{ nameMessage() }}</div> }

                <div class="pair">
                    <div class="field">
                        <label class="label">Name</label>
                        <input class="input" [(ngModel)]="name" name="accountName" maxlength="60" placeholder="Your name" />
                    </div>
                    <div class="field">
                        <label class="label">Email</label>
                        <input class="input" [value]="email()" disabled />
                        <div class="tiny muted" style="margin-top: 4px">This is your sign-in address and cannot be changed here.</div>
                    </div>
                    <div class="field">
                        <label class="label">Role</label>
                        <input class="input" [value]="roleLabel()" disabled />
                    </div>
                </div>
                <button type="button" class="btn" [disabled]="savingName()" (click)="saveName()">
                    {{ savingName() ? 'Saving...' : 'Save name' }}
                </button>

                <div class="account-divider"></div>

                <h3 class="account-subhead">Change password</h3>
                <p class="tiny muted" style="margin: 0 0 12px">At least 8 characters. Changing it signs you out on every other device.</p>

                @if (pwError()) { <div class="notice bad" style="margin-bottom: 12px">{{ pwError() }}</div> }
                @if (pwMessage()) { <div class="notice ok" style="margin-bottom: 12px">{{ pwMessage() }}</div> }

                <div class="pair three">
                    <div class="field">
                        <label class="label">Current password</label>
                        <input class="input" type="password" [(ngModel)]="currentPassword" name="currentPassword" autocomplete="current-password" />
                    </div>
                    <div class="field">
                        <label class="label">New password</label>
                        <input class="input" type="password" [(ngModel)]="newPassword" name="newPassword" autocomplete="new-password" />
                    </div>
                    <div class="field">
                        <label class="label">Confirm new password</label>
                        <input class="input" type="password" [(ngModel)]="confirmPassword" name="confirmPassword" autocomplete="new-password" />
                    </div>
                </div>
                <button type="button" class="btn" [disabled]="savingPassword()" (click)="changePassword()">
                    {{ savingPassword() ? 'Changing...' : 'Change password' }}
                </button>

            </div>
        </div>
    `,
})
export class AccountCardComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly auth = inject(AuthService);

    name = '';
    currentPassword = '';
    newPassword = '';
    confirmPassword = '';

    readonly savingName = signal(false);
    readonly savingPassword = signal(false);
    readonly nameError = signal('');
    readonly nameMessage = signal('');
    readonly pwError = signal('');
    readonly pwMessage = signal('');

    ngOnInit(): void {
        this.name = this.auth.user()?.name || '';
    }

    email(): string {
        return this.auth.user()?.email || '';
    }

    roleLabel(): string {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : '';
    }

    saveName(): void {
        this.nameError.set('');
        this.nameMessage.set('');
        const name = String(this.name || '').trim();
        if (name.length < 2 || name.length > 60) {
            this.nameError.set('Name must be 2 to 60 characters.');
            return;
        }
        this.savingName.set(true);
        this.api.updateAccountName(name).subscribe({
            next: () => {
                this.savingName.set(false);
                this.name = name;
                this.nameMessage.set('Name saved.');
                this.auth.refresh();
            },
            error: (err) => { this.savingName.set(false); this.nameError.set(errorText(err)); },
        });
    }

    changePassword(): void {
        this.pwError.set('');
        this.pwMessage.set('');
        const current = String(this.currentPassword || '');
        const next = String(this.newPassword || '');
        const confirm = String(this.confirmPassword || '');
        if (!current) { this.pwError.set('Enter your current password.'); return; }
        if (next.length < 8) { this.pwError.set('New password needs at least 8 characters.'); return; }
        if (next !== confirm) { this.pwError.set('The two new passwords do not match.'); return; }
        this.savingPassword.set(true);
        this.api.changePassword({ currentPassword: current, newPassword: next }).subscribe({
            next: (res) => {
                this.savingPassword.set(false);
                this.currentPassword = '';
                this.newPassword = '';
                this.confirmPassword = '';
                this.pwMessage.set(res.message || 'Password changed.');
            },
            error: (err) => { this.savingPassword.set(false); this.pwError.set(errorText(err)); },
        });
    }
}
