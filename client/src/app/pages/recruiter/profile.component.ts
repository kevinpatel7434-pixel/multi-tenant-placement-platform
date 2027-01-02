import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountCardComponent } from '../../core/account-card.component';
import { EmailPrefsCardComponent } from '../../core/email-prefs.component';
import { ApiService, RecruiterCompany, errorText } from '../../core/api.service';

/**
 * A recruiter's own page: the company record they can correct, the numbers the
 * platform keeps, and the account section every role shares.
 */
@Component({
    selector: 'app-recruiter-profile',
    imports: [FormsModule, AccountCardComponent, EmailPrefsCardComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Profile</h1>
                <p class="sub">Your company record and your own account.</p>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        <div class="profile-split" style="margin-bottom: 14px">
            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>Company</h2>
                        <div class="card-title-note">How your company appears on the drives you post.</div>
                    </div>
                </div>
                <div class="card-body">
                    @if (message()) { <div class="notice ok" style="margin-bottom: 12px">{{ message() }}</div> }
                    <div class="pair">
                        <div class="field">
                            <label class="label">Company name</label>
                            <input class="input" [(ngModel)]="form.name" name="companyName" maxlength="80" placeholder="Company name" />
                        </div>
                        <div class="field">
                            <label class="label">Website</label>
                            <input class="input" [(ngModel)]="form.website" name="companyWebsite" placeholder="company.com" />
                            <div class="tiny muted" style="margin-top: 4px">A domain or a full address; both are stored the same way.</div>
                        </div>
                    </div>
                    <button type="button" class="btn" [disabled]="saving()" (click)="save()">
                        {{ saving() ? 'Saving...' : 'Save company' }}
                    </button>
                </div>
            </div>

            <div class="stack">
                <div class="card">
                    <div class="card-head"><h2>Company record</h2><span class="right chip">read-only</span></div>
                    <div class="card-body">
                        <div class="kv">
                            <div><div class="k">Industry</div><div class="v">{{ company()?.industry || '-' }}</div></div>
                            <div><div class="k">Verification</div><div class="v">{{ company()?.verifiedStatus || '-' }}</div></div>
                            <div><div class="k">Drive credits</div><div class="v">{{ company()?.credits ?? 0 }}</div></div>
                        </div>
                        <p class="tiny muted" style="margin-top: 12px">Verification is decided by the college that approves you, and credits are bought on the Drive credits page.</p>
                    </div>
                </div>
            </div>
        </div>

        <app-account-card />
            <app-email-prefs />
    `,
})
export class RecruiterProfileComponent implements OnInit {
    private readonly api = inject(ApiService);

    readonly company = signal<RecruiterCompany | null>(null);
    readonly error = signal('');
    readonly message = signal('');
    readonly saving = signal(false);

    form = { name: '', website: '' };

    ngOnInit(): void {
        this.load();
    }

    load(): void {
        this.api.recruiterProfile().subscribe({
            next: (res) => {
                this.company.set(res.company);
                this.form = { name: res.company.name || '', website: res.company.website || '' };
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    save(): void {
        this.error.set('');
        this.message.set('');
        this.saving.set(true);
        this.api.updateRecruiterProfile({ name: this.form.name, website: this.form.website }).subscribe({
            next: (res) => {
                this.saving.set(false);
                this.company.set(res.company);
                this.form = { name: res.company.name || '', website: res.company.website || '' };
                this.message.set('Company details saved.');
            },
            error: (err) => { this.saving.set(false); this.error.set(errorText(err)); },
        });
    }
}
