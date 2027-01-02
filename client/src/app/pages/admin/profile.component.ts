import { Component } from '@angular/core';
import { AccountCardComponent } from '../../core/account-card.component';
import { EmailPrefsCardComponent } from '../../core/email-prefs.component';

/** The platform administrator's own account. Nothing else belongs to this role. */
@Component({
    selector: 'app-admin-profile',
    imports: [AccountCardComponent, EmailPrefsCardComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Profile</h1>
                <p class="sub">Your account on the platform: the name people see, your sign-in address and your password.</p>
            </div>
        </div>
        <app-account-card />
            <app-email-prefs />
    `,
})
export class AdminProfileComponent {}
