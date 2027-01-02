import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, tap } from 'rxjs';
import { ApiService } from './api.service';
import { Role, Session, Subscription, Tenant, User, homeFor } from './models';

const TOKEN_KEY = 'cpp.token.v2';

/** Holds the signed-in session: user, tenant and subscription. */
@Injectable({ providedIn: 'root' })
export class AuthService {
    private readonly api = inject(ApiService);
    private readonly router = inject(Router);

    private readonly tokenSignal = signal<string | null>(readToken());
    private readonly userSignal = signal<User | null>(null);
    private readonly tenantSignal = signal<Tenant | null>(null);
    private readonly subscriptionSignal = signal<Subscription | null>(null);

    readonly token = this.tokenSignal.asReadonly();
    readonly user = this.userSignal.asReadonly();
    readonly tenant = this.tenantSignal.asReadonly();
    readonly subscription = this.subscriptionSignal.asReadonly();
    readonly role = computed<Role | null>(() => this.userSignal()?.role ?? null);
    readonly signedIn = computed(() => !!this.userSignal() && !!this.tokenSignal());
    readonly accent = computed(() => this.tenantSignal()?.settings?.branding?.accent ?? this.tenantSignal()?.branding?.accent ?? '#4f46e5');
    readonly tenantName = computed(() => this.tenantSignal()?.name ?? 'Platform');
    /** The uploaded college logo, or null so every mark falls back to the short code. */
    readonly logoUrl = computed(() => {
        const tenant = this.tenantSignal();
        const branding = tenant?.settings?.branding ?? tenant?.branding;
        return branding?.logoUrl ?? null;
    });

    /** Runs before the first route so a stored token is resolved into a session. */
    async bootstrap(): Promise<void> {
        if (!this.tokenSignal()) return;
        try {
            await firstValueFrom(this.loadMe());
        } catch {
            this.clear();
        }
    }

    login(email: string, password: string) {
        return this.api.login(email, password).pipe(tap((session) => this.apply(session)));
    }

    demo(role: string, tenantId?: string) {
        return this.api.demo(role, tenantId).pipe(tap((session) => this.apply(session)));
    }

    registerCollege(body: unknown) {
        // A college registration answers with `requiresVerification` and no session:
        // the account is not usable until the emailed code is confirmed.
        return this.api.registerCollege(body).pipe(tap((session: any) => { if (session?.token) this.apply(session); }));
    }

    // A student or recruiter signup answers with `requiresVerification` and no session
    // when the machine can send mail: the account opens once the code is confirmed.
    registerStudent(body: unknown) {
        return this.api.registerStudent(body).pipe(tap((session: any) => { if (session?.token) this.apply(session); }));
    }

    registerRecruiter(body: unknown) {
        return this.api.registerRecruiter(body).pipe(tap((session: any) => { if (session?.token) this.apply(session); }));
    }

    /** Checks an emailed code; a confirmed registration or sign-in code carries a session. */
    verifyOtp(email: string, purpose: 'register' | 'reset' | 'login', code: string) {
        return this.api.verifyOtp(email, purpose, code).pipe(tap((res: any) => { if (res?.token) this.apply(res); }));
    }

    /** A mentor is created pending, so there is no session to apply. */
    registerMentor(body: unknown) {
        return this.api.registerMentor(body);
    }

    loadMe() {
        return this.api.me().pipe(tap((res) => {
            this.userSignal.set(res.user);
            this.tenantSignal.set(res.tenant);
            this.subscriptionSignal.set(res.subscription);
        }));
    }

    refresh() {
        this.loadMe().subscribe({ error: () => undefined });
    }

    signOut(): void {
        this.api.logout().subscribe({ error: () => undefined });
        this.clear();
        this.router.navigateByUrl('/login');
    }

    home(): string {
        return homeFor(this.role());
    }

    /** A temporary password is done: the account is normal again. */
    clearGate(): void {
        const current = this.userSignal();
        if (current) this.userSignal.set({ ...current, mustSetPassword: false });
    }

    /**
     * Updates the signed-in user in place, so a new photo reaches the header avatar
     * without a reload or a second /auth/me round trip.
     */
    patchUser(user: User | null | undefined): void {
        if (!user) return;
        const current = this.userSignal();
        this.userSignal.set({ ...(current || user), ...user } as User);
    }

    private apply(session: Session): void {
        try { localStorage.setItem(TOKEN_KEY, session.token); } catch { /* ignore */ }
        this.tokenSignal.set(session.token);
        this.userSignal.set(session.user);
        this.tenantSignal.set(session.tenant);
        this.subscriptionSignal.set(session.subscription);
    }

    private clear(): void {
        try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
        this.tokenSignal.set(null);
        this.userSignal.set(null);
        this.tenantSignal.set(null);
        this.subscriptionSignal.set(null);
    }
}

function readToken(): string | null {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
