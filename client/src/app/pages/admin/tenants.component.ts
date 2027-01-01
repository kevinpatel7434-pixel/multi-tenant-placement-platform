import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, errorText } from '../../core/api.service';
import { Plan, Tenant } from '../../core/models';
import { IconComponent } from '../../core/icon.component';

@Component({
    selector: 'app-admin-tenants',
    imports: [FormsModule, IconComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Colleges & plans</h1>
                <p class="sub">Onboard a college, move it between plans, or suspend access.</p>
            </div>
            <div class="page-actions">
                <button type="button" class="btn ghost" (click)="showForm.set(!showForm())"><app-icon [name]="showForm() ? 'close' : 'add'"></app-icon>{{ showForm() ? 'Cancel' : 'Onboard college' }}</button>
            </div>
        </div>

        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }
        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        @if (showForm()) {
            <div class="card" style="margin-bottom: 16px">
                <div class="card-head"><h2>New college</h2></div>
                <div class="card-body">
                    <div class="row">
                        <div class="field"><label class="label">College name</label><input class="input" [(ngModel)]="form.name" name="name" placeholder="Olpad Institute of Technology" /></div>
                        <div class="field"><label class="label">Domain</label><input class="input" [(ngModel)]="form.domain" name="domain" placeholder="olpad.platform.edu" /></div>
                    </div>
                    <div class="row">
                        <div class="field"><label class="label">TPO name</label><input class="input" [(ngModel)]="form.tpoName" name="tpoName" placeholder="Hetal Parekh" /></div>
                        <div class="field"><label class="label">TPO email</label><input class="input" [(ngModel)]="form.tpoEmail" name="tpoEmail" placeholder="tpo@olpad.edu" /></div>
                        <div class="field">
                            <label class="label">Plan</label>
                            <select class="select" [(ngModel)]="form.planId" name="planId">
                                @for (plan of plans(); track plan.id) { <option [value]="plan.id">{{ plan.name }} · ₹{{ plan.priceYearly }}</option> }
                            </select>
                        </div>
                    </div>
                    <button type="button" class="btn" (click)="create()"><app-icon name="add"></app-icon>Provision college</button>
                </div>
            </div>
        }

        <div class="card">
            <div class="card-head"><h2>All colleges</h2><span class="right chip">{{ filtered().length }} of {{ tenants().length }}</span></div>
            <div class="card-body flush">
                <div class="search-row">
                    <app-icon name="search"></app-icon>
                    <input class="input" type="search" placeholder="Search by name, short code or city" aria-label="Search colleges" [value]="query()" (input)="onSearch($event)" />
                    @if (query()) { <button type="button" class="btn ghost sm" (click)="clearSearch()">Clear</button> }
                </div>
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>College</th><th>Domain</th><th>Status</th><th>Plan</th><th>Valid until</th><th class="num">Students</th><th>Actions</th></tr></thead>
                        <tbody>
                            @for (t of filtered(); track t.id) {
                                <tr>
                                    <td>
                                        <span class="inline" style="gap: 8px">
                                            @if (t.branding?.logoUrl) {
                                                <img class="college-mark sm" [src]="t.branding?.logoUrl" [alt]="t.name + ' logo'" />
                                            } @else {
                                                <span class="college-mark sm fallback">{{ t.settings?.branding?.logoText || 'CPP' }}</span>
                                            }
                                            <span class="cell-strong">{{ t.name }}</span>
                                        </span>
                                    </td>
                                    <td class="cell-sub">{{ t.domain }}</td>
                                    <td><span class="chip" [class.ok]="t.status === 'active'" [class.bad]="t.status !== 'active'">{{ t.status }}</span></td>
                                    <td>
                                        <select class="select" style="min-width: 140px" [ngModel]="t.subscription?.planId" (ngModelChange)="pickPlan(t.id, $event)" [name]="'plan-' + t.id">
                                            @for (plan of plans(); track plan.id) { <option [value]="plan.id">{{ plan.name }}</option> }
                                        </select>
                                    </td>
                                    <td>
                                        <span class="chip" [class.warn]="t.subscription?.status !== 'active'" [class.ok]="t.subscription?.status === 'active'">
                                            {{ t.subscription?.status === 'active' ? (t.subscription?.endDate || '').slice(0, 10) : (t.subscription?.status || 'none') }}
                                        </span>
                                        @if (t.subscription?.status !== 'active' && t.subscription?.requestedPlanId) {
                                            <div class="cell-sub">wants {{ planName(t.subscription?.requestedPlanId) }}</div>
                                        }
                                    </td>
                                    <td class="num">{{ t.counts?.students ?? 0 }}</td>
                                    <td>
                                        <div class="inline">
                                            <button type="button" class="btn sm" (click)="activate(t)"><app-icon [name]="t.subscription?.status === 'active' ? 'refresh' : 'check'"></app-icon>{{ t.subscription?.status === 'active' ? 'Renew' : 'Mark paid' }}</button>
                                            <button type="button" class="btn sm ghost" (click)="toggleStatus(t)"><app-icon [name]="t.status === 'active' ? 'ban' : 'refresh'"></app-icon>{{ t.status === 'active' ? 'Suspend' : 'Reactivate' }}</button>
                                        </div>
                                    </td>
                                </tr>
                            }
                            @if (!filtered().length) {
                                <tr><td colspan="7"><span class="tiny muted">No college matches "{{ query() }}". Clear the search to see all of them.</span></td></tr>
                            }
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `,
})
export class AdminTenantsComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly tenants = signal<Tenant[]>([]);
    readonly query = signal('');
    private searchTimer: ReturnType<typeof setTimeout> | null = null;

    /** Name, short code and city, case-insensitive. Debounced so typing stays smooth. */
    readonly filtered = computed(() => {
        const q = this.query().trim().toLowerCase();
        if (!q) return this.tenants();
        return this.tenants().filter((t) => {
            const code = String(t.branding?.logoText || t.settings?.branding?.logoText || '').toLowerCase();
            return t.name.toLowerCase().includes(q) || code.includes(q) || String(t.city || '').toLowerCase().includes(q);
        });
    });

    onSearch(event: Event): void {
        const value = (event.target as HTMLInputElement).value;
        if (this.searchTimer) clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.query.set(value), 200);
    }

    clearSearch(): void {
        if (this.searchTimer) clearTimeout(this.searchTimer);
        this.query.set('');
    }
    readonly plans = signal<Plan[]>([]);
    readonly showForm = signal(false);
    readonly error = signal('');
    readonly message = signal('');
    form = { name: '', domain: '', tpoName: '', tpoEmail: '', planId: 'plan-standard' };
    private chosen: Record<string, string> = {};

    ngOnInit(): void {
        this.load();
        this.api.plans().subscribe({ next: (res) => this.plans.set(res.plans) });
    }

    load(): void {
        this.api.tenants().subscribe({ next: (res) => this.tenants.set(res.tenants), error: (err) => this.error.set(errorText(err)) });
    }

    pickPlan(id: string, planId: string): void { this.chosen[id] = planId; }

    planName(planId?: string): string {
        return this.plans().find((p) => p.id === planId)?.name ?? planId ?? '';
    }

    create(): void {
        this.error.set('');
        this.api.createTenant(this.form).subscribe({
            next: () => { this.message.set('College provisioned with a TPO account.'); this.showForm.set(false); this.form = { name: '', domain: '', tpoName: '', tpoEmail: '', planId: 'plan-standard' }; this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    activate(t: Tenant): void {
        const planId = this.chosen[t.id] || t.subscription?.planId || 'plan-standard';
        this.api.activatePlan(t.id, planId).subscribe({
            next: () => { this.message.set(`${t.name} activated on the ${this.plans().find((p) => p.id === planId)?.name} plan (simulated payment).`); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    toggleStatus(t: Tenant): void {
        const status = t.status === 'active' ? 'suspended' : 'active';
        this.api.setTenantStatus(t.id, status).subscribe({
            next: () => { this.message.set(`${t.name} is now ${status}.`); this.load(); },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
