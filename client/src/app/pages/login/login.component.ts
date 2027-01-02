import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ThemeService } from '../../core/theme.service';
import { Tenant, homeFor } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { BusyDirective } from '../../core/busy.directive';
import { CodeStepComponent } from '../../core/code-step.component';
import { BrandMarkComponent } from '../../core/brand-mark.component';
import { RegisterComponent } from '../register/register.component';

@Component({
    selector: 'app-login',
    imports: [FormsModule, RouterLink, IconComponent, CodeStepComponent, RegisterComponent, BusyDirective, BrandMarkComponent],
    template: `
        <div class="login-wrap">
            <header class="land-top auth-landing-top">
                <a class="land-brand" routerLink="/" (click)="leave($event)">
                    <app-brand-mark class="brand-mark-svg" [size]="30" />
                    <span class="land-brand-text">Campus Placement<span class="brand-sub">Skill tests, drives and offers</span></span>
                </a>
                <nav class="land-nav" aria-label="Sections">
                    <a routerLink="/platform" (click)="leave($event)">Platform</a>
                    <a routerLink="/roles" (click)="leave($event)">Roles</a>
                    <a routerLink="/pipeline" (click)="leave($event)">Pipeline</a>
                    <a routerLink="/plans" (click)="leave($event)">Plans</a>
                    <a routerLink="/faq" (click)="leave($event)">FAQ</a>
                </nav>
                <div class="land-top-right">
                    <button type="button" class="btn ghost sm land-theme" (click)="theme.toggle()" [attr.aria-label]="theme.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'">{{ theme.theme() === 'dark' ? 'Light' : 'Dark' }}</button>
                    <a class="btn ghost sm" routerLink="/login" (click)="leave($event)">Sign in</a>
                    <a class="btn sm" routerLink="/register" (click)="leave($event)">Create account</a>
                </div>
            </header>
            <div class="auth-swap" [class.is-register]="mode() === 'register'">
                <aside class="auth-aside">
                    <div class="auth-aside-top">
                        <span class="auth-aside-brand"><app-brand-mark class="brand-mark-svg" [size]="30" /><span>Campus Placement<small>Placement platform</small></span></span>
                        <a routerLink="/" (click)="leave($event)">Back to home</a>
                    </div>
                    <div class="auth-aside-inner">
                        <span class="auth-eyebrow">Campus placement, end to end</span>
                        <h2>One pipeline for colleges, recruiters and students.</h2>
                        <p class="muted">Students prove a skill, the placement cell runs the drive, and recruiters see a shortlist they can trust.</p>
                        <ul class="auth-points">
                            <li><strong>Verified skill badges</strong><span class="tiny muted">A test score or the placement cell's review, never a self-claim.</span></li>
                            <li><strong>Drives with real eligibility</strong><span class="tiny muted">CGPA, backlogs, branch, skill badges and the general aptitude cutoff, checked before a student can apply.</span></li>
                            <li><strong>One pipeline, eight stages</strong><span class="tiny muted">Applied to offer accepted, with the aptitude gate enforced.</span></li>
                        </ul>
                        <div class="auth-roles">
                            @for (demo of demos; track demo.role) { <span class="chip">{{ demo.title }}</span> }
                        </div>
                    </div>
                </aside>

                <div class="auth-panel auth-panel--login">
                <div class="login-card">
                <div class="inline" style="justify-content: space-between">
                    <div>
                        <span class="auth-form-eyebrow">YOUR NEXT MOVE STARTS HERE</span>
                        <h1>Welcome back</h1>
                        <p class="muted" style="margin-top: 6px">Sign in with your college account, or explore a demo view.</p>
                    </div>

                </div>

                <div class="field" style="margin-top: 20px">
                    <label class="label" for="college">College</label>
                    <select id="college" class="select" [(ngModel)]="tenantId" name="tenantId">
                        @for (tenant of tenants(); track tenant.id) {
                            <option [value]="tenant.id">{{ tenant.name }}</option>
                        }
                    </select>
                </div>

                <div class="field">
                    <label class="label" for="email">Email or roll number</label>
                    <input id="email" class="input" name="email" [(ngModel)]="email" autocomplete="username" placeholder="you@college.edu or TIT2027001" />
                </div>
                <div class="field">
                    <label class="label" for="password">Password</label>
                    <input id="password" class="input" name="password" type="password" [(ngModel)]="password" autocomplete="current-password" placeholder="demo123" (keyup.enter)="submit()" />
                </div>

                @if (error()) {
                    <div class="notice bad" style="margin-bottom: 12px">{{ error() }}</div>
                }

                <button type="button" class="btn block" [appBusy]="busy()" (click)="submit()"><app-icon name="signin"></app-icon>{{ busy() ? 'Signing in...' : 'Sign in' }}</button>

                <button type="button"
                    class="demo-toggle"
                    [attr.aria-expanded]="demoOpen()"
                    (click)="demoOpen.set(!demoOpen())">
                    <span>Open a demo view</span>
                    <span class="demo-toggle-icon" aria-hidden="true">{{ demoOpen() ? '−' : '+' }}</span>
                </button>

                @if (demoOpen()) {
                    <div class="demo-grid" aria-label="Available demo views">
                        @for (demo of demos; track demo.role) {
                            <button type="button" class="demo-btn" [disabled]="busy()" (click)="openDemo(demo.role)">
                                <span>
                                    <span class="t">{{ demo.title }}</span>
                                    <span class="d" style="display: block">{{ demo.description }}</span>
                                </span>
                                <span class="spacer"></span>
                                <app-icon name="arrowright"></app-icon>
                            </button>
                        }
                    </div>
                }

                <p class="tiny muted auth-login-links">
                    <a routerLink="/reset-password">Forgot password?</a>
                    <span class="muted"> · </span>
                    <button type="button" class="linkish" (click)="useCode()">Use a code instead</button>
                </p>
                @if (codeFor()) {
                    <div class="divider">code sign-in</div>
                    <app-code-step [email]="codeFor()!" [hint]="codeHint()" [busy]="busy()" [reset]="codeTick()" (code)="checkCode($event)" (resend)="sendCode()"></app-code-step>
                    <p class="tiny muted" style="margin-top: 10px">
                        <button type="button" class="linkish" (click)="cancelCode()">Use a password instead</button>
                    </p>
                }

                <p class="auth-register-action">
                    <button type="button" class="auth-register-button" (click)="mode.set('register')"><span aria-hidden="true">＋</span> Register a demo account</button>
                </p>
                @if (demoOpen()) {
                    <p class="tiny muted" style="margin-top: 8px">
                        Demo password <strong>demo123</strong> for student&#64;demo.edu, tpo&#64;tapi.edu, hr&#64;nexa.example.com,
                        admin&#64;platform.edu and sneha.iyer&#64;mentors.edu.
                    </p>
                }
                </div>
                </div>

                <div class="auth-panel auth-panel--register">
                    <app-register [embedded]="true" (goLogin)="mode.set('login')" />
                </div>
            </div>
        </div>
    `,
})
export class LoginComponent implements OnInit {
    /** Leaving the page: the login form is short, so only the browser confirm when something is typed. */
    leave(event: Event) {
        const filled = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.login-card input, .login-card textarea'))
            .filter((el) => !['checkbox', 'radio', 'submit', 'button', 'file'].includes((el as HTMLInputElement).type || ''))
            .some((el) => (el.value || '').trim() !== '');
        if (filled && !window.confirm('Leave this page? What you typed will be lost.')) event.preventDefault();
    }

    readonly auth = inject(AuthService);
    readonly theme = inject(ThemeService);
    private readonly api = inject(ApiService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    /** 'login' shows the sign-in form beside the information panel; 'register' trades their places. */
    readonly mode = signal<'login' | 'register'>('login');
    readonly demoOpen = signal(false);
    readonly tenants = signal<Tenant[]>([]);
    readonly error = signal('');
    readonly busy = signal(false);
    tenantId = 't-tapi';
    email = '';
    password = '';

    readonly demos = [
        { role: 'student', title: 'Student', description: 'Profile, skills, jobs and applications' },
        { role: 'recruiter', title: 'Recruiter', description: 'Post drives, filter applicants and manage rounds' },
        { role: 'tpo', title: 'TPO / College Admin', description: 'Students, drives, pipeline and reports' },
        { role: 'super_admin', title: 'Super Admin', description: 'Colleges, mentors, plans and platform metrics' },
        { role: 'mentor', title: 'Mentor', description: 'Sessions, availability and payouts' },
    ];

    ngOnInit(): void {
        this.api.publicTenants().subscribe({
            next: (res) => this.tenants.set(res.tenants.filter((t) => t.status === 'active')),
            error: () => this.error.set('Could not load the college list.'),
        });
    }

    readonly codeFor = signal<string | null>(null);
    readonly codeHint = signal<string | null>(null);
    readonly codeTick = signal(0);
    private codePurpose: 'login' | 'register' = 'login';

    /** Sign in with a code instead of a password (college or recruiter accounts). */
    useCode(): void {
        const email = this.email.trim().toLowerCase();
        this.error.set('');
        if (!email) {
            this.error.set('Type your email or roll number above first, then choose "Use a code instead".');
            return;
        }
        this.codePurpose = 'login';
        this.sendCodeTo(email);
    }

    private sendCodeTo(email: string): void {
        this.busy.set(true);
        this.api.requestOtp(email, this.codePurpose).subscribe({
            next: (res: any) => {
                this.busy.set(false);
                this.codeFor.set(email);
                this.codeHint.set(res?.testHook ? String(res?.devCode || '') : null);
                this.codeTick.set(this.codeTick() + 1);
            },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
    }

    sendCode(): void {
        const email = this.codeFor();
        if (email) this.sendCodeTo(email);
    }

    checkCode(code: string): void {
        const email = this.codeFor();
        if (!email) return;
        this.busy.set(true);
        this.error.set('');
        this.auth.verifyOtp(email, this.codePurpose, code).subscribe({
            next: (session: any) => { this.busy.set(false); this.router.navigateByUrl(this.target(session)); },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
    }

    cancelCode(): void {
        this.codeFor.set(null);
        this.codeHint.set(null);
        this.error.set('');
    }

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

    submit(): void {
        if (!this.email || !this.password) {
            this.error.set('Enter your email or roll number and your password, or open a demo view.');
            return;
        }
        this.busy.set(true);
        this.error.set('');
        this.auth.login(this.email.trim(), this.password).subscribe({
            next: (session) => {
                // A temporary password only opens the set-a-new-password screen.
                if (session?.user?.mustSetPassword) { this.router.navigateByUrl('/set-password'); return; }
                this.router.navigateByUrl(this.target(session));
            },
            error: (err) => {
                this.busy.set(false);
                // A college that never confirmed its code: finish it here instead of
                // leaving him stuck on "account not verified".
                if (err?.error?.code === 'EMAIL_NOT_VERIFIED') {
                    this.codePurpose = 'register';
                    this.sendCodeTo(String(err.error.email || this.email).trim().toLowerCase());
                    return;
                }
                this.error.set(errorText(err));
            },
        });
    }

    /** A visitor sent here from a mentor session goes straight back to it. */
    private target(session: { user: { role: string }; subscription: { status: string } | null }): string {
        const next = this.route.snapshot.queryParamMap.get('next');
        if (next && next.startsWith('/')) return next;
        return this.landing(session);
    }

    /** A college on trial or an expired plan lands on the plan page first. */
    private landing(session: { user: { role: string }; subscription: { status: string } | null }): string {
        if (session.user.role === 'tpo' && session.subscription && ['trial', 'expired'].includes(session.subscription.status)) {
            return '/tpo/plan';
        }
        return homeFor(session.user.role as never);
    }

    openDemo(role: string): void {
        this.busy.set(true);
        this.error.set('');
        this.auth.demo(role, this.tenantId).subscribe({
            next: (session) => this.router.navigateByUrl(this.target(session)),
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }
}
