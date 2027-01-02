import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiService, Payment, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Plan, Subscription, TenantUsage } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { PaymentSuccessComponent } from '../../core/payment-success.component';
import { PaymentsListComponent } from '../../core/payments-list.component';
import { BusyDirective } from '../../core/busy.directive';

@Component({
    selector: 'app-tpo-plan',
    imports: [IconComponent, PaymentSuccessComponent, PaymentsListComponent, BusyDirective],
    template: `
        <div class="page-head">
            <div>
                <h1>Plans & billing</h1>
                <p class="sub">{{ auth.tenantName() }} · what your college is on, and what each tier includes.</p>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }
        <app-payment-success [payment]="payment()" />

        <div class="split" style="margin-bottom: 18px">
            <div class="card">
                <div class="card-head">
                    <h2>Current plan</h2>
                    <span class="right chip" [class.warn]="sub()?.status !== 'active'" [class.ok]="sub()?.status === 'active'">
                        {{ sub()?.status === 'active' ? 'Active' : sub()?.status === 'trial' ? 'Free trial' : 'Expired' }}
                    </span>
                </div>
                <div class="card-body">
                    <div class="inline" style="justify-content: space-between; align-items: flex-end">
                        <div>
                            <div style="font-size: clamp(28.6px, calc(26px + 0.18vw), 32.5px); font-weight: 700; letter-spacing: -.03em">{{ currentPlan()?.name || 'No plan' }}</div>
                            <div class="tiny muted">
                                @if (sub()?.status === 'active') { Renews {{ sub()?.endDate?.slice(0, 10) }} }
                                @else if (sub()?.status === 'trial') { Trial ends {{ sub()?.endDate?.slice(0, 10) }} }
                                @else { Plan expired {{ sub()?.endDate?.slice(0, 10) }} }
                            </div>
                        </div>
                        <div class="chip accent">{{ currentPlan()?.priceYearly ? '₹' + currentPlan()?.priceYearly + '/year' : 'Free' }}</div>
                    </div>
                    @if (sub()?.status === 'trial' && requestedName()) {
                        <div class="notice accent" style="margin-top: 12px">
                            You asked for the {{ requestedName() }} plan at registration. Activate it below to move off the trial.
                        </div>
                    }
                    @if (sub()?.status === 'expired') {
                        <div class="notice bad" style="margin-top: 12px">
                            The plan has expired, so the college is read-only. Activate a plan to restore access.
                        </div>
                    }
                </div>
            </div>

            <div class="card">
                <div class="card-head"><h2>What your plan allows</h2></div>
                <div class="card-body stack">
                    @for (row of usageRows(); track row.label) {
                        <div>
                            <div class="inline" style="justify-content: space-between">
                                <span class="tiny">{{ row.label }}</span>
                                <span class="tiny mono">{{ row.used }} / {{ row.limit >= 9999 ? 'Unlimited' : row.limit }}</span>
                            </div>
                            <div class="meter" style="margin-top: 5px" [class.warn]="row.percent >= 80" [class.ok]="row.percent < 50">
                                <span [style.width.%]="row.percent"></span>
                            </div>
                        </div>
                    }
                </div>
            </div>
        </div>

        <h2 style="margin-bottom: 12px">Every tier</h2>
        <div class="grid g4">
            @for (plan of plans(); track plan.id) {
                <div class="card" [style.border-color]="plan.id === sub()?.planId ? 'var(--cpp-accent)' : null">
                    <div class="card-head">
                        <h2>{{ plan.name }}</h2>
                        @if (plan.id === sub()?.planId) { <span class="right chip accent">Current</span> }
                    </div>
                    <div class="card-body">
                        <div style="font-size: clamp(24.2px, calc(22px + 0.18vw), 27.5px); font-weight: 700; letter-spacing: -.03em">
                            {{ plan.priceYearly ? '₹' + plan.priceYearly.toLocaleString('en-IN') : 'Free' }}
                            <span class="tiny muted" style="font-weight: 500">{{ plan.priceYearly ? '/year' : '' }}</span>
                        </div>
                        <div class="tiny muted" style="margin-bottom: 10px">{{ plan.targetAudience }}</div>

                        <div class="stack" style="gap: 6px">
                            <div class="inline" style="justify-content: space-between"><span class="tiny muted">Students</span><span class="tiny mono">{{ plan.maxStudents >= 9999 ? 'Unlimited' : 'Up to ' + plan.maxStudents }}</span></div>
                            <div class="inline" style="justify-content: space-between"><span class="tiny muted">Admin / TPO users</span><span class="tiny mono">{{ plan.maxAdminUsers >= 9999 ? 'Unlimited' : plan.maxAdminUsers }}</span></div>
                            <div class="inline" style="justify-content: space-between"><span class="tiny muted">Active drives / year</span><span class="tiny mono">{{ plan.maxDrives >= 9999 ? 'Unlimited' : plan.maxDrives }}</span></div>
                            <div class="inline" style="justify-content: space-between"><span class="tiny muted">Skill verification</span><span class="tiny mono">{{ plan.skillVerification }}</span></div>
                            <div class="inline" style="justify-content: space-between"><span class="tiny muted">Branding</span><span class="tiny mono">{{ plan.branding }}</span></div>
                            <div class="inline" style="justify-content: space-between"><span class="tiny muted">Reports</span><span class="tiny mono">{{ plan.reports }}</span></div>
                            <div class="inline" style="justify-content: space-between"><span class="tiny muted">Billing cycle</span><span class="tiny mono">{{ plan.billingCycle }}</span></div>
                        </div>

                        <div style="margin-top: 12px">
                            @if (plan.id === sub()?.planId && sub()?.status === 'active') {
                                <button type="button" class="btn ghost block" disabled><app-icon name="plans"></app-icon>Your plan</button>
                            } @else {
                                <button type="button" class="btn block" (click)="activate(plan)">
                                    <app-icon name="plans"></app-icon>{{ plan.id === sub()?.planId ? 'Activate plan' : 'Switch to ' + plan.name }}
                                </button>
                            }
                        </div>
                    </div>
                </div>
            }
        </div>

        <p class="tiny muted" style="margin-top: 14px">
            Activation is simulated for this project: no payment gateway is called, and the plan applies immediately.
        </p>

        <app-payments-list [newPayment]="payment()" />
    `,
})
export class TpoPlanComponent implements OnInit {
    readonly payment = signal<Payment | null>(null);
    readonly auth = inject(AuthService);
    private readonly api = inject(ApiService);
    readonly plans = signal<Plan[]>([]);
    readonly sub = signal<Subscription | null>(null);
    readonly usage = signal<TenantUsage | null>(null);
    readonly error = signal('');
    readonly message = signal('');

    ngOnInit(): void {
        this.load();
        this.api.publicPlans().subscribe({ next: (res) => this.plans.set(res.plans) });
    }

    load(): void {
        this.api.tenant().subscribe({
            next: (res) => { this.sub.set(res.tenant.subscription ?? null); this.usage.set(res.usage); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    currentPlan(): Plan | undefined {
        return this.plans().find((p) => p.id === this.sub()?.planId);
    }

    requestedName(): string {
        const id = this.sub()?.requestedPlanId;
        return this.plans().find((p) => p.id === id)?.name ?? '';
    }

    usageRows(): { label: string; used: number; limit: number; percent: number }[] {
        const plan = this.currentPlan();
        const usage = this.usage();
        if (!plan || !usage) return [];
        const row = (label: string, used: number, limit: number) => ({
            label, used, limit, percent: limit >= 9999 ? Math.min(100, Math.round((used / 100) * 100)) : Math.min(100, Math.round((used / Math.max(1, limit)) * 100)),
        });
        return [
            row('Students', usage.students, plan.maxStudents),
            row('Active drives', usage.drives, plan.maxDrives),
            row('Admin / TPO users', usage.tpoUsers, plan.maxAdminUsers),
        ];
    }

    activate(plan: Plan): void {
        this.error.set('');
        this.api.activateOwnPlan(plan.id).subscribe({
            next: (res) => {
                this.sub.set(res.subscription);
                this.usage.set(res.usage);
                this.payment.set(res.payment || null);
                this.message.set(`${plan.name} plan activated (simulated payment). The new limits apply now.`);
                this.auth.refresh();
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
