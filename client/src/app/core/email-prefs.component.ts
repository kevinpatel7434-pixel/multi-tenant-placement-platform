import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiService, errorText } from './api.service';
import { AuthService } from './auth.service';
import { EmailPrefs } from './models';

/**
 * The mail switches every account carries: one master switch and the four kinds of
 * notification under it. The bell inside the app keeps every notification whatever
 * is set here; these switches only stop the email copy. One-time codes and password
 * reset links are not notifications and are never affected.
 */
@Component({
    selector: 'app-email-prefs',
    template: `
        <div class="card email-prefs-card">
            <div class="card-head">
                <div>
                    <h2>Email notifications</h2>
                    <div class="card-title-note">What reaches your inbox. The bell inside the app keeps showing every notification either way.</div>
                </div>
                <span class="chip" [class.ok]="prefs().master" [class.warn]="!prefs().master">{{ prefs().master ? 'On' : 'Off' }}</span>
            </div>
            <div class="card-body">
                <p class="tiny muted" style="margin: 0 0 12px">
                    Sign-in codes and password reset links are always emailed, whatever is set here.
                </p>

                @if (prefsError()) { <div class="notice bad" style="margin-bottom: 12px">{{ prefsError() }}</div> }
                @if (prefsMessage()) { <div class="notice ok" style="margin-bottom: 12px">{{ prefsMessage() }}</div> }

                <div class="pref-list" [class.prefs-off]="!prefs().master">
                    <label class="pref-row pref-row--master switchline">
                        <span class="pref-text">
                            <span class="pref-name">Email notifications</span>
                            <span class="pref-note">
                                {{ prefs().master ? 'On. The notifications you tick below are emailed to ' + email() + '.' : 'Off. No notification email is sent. The bell in the app still works.' }}
                            </span>
                        </span>
                        <span class="hit">
                            <input
                                type="checkbox"
                                name="prefMaster"
                                [checked]="prefs().master"
                                [disabled]="savingPref()"
                                (change)="togglePref('master', $any($event.target).checked)"
                            />
                        </span>
                    </label>

                    @for (row of prefRows; track row.key) {
                        <label class="pref-row switchline" [class.pref-row--off]="!prefs().master">
                            <span class="pref-text">
                                <span class="pref-name">{{ row.label }}</span>
                                <span class="pref-note">{{ row.note }}</span>
                            </span>
                            <span class="hit">
                                <input
                                    type="checkbox"
                                    [name]="'pref-' + row.key"
                                    [checked]="prefs()[row.key]"
                                    [disabled]="!prefs().master || savingPref()"
                                    (change)="togglePref(row.key, $any($event.target).checked)"
                                />
                            </span>
                        </label>
                    }
                </div>
            </div>
        </div>
    `,
})
export class EmailPrefsCardComponent implements OnInit {
    private readonly api = inject(ApiService);
    readonly auth = inject(AuthService);

    /** The four switches a person can see, in the order they are shown. */
    readonly prefRows: { key: 'applicationUpdates' | 'interview' | 'offer' | 'securityAlerts' | 'accountUpdates'; label: string; note: string }[] = [
        { key: 'applicationUpdates', label: 'Application updates', note: 'A stage change, a new application, a shortlist or a rejection.' },
        { key: 'interview', label: 'Interviews', note: 'A round is scheduled, moved or cancelled.' },
        { key: 'offer', label: 'Offers', note: 'An offer is extended, accepted or declined.' },
        { key: 'securityAlerts', label: 'Security alerts', note: 'A temporary password was issued, or your password was changed.' },
        { key: 'accountUpdates', label: 'Account and college updates', note: 'An account is approved or declined, a new drive is posted, a badge decision, a mentor session.' },
    ];

    readonly prefs = signal<EmailPrefs>({
        master: true, applicationUpdates: true, interview: true, offer: true, securityAlerts: true, accountUpdates: true,
    });
    readonly savingPref = signal(false);
    readonly prefsError = signal('');
    readonly prefsMessage = signal('');

    ngOnInit(): void {
        const seeded = this.auth.user()?.emailPrefs;
        if (seeded) this.prefs.set({ ...this.prefs(), ...seeded });
        // The session copy can be older than the database, so the switches are read
        // back from the server as well.
        this.api.getEmailPreferences().subscribe({
            next: (res) => this.prefs.set(res.preferences),
            error: () => { /* the session copy stands, and the switches still work */ },
        });
    }

    email(): string {
        return this.auth.user()?.email || '';
    }

    /** One switch, saved on its own so a failure can be rolled back cleanly. */
    togglePref(key: keyof EmailPrefs, value: boolean): void {
        const before = this.prefs();
        this.prefs.set({ ...before, [key]: value });
        this.prefsError.set('');
        this.prefsMessage.set('');
        this.savingPref.set(true);
        this.api.saveEmailPreferences({ [key]: value } as Partial<EmailPrefs>).subscribe({
            next: (res) => {
                this.savingPref.set(false);
                this.prefs.set(res.preferences);
                this.prefsMessage.set(key === 'master' && !value
                    ? 'Saved. Notification email is off; the bell in the app still works.'
                    : 'Saved.');
                this.auth.refresh();
            },
            error: (err) => {
                this.savingPref.set(false);
                this.prefs.set(before);
                this.prefsError.set(errorText(err));
            },
        });
    }
}
