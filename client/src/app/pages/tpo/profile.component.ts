import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Tenant, TenantUsage } from '../../core/models';
import { IconComponent } from '../../core/icon.component';
import { AccountCardComponent } from '../../core/account-card.component';
import { EmailPrefsCardComponent } from '../../core/email-prefs.component';

/**
 * The college's own profile: the fields a placement cell can change about itself,
 * plus the read-only record the platform keeps (id, plan, status, size).
 */
@Component({
    selector: 'app-tpo-profile',
    imports: [FormsModule, IconComponent, AccountCardComponent, EmailPrefsCardComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>College profile</h1>
                <p class="sub">How this college appears across the platform: its name, domain, mark and colour.</p>
            </div>
            <div class="page-actions">
                @if (usage(); as u) { <span class="chip">{{ u.students }} students</span> }
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }

        <div class="profile-split">
            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>College details</h2>
                        <div class="card-title-note">Saved to this college only. Nothing here changes another college.</div>
                    </div>
                </div>
                <div class="card-body">
                    <div class="pair">
                        <div class="field">
                            <label class="label">College name</label>
                            <input class="input" [(ngModel)]="form.name" name="name" maxlength="80" placeholder="Your college name" />
                        </div>
                        <div class="field">
                            <label class="label">City</label>
                            <input class="input" [(ngModel)]="form.city" name="city" maxlength="60" placeholder="Surat" />
                        </div>
                        <div class="field">
                            <label class="label">Domain</label>
                            <input class="input" [(ngModel)]="form.domain" name="domain" placeholder="tapi.edu" />
                            <div class="tiny muted" style="margin-top: 4px">Must be unique across every college on the platform.</div>
                        </div>
                        <div class="field">
                            <label class="label">Short code</label>
                            <input class="input" [(ngModel)]="form.logoText" name="logoText" maxlength="3" placeholder="TIT" />
                            <div class="tiny muted" style="margin-top: 4px">1 to 3 letters or digits. Used as the mark when no logo is uploaded.</div>
                        </div>
                    </div>
                    <div class="field">
                        <label class="label">Tagline</label>
                        <input class="input" [(ngModel)]="form.tagline" name="tagline" maxlength="80" placeholder="Placement Cell, Surat" />
                    </div>
                    <div class="field">
                        <label class="label">Accent colour</label>
                        <div class="inline">
                            <input class="accent-picker" type="color" [(ngModel)]="form.accent" name="accent" aria-label="Accent colour" />
                            <input class="input" [(ngModel)]="form.accent" name="accentHex" maxlength="7" style="max-width: 130px" />
                            <span class="accent-preview" [style.background]="form.accent"></span>
                        </div>
                        <div class="tiny muted" style="margin-top: 4px">Hex colour, for example #10306b. It tints this college's buttons and marks.</div>
                    </div>

                    <div class="inline" style="margin-top: 16px">
                        <button type="button" class="btn" (click)="save()" [disabled]="saving()">
                            <app-icon name="save"></app-icon>{{ saving() ? 'Saving...' : 'Save profile' }}
                        </button>
                        <button type="button" class="btn ghost" (click)="reset()" [disabled]="saving()">Reset</button>
                    </div>
                </div>
            </div>

            <div class="stack">
                <div class="card">
                    <div class="card-head"><h2>Logo</h2></div>
                    <div class="card-body">
                        <div class="logo-row">
                            @if (auth.logoUrl(); as logo) {
                                <img class="college-mark lg" [src]="logo" [alt]="auth.tenantName() + ' logo'" />
                            } @else {
                                <span class="college-mark lg fallback">{{ form.logoText || 'CPP' }}</span>
                            }
                            <div>
                                <div class="cell-strong">{{ auth.logoUrl() ? 'College logo' : 'No logo yet' }}</div>
                                <div class="tiny muted">PNG, JPEG or WebP, up to 1 MB. It replaces the short code wherever this college's mark is drawn.</div>
                                <div class="inline" style="margin-top: 8px">
                                    <button type="button" class="btn sm" (click)="logoInput.click()" [disabled]="logoBusy()">
                                        <app-icon name="upload"></app-icon>{{ logoBusy() ? 'Uploading...' : (auth.logoUrl() ? 'Replace logo' : 'Upload logo') }}
                                    </button>
                                    @if (auth.logoUrl()) {
                                        <button type="button" class="btn ghost sm" (click)="removeLogo()" [disabled]="logoBusy()">
                                            <app-icon name="delete"></app-icon>Remove
                                        </button>
                                    }
                                </div>
                                <input #logoInput type="file" accept="image/png,image/jpeg,image/webp" hidden (change)="pickLogo($event)" />
                                @if (logoMessage()) { <div class="tiny" style="margin-top: 6px">{{ logoMessage() }}</div> }
                            </div>
                        </div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-head"><h2>College record</h2><span class="right chip">read-only</span></div>
                    <div class="card-body">
                        <div class="kv">
                            <div><div class="k">College ID</div><div class="v">{{ tenant()?.id || '-' }}</div></div>
                            <div><div class="k">Plan</div><div class="v">{{ planName() }}</div></div>
                            <div><div class="k">Subscription</div><div class="v">{{ subscriptionStatus() }}</div></div>
                            <div><div class="k">Students</div><div class="v">{{ usage()?.students ?? 0 }}</div></div>
                            <div><div class="k">Drives</div><div class="v">{{ usage()?.drives ?? 0 }}</div></div>
                        </div>
                        <p class="tiny muted" style="margin-top: 12px">These come from the platform, not from this page. Ask the platform administrator for a plan change.</p>
                    </div>
                </div>
            </div>
        </div>

        <div style="margin-top: 14px">
            <app-account-card />
            <app-email-prefs />
        </div>
    `,
})
export class TpoProfileComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly auth = inject(AuthService);

    readonly tenant = signal<Tenant | null>(null);
    readonly usage = signal<TenantUsage | null>(null);
    readonly error = signal('');
    readonly message = signal('');
    readonly saving = signal(false);
    readonly logoBusy = signal(false);
    readonly logoMessage = signal('');

    form = { name: '', city: '', domain: '', logoText: '', tagline: '', accent: '#10306b' };

    ngOnInit(): void {
        this.load();
    }

    load(): void {
        this.api.tenant().subscribe({
            next: (res) => {
                this.tenant.set(res.tenant);
                this.usage.set(res.usage);
                this.fill(res.tenant);
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    private fill(tenant: Tenant): void {
        const branding = tenant.settings?.branding || tenant.branding;
        this.form = {
            name: tenant.name || '',
            city: tenant.city || '',
            domain: tenant.domain || '',
            logoText: branding?.logoText || '',
            tagline: branding?.tagline || '',
            accent: branding?.accent || '#10306b',
        };
    }

    planName(): string {
        return this.tenant()?.subscription?.plan?.name || 'No plan';
    }

    subscriptionStatus(): string {
        return this.tenant()?.subscription?.status || 'none';
    }

    save(): void {
        this.error.set('');
        this.message.set('');
        this.saving.set(true);
        this.api.updateCollegeProfile({
            name: this.form.name,
            city: this.form.city,
            domain: this.form.domain,
            branding: { logoText: this.form.logoText, accent: this.form.accent, tagline: this.form.tagline },
        }).subscribe({
            next: (res) => {
                this.saving.set(false);
                this.message.set('College profile saved.');
                this.tenant.set(res.tenant);
                this.fill(res.tenant);
                this.auth.refresh();
            },
            error: (err) => {
                this.saving.set(false);
                this.error.set(errorText(err));
            },
        });
    }

    reset(): void {
        const tenant = this.tenant();
        if (tenant) this.fill(tenant);
        this.error.set('');
        this.message.set('');
    }

    pickLogo(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        this.logoBusy.set(true);
        this.logoMessage.set('');
        this.api.uploadCollegeLogo(file).subscribe({
            next: () => {
                this.logoBusy.set(false);
                this.logoMessage.set('Logo saved.');
                this.auth.refresh();
                this.load();
                input.value = '';
            },
            error: (err) => { this.logoBusy.set(false); this.logoMessage.set(errorText(err)); input.value = ''; },
        });
    }

    removeLogo(): void {
        this.logoBusy.set(true);
        this.logoMessage.set('');
        this.api.deleteCollegeLogo().subscribe({
            next: () => {
                this.logoBusy.set(false);
                this.logoMessage.set('Logo removed. The short code is back as the mark.');
                this.auth.refresh();
                this.load();
            },
            error: (err) => { this.logoBusy.set(false); this.logoMessage.set(errorText(err)); },
        });
    }
}
