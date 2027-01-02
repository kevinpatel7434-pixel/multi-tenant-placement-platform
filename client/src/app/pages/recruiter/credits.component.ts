import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, Payment, RecruiterCredits, errorText } from '../../core/api.service';
import { PaymentSuccessComponent } from '../../core/payment-success.component';
import { PaymentsListComponent } from '../../core/payments-list.component';
import { BusyDirective } from '../../core/busy.directive';
import { IconComponent } from '../../core/icon.component';

/**
 * Drive credits: a recruiter posts drives for free and spends credits on two
 * actions, unlocking a drive's shortlist and extending an offer. Every number on
 * this screen comes from the server, which owns the balance and the ledger.
 */
@Component({
    selector: 'app-recruiter-credits',
    imports: [FormsModule, IconComponent, PaymentSuccessComponent, PaymentsListComponent, BusyDirective],
    template: `
        <div class="page-head">
            <div>
                <h1>Drive credits</h1>
                <p class="sub">Posting a drive is free. Credits are spent when you unlock a shortlist and when you extend an offer.</p>
            </div>
            <div class="page-actions">
                <span class="chip warn">Simulated: no money moves</span>
            </div>
        </div>

        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }
        @if (message()) { <div class="notice ok" style="margin-bottom: 14px">{{ message() }}</div> }
        <app-payment-success [payment]="payment()" />

        @if (data(); as d) {
            <div class="grid g4" style="margin-bottom: 14px">
                <div class="kpi">
                    <div class="cap">Credit balance</div>
                    <div class="num">{{ d.balance }}</div>
                    <div class="delta"><app-icon name="plans"></app-icon>₹{{ d.perCredit }} per credit</div>
                </div>
                <div class="kpi">
                    <div class="cap">Unlock a shortlist</div>
                    <div class="num">{{ d.costs.shortlistUnlock }}</div>
                    <div class="delta"><app-icon name="applicants"></app-icon>credit, per drive</div>
                </div>
                <div class="kpi">
                    <div class="cap">Extend an offer</div>
                    <div class="num">{{ d.costs.offer }}</div>
                    <div class="delta"><app-icon name="checkcircle"></app-icon>credits, per offer</div>
                </div>
                <div class="kpi">
                    <div class="cap">Account</div>
                    <div class="num" style="font-size: clamp(19.8px, calc(18px + 0.18vw), 22.5px)">{{ d.company?.name || 'No company' }}</div>
                    <div class="delta"><app-icon name="drives"></app-icon>credited to this company</div>
                </div>
            </div>

            <div class="grid g2" style="margin-bottom: 14px; align-items: start">
                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>Top up</h2>
                            <div class="card-title-note">Pick a pack. The balance goes up at once and the ledger records it; no payment is taken.</div>
                        </div>
                    </div>
                    <div class="card-body">
                        <div class="grid g3">
                            @for (pack of d.packs; track pack.id) {
                                <button type="button" class="card" style="text-align: left; cursor: pointer" [disabled]="busy()" (click)="topUp(pack.id)">
                                    <div class="card-body">
                                        <div class="cell-strong">{{ pack.label }}</div>
                                        <div class="num" style="font-size: clamp(24.2px, calc(22px + 0.18vw), 27.5px); margin: 6px 0">₹{{ pack.price.toLocaleString('en-IN') }}</div>
                                        <div class="cell-sub">₹{{ pack.perCredit }} per credit</div>
                                        <div class="cell-sub">{{ pack.note }}</div>
                                    </div>
                                </button>
                            }
                        </div>
                        <div class="notice accent" style="margin-top: 12px">
                            Simulated checkout: a top-up adds credits to this account and writes an audit line. No card is charged and no money moves. A real gateway plugs in at the same place.
                        </div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-head">
                        <div>
                            <h2>Your drives</h2>
                            <div class="card-title-note">A locked shortlist shows how many candidates are behind it, never who they are.</div>
                        </div>
                    </div>
                    <div class="card-body flush">
                        <div class="table-wrap"><table class="table">
                            <thead><tr><th>Drive</th><th>College</th><th class="num">Candidates</th><th>Shortlist</th></tr></thead>
                            <tbody>
                                @for (drive of d.drives; track drive.id) {
                                    <tr>
                                        <td>
                                            <div class="cell-strong">{{ drive.roleTitle }}</div>
                                            <div class="cell-sub">{{ drive.company }}</div>
                                        </td>
                                        <td class="cell-sub">{{ drive.college }}</td>
                                        <td class="num">{{ drive.candidates }}</td>
                                        <td>
                                            @if (drive.unlocked) {
                                                <span class="chip ok">Unlocked</span>
                                            } @else if (drive.candidates) {
                                                <button type="button" class="btn sm" [disabled]="busy()" (click)="unlock(drive.id)"><app-icon name="open"></app-icon>Unlock · {{ d.costs.shortlistUnlock }} credit</button>
                                            } @else {
                                                <span class="cell-sub">No applicants yet</span>
                                            }
                                        </td>
                                    </tr>
                                } @empty {
                                    <tr><td colspan="4"><div class="empty">No drives yet.</div></td></tr>
                                }
                            </tbody>
                        </table></div>
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>Credit ledger</h2>
                        <div class="card-title-note">Every movement, with the balance it left behind. Each line is also written to the audit log.</div>
                    </div>
                </div>
                <div class="card-body flush">
                    <div class="table-wrap"><table class="table">
                        <thead><tr><th>When</th><th>What</th><th class="num">Credits</th><th class="num">Balance after</th></tr></thead>
                        <tbody>
                            @for (row of d.ledger; track row.id) {
                                <tr>
                                    <td class="cell-sub">{{ row.at.slice(0, 16).replace('T', ' ') }}</td>
                                    <td>
                                        <div class="cell-strong">{{ row.note }}</div>
                                        <div class="cell-sub">{{ label(row.kind) }}</div>
                                    </td>
                                    <td class="num"><span class="chip" [class.ok]="row.delta > 0" [class.warn]="row.delta < 0">{{ row.delta > 0 ? '+' : '' }}{{ row.delta }}</span></td>
                                    <td class="num">{{ row.balanceAfter }}</td>
                                </tr>
                            } @empty {
                                <tr><td colspan="4"><div class="empty">No credit movement yet.</div></td></tr>
                            }
                        </tbody>
                    </table></div>
                </div>
            </div>
        } @else if (!error()) {
            <div class="empty">Loading your credit balance...</div>
        }

        <app-payments-list [newPayment]="payment()" />
    `,
})
export class RecruiterCreditsComponent implements OnInit {
    readonly payment = signal<Payment | null>(null);
    private readonly api = inject(ApiService);
    readonly data = signal<RecruiterCredits | null>(null);
    readonly error = signal('');
    readonly message = signal('');
    readonly busy = signal(false);

    ngOnInit(): void { this.load(); }

    load(): void {
        this.api.credits().subscribe({ next: (res) => this.data.set(res), error: (err) => this.error.set(errorText(err)) });
    }

    label(kind: string): string {
        return ({ topup: 'Top-up', shortlist_unlock: 'Shortlist unlock', offer: 'Offer extended' } as Record<string, string>)[kind] || kind;
    }

    topUp(packId: string): void {
        this.busy.set(true);
        this.error.set('');
        this.api.topUp(packId).subscribe({
            next: (res) => { this.busy.set(false); this.payment.set(res.payment || null); this.message.set(res.message); this.load(); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }

    unlock(driveId: string): void {
        this.busy.set(true);
        this.error.set('');
        this.api.unlockShortlist(driveId).subscribe({
            next: () => { this.busy.set(false); this.message.set('Shortlist unlocked. The candidates are on the Applicants page now.'); this.load(); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }
}
