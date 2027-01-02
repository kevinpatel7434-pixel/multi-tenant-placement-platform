import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ThemeService } from '../../core/theme.service';
import { normalizeEmail } from '../../core/email';
import { Plan, Tenant, homeFor } from '../../core/models';
import { CollegeOption } from '../../core/api.service';
import { IconComponent } from '../../core/icon.component';
import { BusyDirective } from '../../core/busy.directive';
import { CodeStepComponent } from '../../core/code-step.component';
import { BrandMarkComponent } from '../../core/brand-mark.component';

@Component({
    selector: 'app-register',
    imports: [FormsModule, RouterLink, IconComponent, CodeStepComponent, BusyDirective, BrandMarkComponent],
    template: `
        <div [class.login-wrap]="!embedded">
            @if (!embedded) {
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
            }
            @if (!embedded) {
                <aside class="auth-standalone-aside">
                    <span class="auth-eyebrow">A better start to every placement season</span>
                    <h2>Bring your campus hiring journey together.</h2>
                    <p>Set up your space, connect with the right people and turn verified skills into real opportunities.</p>
                    <ul class="auth-points">
                        <li><strong>Made for your role</strong><span class="tiny">A clear setup for colleges, students, recruiters and mentors.</span></li>
                        <li><strong>Skills that stand out</strong><span class="tiny">Build a stronger profile with verified assessments and resumes.</span></li>
                        <li><strong>From application to offer</strong><span class="tiny">Keep every step of the placement journey in one place.</span></li>
                    </ul>
                </aside>
            }
            <div class="auth-standalone-panel" [class.auth-standalone-panel--embedded]="embedded">
            <div class="login-card auth-register-card" [class.auth-embedded]="embedded" [style.width]="embedded ? '100%' : 'min(620px, 100%)'">
                <div class="inline" style="justify-content: space-between">
                    <div>
                        <h1>Create an account</h1>
                        <p class="muted" style="margin-top: 6px">{{ mode() === 'college' ? 'Register your college and set up its placement account.' : mode() === 'student' ? 'Create your student profile with your college details.' : mode() === 'recruiter' ? 'Create a recruiter account and choose partner colleges.' : 'Apply to mentor students with your experience.' }}</p>
                    </div>

                </div>

                @if (!verifyFor()) {
                <div class="field auth-register-type">
                    <label class="label" for="registration-mode">Account type</label>
                    <select id="registration-mode" class="select" [ngModel]="mode()" (ngModelChange)="setMode($event)" name="registrationMode">
                        <option value="college">Register a college</option>
                        <option value="student">Register as a student</option>
                        <option value="recruiter">Register as a recruiter</option>
                        <option value="mentor">Register as a mentor</option>
                    </select>
                </div>
                }

                @if (error()) { <div class="notice bad" style="margin-bottom: 12px">{{ error() }}</div> }

                @if (verifyFor()) {
                    <app-code-step [email]="verifyFor()!" [hint]="verifyHint()" [busy]="busy()" [reset]="verifyTick()" (code)="checkCode($event)" (resend)="resendCode()"></app-code-step>
                    <p class="tiny muted" style="margin-top: 12px">
                        <button type="button" class="linkish" (click)="verifyFor.set(null); verifyHint.set(null)">Use a different email</button>
                    </p>
                }

                @if (mode() === 'college' && !verifyFor()) {
                    <div class="row">
                        <div class="field"><label class="label">College name</label><input class="input" [(ngModel)]="college.name" name="cname" placeholder="Olpad Institute of Technology" /></div>
                        <div class="field"><label class="label">Short code</label><input class="input" [(ngModel)]="college.code" name="code" maxlength="8" placeholder="OLP" /></div>
                    </div>
                    <div class="row">
                        <div class="field">
                            <label class="label">Placement officer email</label>
                            <input class="input" [(ngModel)]="college.contactEmail" name="cemail" placeholder="tpo@olpad.edu" (blur)="completeCollegeEmail()" />
                            <p class="tiny muted" style="margin-top: 5px">Type just the name and &#64;gmail.com is added. Type a different domain to keep it.</p>
                        </div>
                        <div class="field"><label class="label">Password</label><input class="input" type="password" [(ngModel)]="college.password" name="cpass" placeholder="At least 6 characters" /></div>
                    </div>
                    <div class="field">
                        <label class="label">Plan you want after the trial</label>
                        <select class="select" [(ngModel)]="college.planId" name="cplan">
                            @for (plan of plans(); track plan.id) { <option [value]="plan.id">{{ plan.name }} · ₹{{ plan.priceYearly }}/year</option> }
                        </select>
                    </div>
                    <div class="field">
                        <label class="label">College logo <span class="tiny muted">(optional)</span></label>
                        <div class="inline">
                            @if (logoPreview(); as preview) {
                                <img class="college-mark lg" [src]="preview" alt="Chosen logo" />
                            } @else {
                                <span class="college-mark lg fallback">{{ college.code || 'CPP' }}</span>
                            }
                            <button type="button" class="btn ghost sm" (click)="logoInput.click()"><app-icon name="upload"></app-icon>{{ logoFile() ? 'Choose another' : 'Choose logo' }}</button>
                            @if (logoFile()) { <button type="button" class="btn ghost sm" (click)="clearLogo()">Remove</button> }
                        </div>
                        <input #logoInput type="file" accept="image/png,image/jpeg,image/webp" hidden (change)="pickLogo($event)" />
                        <p class="tiny muted" style="margin-top: 5px">PNG, JPEG or WebP, up to 1 MB. Without one, the short code is the college mark.</p>
                    </div>
                    <div class="notice accent" style="margin-bottom: 14px">
                        Every new college starts on the 30-day free trial with its own isolated data. The plan you pick is what the platform admin activates when the trial ends.
                    </div>
                    <button type="button" class="btn block" [appBusy]="busy()" (click)="submitCollege()"><app-icon name="add"></app-icon>{{ busy() ? 'Creating college...' : 'Create college account' }}</button>
                } @else if (mode() === 'recruiter') {
                    <div class="row">
                        <div class="field"><label class="label">Company name</label><input class="input" [(ngModel)]="recruiter.companyName" name="rcompany" placeholder="Brightline Retail" /></div>
                        <div class="field"><label class="label">Company website</label><input class="input" [(ngModel)]="recruiter.website" name="rweb" placeholder="brightline.com" /></div>
                    </div>
                    <div class="row">
                        <div class="field"><label class="label">Your name</label><input class="input" [(ngModel)]="recruiter.name" name="rname" placeholder="Kabir Sheth" /></div>
                        <div class="field"><label class="label">Work email</label><input class="input" [(ngModel)]="recruiter.email" name="remail" placeholder="hiring@brightline.com" (blur)="completeRecruiterEmail()" /></div>
                        <div class="field"><label class="label">Password</label><input class="input" type="password" [(ngModel)]="recruiter.password" name="rpass" placeholder="At least 6 characters" /></div>
                    </div>
                    <div class="field">
                        <label class="label">Colleges you want to hire from</label>
                        <input class="input" [(ngModel)]="collegeQuery" name="rquery" placeholder="Search by college name or city" />
                        <div class="college-picker">
                            @for (c of filteredColleges(); track c.id) {
                                <button type="button" class="college-row" [class.on]="picked(c.id)" (click)="toggleCollege(c.id)">
                                    <span class="tick">{{ picked(c.id) ? '✓' : '' }}</span>
                                    <span class="cname">{{ c.name }}</span>
                                    <span class="ccity">{{ c.city }}</span>
                                </button>
                            } @empty {
                                <div class="empty">No college matches that search.</div>
                            }
                        </div>
                        <p class="tiny muted" style="margin-top: 6px">
                            {{ recruiter.tenantIds.length }} selected. Each college's placement officer approves you separately; you can post drives only where you are approved.
                        </p>
                    </div>
                    <button type="button" class="btn block" [appBusy]="busy()" (click)="submitRecruiter()"><app-icon name="add"></app-icon>{{ busy() ? 'Creating account...' : 'Create recruiter account' }}</button>
                } @else if (mode() === 'mentor') {
                    @if (waiting()) {
                        <div class="notice accent" style="margin-bottom: 14px">
                            <strong>Application sent.</strong>
                            <p style="margin-top: 6px">{{ waitingMessage() }}</p>
                        </div>
                        <p class="tiny muted" style="margin-bottom: 14px">
                            You can close this page. Once the platform administrator approves the account, sign in with
                            {{ mentor.email }} and add your availability slots. Students only see an approved mentor.
                        </p>
                        @if (embedded) {
                            <button type="button" class="btn ghost block" (click)="goLogin.emit()"><app-icon name="signin"></app-icon>Back to sign in</button>
                        } @else {
                            <a class="btn ghost block" routerLink="/login"><app-icon name="signin"></app-icon>Back to sign in</a>
                        }
                    } @else {
                        <div class="row">
                            <div class="field"><label class="label">Your name</label><input class="input" [(ngModel)]="mentor.name" name="mname" placeholder="Ananya Rao" /></div>
                            <div class="field"><label class="label">Email</label><input class="input" [(ngModel)]="mentor.email" name="memail" placeholder="you@example.com" (blur)="completeMentorEmail()" /></div>
                            <div class="field"><label class="label">Password</label><input class="input" type="password" [(ngModel)]="mentor.password" name="mpass" placeholder="At least 6 characters" /></div>
                        </div>
                        <div class="row">
                            <div class="field">
                                <label class="label">Subjects you can mentor in</label>
                                <input class="input" [(ngModel)]="mentor.expertise" name="mexpertise" placeholder="Aptitude, System design, SQL" />
                                <p class="tiny muted" style="margin-top: 5px">Comma separated, up to six.</p>
                            </div>
                            <div class="field">
                                <label class="label">Session fee (₹)</label>
                                <input class="input" type="number" [(ngModel)]="mentor.ratePerSession" name="mrate" placeholder="600" />
                                <p class="tiny muted" style="margin-top: 5px">What a student pays you for one session. The platform keeps 15%.</p>
                            </div>
                        </div>
                        <div class="field">
                            <label class="label">What you teach</label>
                            <textarea class="input" rows="3" [(ngModel)]="mentor.bio" name="mbio" placeholder="Aptitude trainer for campus drives: shortcuts, timed sets and the pattern behind the paper."></textarea>
                        </div>
                        <div class="notice accent" style="margin-bottom: 14px">
                            New mentors are reviewed by the platform administrator before they are listed. Sessions are paid in simulated escrow: no money moves in this build.
                        </div>
                        <button type="button" class="btn block" [appBusy]="busy()" (click)="submitMentor()"><app-icon name="add"></app-icon>{{ busy() ? 'Sending application...' : 'Apply to mentor' }}</button>
                    }
                } @else if (!verifyFor()) {
                    <div class="field">
                        <label class="label">Your college</label>
                        <select class="select" [(ngModel)]="student.tenantId" name="stenant">
                            @for (tenant of tenants(); track tenant.id) { <option [value]="tenant.id">{{ tenant.name }}</option> }
                        </select>
                    </div>
                    <div class="row">
                        <div class="field"><label class="label">Full name</label><input class="input" [(ngModel)]="student.name" name="sname" placeholder="Aarav Mehta" /></div>
                        <div class="field"><label class="label">Roll number</label><input class="input" [(ngModel)]="student.rollNo" name="roll" placeholder="TIT2027101" /></div>
                    </div>
                    <div class="row">
                        <div class="field">
                            <label class="label">Branch</label>
                            <select class="select" [(ngModel)]="student.branch" name="branch">
                                @for (branch of branches; track branch) { <option [value]="branch">{{ branch }}</option> }
                            </select>
                        </div>
                        <div class="field"><label class="label">Graduation year</label><input class="input" type="number" [(ngModel)]="student.gradYear" name="year" /></div>
                        <div class="field"><label class="label">CGPA</label><input class="input" type="number" step="0.1" [(ngModel)]="student.cgpa" name="cgpa" /></div>
                        <div class="field"><label class="label">Active backlogs</label><input class="input" type="number" [(ngModel)]="student.backlogs" name="backlogs" /></div>
                    </div>
                    <div class="row">
                        <div class="field">
                            <label class="label">Email</label>
                            <input class="input" [(ngModel)]="student.email" name="semail" placeholder="you@college.edu" (blur)="completeStudentEmail()" />
                            <p class="tiny muted" style="margin-top: 5px">Type just the name and &#64;gmail.com is added. Type a different domain to keep it.</p>
                        </div>
                        <div class="field"><label class="label">Password</label><input class="input" type="password" [(ngModel)]="student.password" name="spass" placeholder="At least 6 characters" /></div>
                    </div>
                    <button type="button" class="btn block" [appBusy]="busy()" (click)="submitStudent()"><app-icon name="add"></app-icon>{{ busy() ? 'Creating account...' : 'Create student account' }}</button>
                }

                <p class="tiny muted" style="margin-top: 14px">
                    Already registered?
                    @if (embedded) {
                        <button type="button" class="btn ghost sm" (click)="goLogin.emit()"><app-icon name="signin"></app-icon>Sign in</button>
                    } @else {
                        <a class="btn ghost sm" routerLink="/login"><app-icon name="signin"></app-icon>Sign in</a>
                    }
                </p>
            </div>
            </div>
        </div>
    `,
})
export class RegisterComponent implements OnInit {
    /** Inside the sign-in page's sliding panel: no page chrome, no back bar. */
    @Input() embedded = false;
    @Output() goLogin = new EventEmitter<void>();
    /** Leaving mid-signup loses the form, so ask first when anything has been typed. */
    leave(event: Event) {
        const filled = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.login-card input, .login-card textarea'))
            .filter((el) => !['checkbox', 'radio', 'submit', 'button', 'file'].includes((el as HTMLInputElement).type || ''))
            .some((el) => (el.value || '').trim() !== '');
        if (filled && !window.confirm('Leave this page? Your signup form will be lost.')) event.preventDefault();
    }

    readonly auth = inject(AuthService);
    readonly theme = inject(ThemeService);
    private readonly api = inject(ApiService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    readonly mode = signal<'college' | 'student' | 'recruiter' | 'mentor'>('college');
    readonly waiting = signal(false);
    readonly waitingMessage = signal('');
    readonly colleges = signal<CollegeOption[]>([]);
    collegeQuery = '';
    readonly plans = signal<Plan[]>([]);
    readonly tenants = signal<Tenant[]>([]);
    readonly error = signal('');
    readonly busy = signal(false);
    readonly branches = ['CSE', 'IT', 'ECE', 'MECH', 'CIVIL', 'DESIGN', 'BCOM', 'BBA'];

    college = { name: '', code: '', contactEmail: '', password: '', planId: 'plan-standard' };
    readonly logoFile = signal<File | null>(null);
    readonly logoPreview = signal<string | null>(null);

    pickLogo(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0] || null;
        if (!file) return;
        if (file.size > 1024 * 1024) {
            this.error.set('Logo must be 1 MB or smaller.');
            input.value = '';
            return;
        }
        this.logoFile.set(file);
        const reader = new FileReader();
        reader.onload = () => this.logoPreview.set(String(reader.result || ''));
        reader.readAsDataURL(file);
    }

    clearLogo(): void {
        this.logoFile.set(null);
        this.logoPreview.set(null);
    }
    student = { tenantId: 't-tapi', name: '', rollNo: '', branch: 'CSE', gradYear: 2027, cgpa: 7.5, backlogs: 0, email: '', password: '' };
    recruiter = { companyName: '', website: '', name: '', email: '', password: '', tenantIds: [] as string[] };
    mentor = { name: '', email: '', password: '', expertise: '', ratePerSession: 600, bio: '' };

    ngOnInit(): void {
        // The landing page links straight to the mentor form.
        if (this.route.snapshot.queryParamMap.get('as') === 'mentor') this.mode.set('mentor');
        this.api.publicTenants().subscribe({ next: (res) => this.tenants.set(res.tenants.filter((t) => t.status === 'active')) });
        this.api.publicPlans().subscribe({ next: (res) => this.plans.set(res.plans), error: () => undefined });
        this.api.publicColleges().subscribe({ next: (res) => this.colleges.set(res.colleges), error: () => undefined });
    }

    setMode(mode: 'college' | 'student' | 'recruiter' | 'mentor'): void { this.mode.set(mode); this.error.set(''); }

    filteredColleges(): CollegeOption[] {
        const q = this.collegeQuery.trim().toLowerCase();
        const rows = this.colleges();
        if (!q) return rows;
        return rows.filter((c) => c.name.toLowerCase().includes(q) || (c.city || '').toLowerCase().includes(q));
    }
    picked(id: string): boolean { return this.recruiter.tenantIds.includes(id); }
    toggleCollege(id: string): void {
        this.recruiter.tenantIds = this.picked(id) ? this.recruiter.tenantIds.filter((x) => x !== id) : [...this.recruiter.tenantIds, id];
    }
    completeRecruiterEmail(): void { this.recruiter.email = normalizeEmail(this.recruiter.email); }

    completeMentorEmail(): void { this.mentor.email = normalizeEmail(this.mentor.email); }

    completeCollegeEmail(): void { this.college.contactEmail = normalizeEmail(this.college.contactEmail); }

    completeStudentEmail(): void { this.student.email = normalizeEmail(this.student.email); }

    readonly verifyFor = signal<string | null>(null);
    readonly verifyHint = signal<string | null>(null);
    readonly verifyTick = signal(0);
    private pendingEmail = '';

    /** Which form is waiting on a code, so the right thing happens once it lands. */
    private pendingRole: 'college' | 'student' | 'recruiter' | 'mentor' = 'college';

    checkCode(code: string): void {
        this.busy.set(true);
        this.error.set('');
        this.auth.verifyOtp(this.pendingEmail, 'register', code).subscribe({
            next: (res: any) => {
                this.busy.set(false);
                if (this.pendingRole === 'college') {
                    const file = this.logoFile();
                    if (!file) { this.router.navigateByUrl('/tpo/plan'); return; }
                    this.api.uploadCollegeLogo(file).subscribe({
                        next: () => this.router.navigateByUrl('/tpo/plan'),
                        error: () => this.router.navigateByUrl('/tpo/plan'),
                    });
                    return;
                }
                if (this.pendingRole === 'mentor') {
                    // A confirmed address only gets a mentor into the review queue.
                    this.verifyFor.set(null);
                    this.verifyHint.set(null);
                    this.waitingMessage.set('Your address is confirmed. The platform administrator reviews new mentor profiles before they are listed, and you can sign in once it is approved.');
                    this.waiting.set(true);
                    return;
                }
                const role = res?.user?.role;
                this.router.navigateByUrl(role ? homeFor(role) : '/login');
            },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
    }

    /** A signup that waits for its code: show the six boxes and remember who it was. */
    private startVerify(res: any, role: 'student' | 'recruiter' | 'mentor'): void {
        this.pendingRole = role;
        this.pendingEmail = res?.email || '';
        this.verifyFor.set(this.pendingEmail);
        this.verifyHint.set(res?.testHook ? String(res?.devCode || '') : null);
        this.verifyTick.set(this.verifyTick() + 1);
        this.busy.set(false);
    }

    resendCode(): void {
        this.busy.set(true);
        this.error.set('');
        this.api.requestOtp(this.pendingEmail, 'register').subscribe({
            next: (res: any) => {
                this.busy.set(false);
                this.verifyHint.set(res?.testHook ? String(res?.devCode || '') : null);
                this.verifyTick.set(this.verifyTick() + 1);
            },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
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

    submitCollege(): void {
        this.busy.set(true);
        this.error.set('');
        this.auth.registerCollege({
            collegeName: this.college.name, code: this.college.code,
            contactEmail: normalizeEmail(this.college.contactEmail), password: this.college.password, planId: this.college.planId,
        }).subscribe({
            next: (res: any) => {
                // The account is created but not usable yet: the code went to the
                // address on this form, and the page waits for it.
                this.pendingRole = 'college';
                if (res?.requiresVerification) {
                    this.busy.set(false);
                    this.pendingEmail = res.email || normalizeEmail(this.college.contactEmail);
                    this.verifyFor.set(this.pendingEmail);
                    this.verifyHint.set(res?.testHook ? String(res?.devCode || '') : null);
                    this.verifyTick.set(this.verifyTick() + 1);
                    return;
                }
                this.finishCollege();
            },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
    }

    /** The account exists now, so the logo goes up the same route a college uses later
     *  from its own settings. A failed upload must not lose the account. */
    private finishCollege(): void {
        const file = this.logoFile();
        if (!file) { this.router.navigateByUrl('/tpo/plan'); return; }
        this.api.uploadCollegeLogo(file).subscribe({
            next: () => this.router.navigateByUrl('/tpo/plan'),
            error: () => this.router.navigateByUrl('/tpo/plan'),
        });
    }

    submitRecruiter(): void {
        this.busy.set(true);
        this.error.set('');
        this.auth.registerRecruiter({ ...this.recruiter, email: normalizeEmail(this.recruiter.email) }).subscribe({
            next: (res: any) => {
                if (res?.requiresVerification) { this.startVerify(res, 'recruiter'); return; }
                this.busy.set(false);
                this.router.navigateByUrl('/recruiter');
            },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
    }

    submitMentor(): void {
        this.busy.set(true);
        this.error.set('');
        this.auth.registerMentor({
            name: this.mentor.name,
            email: normalizeEmail(this.mentor.email),
            password: this.mentor.password,
            expertise: this.mentor.expertise.split(',').map((s) => s.trim()).filter(Boolean),
            ratePerSession: Number(this.mentor.ratePerSession),
            bio: this.mentor.bio,
        }).subscribe({
            next: (res: any) => {
                if (res?.requiresVerification) { this.startVerify(res, 'mentor'); return; }
                this.busy.set(false);
                this.waitingMessage.set(res.message);
                this.waiting.set(true);
            },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
    }

    submitStudent(): void {
        this.busy.set(true);
        this.error.set('');
        this.auth.registerStudent({ ...this.student, email: normalizeEmail(this.student.email) }).subscribe({
            next: (session: any) => {
                if (session?.requiresVerification) { this.startVerify(session, 'student'); return; }
                this.busy.set(false);
                this.router.navigateByUrl(homeFor(session.user.role));
            },
            error: (err) => { this.busy.set(false); this.error.set(this.plainError(err)); },
        });
    }
}
