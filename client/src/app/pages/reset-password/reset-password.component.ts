import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';
import { ThemeService } from '../../core/theme.service';
import { CodeStepComponent } from '../../core/code-step.component';
import { BrandMarkComponent } from '../../core/brand-mark.component';

/**
 * Password reset by emailed code: the address, then the six-digit code, then the
 * new password. The code goes to the address typed here, never anywhere else.
 */
@Component({
    selector: 'app-reset-password',
    imports: [FormsModule, RouterLink, IconComponent, CodeStepComponent, BrandMarkComponent],
    template: `
        <div class="login-wrap">
            <header class="auth-bar">
                <a class="auth-brand" routerLink="/">
                    <app-brand-mark class="brand-mark-svg" [size]="28" />
                    <span>Campus Placement<span class="brand-sub">Placement platform</span></span>
                </a>
                <span class="inline" style="gap: 8px">
                    <button type="button" class="btn ghost sm" (click)="theme.toggle()">
                        <app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'"></app-icon>{{ theme.theme() === 'dark' ? 'Light' : 'Dark' }}
                    </button>
                    <a class="btn ghost sm" routerLink="/login">Sign in</a>
                </span>
            </header>
            <div class="login-card" style="width: min(520px, 100%)">
                <div class="inline" style="justify-content: space-between">
                    <h1>Reset your password</h1>
                    <button type="button" class="btn ghost sm" (click)="theme.toggle()">
                        <app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'"></app-icon>{{ theme.theme() === 'dark' ? 'Light' : 'Dark' }}
                    </button>
                </div>

                @if (step() === 'email') {
                    <p class="muted" style="margin-top: 10px">
                        Enter the email you use for your college, or your roll number if the college did not take one. We send a six-digit code to the address on file.
                    </p>
                    @if (problem()) { <div class="notice bad" style="margin: 14px 0">{{ problem() }}</div> }
                    <label class="field">
                        <span class="label">Email or roll number</span>
                        <input class="input" type="text" [(ngModel)]="emailInput" name="email" placeholder="you@college.edu or TIT2027001" (keyup.enter)="request()" />
                    </label>
                    <button type="button" class="btn block" [disabled]="busy()" (click)="request()">
                        <app-icon name="submit"></app-icon>{{ busy() ? 'Sending...' : 'Email me a code' }}
                    </button>
                    <p class="tiny muted" style="margin-top: 12px"><a routerLink="/login">Back to sign in</a></p>
                }

                @if (step() === 'code') {
                    @if (problem()) { <div class="notice bad" style="margin: 14px 0">{{ problem() }}</div> }
                    <app-code-step [email]="emailInput" [busy]="busy()" [reset]="resetTick()" (code)="check($event)" (resend)="request(true)"></app-code-step>
                    <p class="tiny muted" style="margin-top: 12px"><button type="button" class="linkish" (click)="back()">Use a different address</button></p>
                }

                @if (step() === 'password') {
                    <p class="muted" style="margin-top: 10px">Set a new password for <strong>{{ emailInput }}</strong>.</p>
                    @if (problem()) { <div class="notice bad" style="margin: 14px 0">{{ problem() }}</div> }
                    <label class="field">
                        <span class="label">New password</span>
                        <input class="input" type="password" [(ngModel)]="password" name="password" placeholder="At least 6 characters" (keyup.enter)="save()" />
                    </label>
                    <button type="button" class="btn block" [disabled]="busy()" (click)="save()">
                        <app-icon name="submit"></app-icon>{{ busy() ? 'Saving...' : 'Set the new password' }}
                    </button>
                }

                @if (step() === 'done') {
                    <div class="notice ok" style="margin-top: 16px">Password updated. Sign in with the new one.</div>
                    <a class="btn block" routerLink="/login" style="margin-top: 12px">Go to sign in</a>
                }
            </div>
        </div>
    `,
})
export class ResetPasswordComponent implements OnInit {
    private readonly api = inject(ApiService);
    private readonly route = inject(ActivatedRoute);
    readonly theme = inject(ThemeService);

    emailInput = '';
    password = '';
    readonly step = signal<'email' | 'code' | 'password' | 'done'>('email');
    readonly busy = signal(false);
    readonly problem = signal('');
    readonly resetTick = signal(0);
    private resetToken = '';

    /**
     * A link from the reset mail carries ?token=. That token is proof enough, so the page
     * goes straight to the new-password step; the code route stays for people who start
     * from this page instead of from the mail.
     */
    ngOnInit(): void {
        const token = String(this.route.snapshot.queryParamMap.get('token') || '').trim();
        if (!token) return;
        this.busy.set(true);
        this.api.resetTokenInfo(token).subscribe({
            next: (res) => {
                this.busy.set(false);
                if (!res?.valid) {
                    this.problem.set('That reset link has expired or was already used. Ask for a new one below.');
                    return;
                }
                this.resetToken = token;
                this.emailInput = res.email || '';
                this.step.set('password');
            },
            error: () => { this.busy.set(false); this.problem.set('That reset link could not be checked. Ask for a new one below.'); },
        });
    }

    request(isResend = false): void {
        this.problem.set('');
        const identifier = this.emailInput.trim().toLowerCase();
        if (!identifier) { this.problem.set('Enter your email or roll number.'); return; }
        if (identifier.includes('@') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(identifier)) {
            this.problem.set('That email address is not complete.');
            return;
        }
        this.busy.set(true);
        this.api.requestOtp(identifier, 'reset').subscribe({
            next: (res: any) => {
                this.busy.set(false);
                // The server answers with the address the code actually went to, which
                // for a roll number is the one on file.
                this.emailInput = res?.email || identifier;
                this.step.set('code');
                this.resetTick.set(this.resetTick() + 1);
            },
            error: (err) => { this.busy.set(false); this.problem.set(this.plainError(err)); },
        });
    }

    check(code: string): void {
        this.problem.set('');
        this.busy.set(true);
        this.api.verifyOtp(this.emailInput.trim().toLowerCase(), 'reset', code).subscribe({
            next: (res: any) => {
                this.busy.set(false);
                this.resetToken = res?.resetToken || '';
                if (!this.resetToken) { this.problem.set('That code could not be used. Ask for a new one.'); return; }
                this.step.set('password');
            },
            error: (err) => { this.busy.set(false); this.problem.set(this.plainError(err)); },
        });
    }

    save(): void {
        this.problem.set('');
        if (this.password.length < 6) { this.problem.set('Password needs at least 6 characters.'); return; }
        this.busy.set(true);
        this.api.resetPassword(this.resetToken, this.password).subscribe({
            next: () => { this.busy.set(false); this.step.set('done'); },
            error: (err) => { this.busy.set(false); this.problem.set(this.plainError(err)); },
        });
    }

    back(): void {
        this.step.set('email');
        this.problem.set('');
    }

    /** Plain words for the cases people actually hit. */
    private plainError(err: any): string {
        const code = err?.error?.code;
        if (code === 'EMAIL_NOT_CONFIGURED') {
            return 'This server is not set up to send email yet. Add the mail settings (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM) to server/.env locally, or to the Environment Variables of the Vercel project, and try again.';
        }
        if (code === 'EMAIL_SEND_FAILED') return 'The mail server did not accept the message. Check the SMTP settings and try again.';
        const message = errorText(err);
        if (/wrong or has expired/i.test(message)) return 'That code is wrong or has expired. Ask for a new one.';
        return message;
    }
}
