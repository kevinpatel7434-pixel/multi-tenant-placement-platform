import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountCardComponent } from '../../core/account-card.component';
import { EmailPrefsCardComponent } from '../../core/email-prefs.component';
import { ApiService, MentorCard, errorText } from '../../core/api.service';

/**
 * A mentor's own page: the areas they teach and what a session costs, the numbers
 * the platform keeps about them, and the shared account section.
 */
@Component({
    selector: 'app-mentor-profile',
    imports: [FormsModule, AccountCardComponent, EmailPrefsCardComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Profile</h1>
                <p class="sub">What students see on your listing, and your own account.</p>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        <div class="profile-split" style="margin-bottom: 14px">
            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>Mentoring</h2>
                        <div class="card-title-note">Shown on the public mentor list and on every session you take.</div>
                    </div>
                </div>
                <div class="card-body">
                    @if (message()) { <div class="notice ok" style="margin-bottom: 12px">{{ message() }}</div> }
                    <div class="field">
                        <label class="label">Areas of expertise</label>
                        <input class="input" [(ngModel)]="expertiseText" name="expertise" placeholder="Aptitude, Data structures, HR rounds" />
                        <div class="tiny muted" style="margin-top: 4px">Separate them with commas. Up to 8 areas, 40 characters each.</div>
                    </div>
                    <div class="field">
                        <label class="label">Rate per session (INR)</label>
                        <input class="input" type="number" min="100" max="100000" step="50" [(ngModel)]="rate" name="rate" />
                        <div class="tiny muted" style="margin-top: 4px">A whole number between 100 and 100000.</div>
                    </div>
                    <button type="button" class="btn" [disabled]="saving()" (click)="save()">
                        {{ saving() ? 'Saving...' : 'Save mentoring details' }}
                    </button>
                </div>
            </div>

            <div class="stack">
                <div class="card">
                    <div class="card-head"><h2>Mentor record</h2><span class="right chip">read-only</span></div>
                    <div class="card-body">
                        <div class="kv">
                            <div><div class="k">Rating</div><div class="v">{{ mentor()?.rating ?? '-' }}</div></div>
                            <div><div class="k">Sessions taken</div><div class="v">{{ mentor()?.sessions ?? 0 }}</div></div>
                            <div><div class="k">Payout balance</div><div class="v">{{ mentor()?.payoutBalance ?? 0 }}</div></div>
                        </div>
                        <p class="tiny muted" style="margin-top: 12px">Ratings and payouts come from the platform. Payouts settle after each session's grace window.</p>
                    </div>
                </div>
            </div>
        </div>

        <app-account-card />
            <app-email-prefs />
    `,
})
export class MentorProfileComponent implements OnInit {
    private readonly api = inject(ApiService);

    readonly mentor = signal<MentorCard | null>(null);
    readonly error = signal('');
    readonly message = signal('');
    readonly saving = signal(false);

    expertiseText = '';
    rate = 500;

    ngOnInit(): void {
        this.load();
    }

    load(): void {
        this.api.mentorMe().subscribe({
            next: (res) => {
                this.mentor.set(res.mentor);
                this.expertiseText = (res.mentor.expertise || []).join(', ');
                this.rate = res.mentor.ratePerSession || 0;
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    save(): void {
        this.error.set('');
        this.message.set('');
        const expertise = String(this.expertiseText || '')
            .split(',').map((value) => value.trim()).filter(Boolean);
        if (!expertise.length) { this.error.set('Keep at least one area of expertise.'); return; }
        if (expertise.length > 8) { this.error.set('Keep expertise to 8 items or fewer.'); return; }
        this.saving.set(true);
        this.api.updateMentorProfile({ expertise, ratePerSession: Number(this.rate) }).subscribe({
            next: (res) => {
                this.saving.set(false);
                this.mentor.set(res.mentor);
                this.expertiseText = (res.mentor.expertise || []).join(', ');
                this.rate = res.mentor.ratePerSession;
                this.message.set('Mentoring details saved.');
            },
            error: (err) => { this.saving.set(false); this.error.set(errorText(err)); },
        });
    }
}
