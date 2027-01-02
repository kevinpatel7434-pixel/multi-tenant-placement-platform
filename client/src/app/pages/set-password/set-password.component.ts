import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ThemeService } from '../../core/theme.service';
import { IconComponent } from '../../core/icon.component';
import { BrandMarkComponent } from '../../core/brand-mark.component';

/**
 * Where a temporary password lands. The college hands the student a five-minute
 * password; the server lets that session reach this screen and nothing else, so the
 * temporary password can never become the one they keep.
 */
@Component({
    selector: 'app-set-password',
    imports: [FormsModule, IconComponent, BrandMarkComponent],
    template: `
        <div class="login-wrap">
            <header class="auth-bar">
                <a class="auth-brand" routerLink="/">
                    <app-brand-mark [size]="28" />
                    <span>Campus Placement<span class="brand-sub">Placement platform</span></span>
                </a>
            </header>
            <div class="login-card" style="width: min(520px, 100%)">
                <h1>Set your password</h1>
                <p class="muted" style="margin-top: 8px">
                    You signed in with the temporary password your college gave you. Choose your own now;
                    the temporary one stops working as soon as you do.
                </p>
                @if (problem()) { <div class="notice bad" style="margin: 14px 0">{{ problem() }}</div> }
                <label class="field">
                    <span class="label">New password</span>
                    <input class="input" type="password" [(ngModel)]="password" name="password" placeholder="At least 6 characters" (keyup.enter)="save()" />
                </label>
                <label class="field">
                    <span class="label">Repeat it</span>
                    <input class="input" type="password" [(ngModel)]="again" name="again" placeholder="Same password again" (keyup.enter)="save()" />
                </label>
                <button type="button" class="btn block" [disabled]="busy()" (click)="save()">
                    <app-icon name="save"></app-icon>{{ busy() ? 'Saving...' : 'Save and continue' }}
                </button>
                <p class="tiny muted" style="margin-top: 12px">Signed in as <strong>{{ auth.user()?.name || auth.user()?.email }}</strong>@if (!auth.user()?.email) { <span> · no email on file, you sign in with your roll number</span> }</p>
            </div>
        </div>
    `,
})
export class SetPasswordComponent {
    private readonly api = inject(ApiService);
    readonly auth = inject(AuthService);
    readonly theme = inject(ThemeService);
    private readonly router = inject(Router);

    password = '';
    again = '';
    readonly busy = signal(false);
    readonly problem = signal('');

    save(): void {
        this.problem.set('');
        if (this.password.length < 6) { this.problem.set('Password needs at least 6 characters.'); return; }
        if (this.password !== this.again) { this.problem.set('The two passwords do not match.'); return; }
        this.busy.set(true);
        this.api.setPassword(this.password).subscribe({
            next: () => {
                this.busy.set(false);
                this.auth.clearGate();
                this.router.navigateByUrl(this.auth.home());
            },
            error: (err) => { this.busy.set(false); this.problem.set(errorText(err)); },
        });
    }
}
