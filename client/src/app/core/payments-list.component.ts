import { Component, OnInit, effect, inject, input, signal } from '@angular/core';
import { ApiService, Payment, errorText } from './api.service';
import { ReceiptService } from './receipt.service';
import { IconComponent } from './icon.component';

/**
 * Every payment this account has made, with its slip one click away. The rows come from
 * `/payments`, which only ever returns the caller's own paid rows.
 */
@Component({
    selector: 'app-payments-list',
    imports: [IconComponent],
    template: `
        <div class="card" style="margin-bottom: 14px">
            <div class="card-head">
                <div>
                    <h2>Payments</h2>
                    <div class="card-title-note">Every successful payment on this account. Each one keeps its slip.</div>
                </div>
                @if (total()) { <span class="right chip">{{ payments().length }} paid · Rs. {{ money(total()) }}</span> }
            </div>
            <div class="card-body flush">
                @if (error()) { <div class="notice bad" style="margin: 12px 14px">{{ error() }}</div> }
                @for (p of payments(); track p.id) {
                    <div class="pay-row">
                        <div class="pay-row-main">
                            <strong>{{ p.title }}</strong>
                            <span class="tiny muted">{{ p.detail }}</span>
                            <span class="tiny muted">{{ when(p.paidAt) }} · {{ p.providerPaymentId || p.orderId }}</span>
                        </div>
                        <div class="pay-row-side">
                            <span class="pay-amount">Rs. {{ money(p.amount) }}</span>
                            <button type="button" class="btn ghost sm" [disabled]="busyId() === p.id" (click)="download(p)">
                                <app-icon name="download"></app-icon>{{ busyId() === p.id ? 'Preparing...' : 'Download slip' }}
                            </button>
                        </div>
                    </div>
                } @empty {
                    <div class="empty">{{ error() ? '' : 'No payments yet. A paid mentor session, a credit top-up or a plan shows up here with its slip.' }}</div>
                }
            </div>
        </div>
    `,
    styles: [`
        .pay-row {
            display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
            padding: 12px 16px; border-bottom: 1px solid var(--cpp-line);
        }
        .pay-row:last-child { border-bottom: 0; }
        .pay-row-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 240px; }
        .pay-row-main strong { font-size: 13.5px; }
        .pay-row-main span { overflow-wrap: anywhere; }
        .pay-row-side { display: flex; align-items: center; gap: 12px; flex: 0 0 auto; }
        .pay-amount { font-weight: 800; font-size: 14px; color: var(--cpp-ink); }
        @media (max-width: 700px) {
            .pay-row { padding: 12px 14px; }
            .pay-row-side { width: 100%; justify-content: space-between; }
        }
    `],
})
export class PaymentsListComponent implements OnInit {
    private readonly api = inject(ApiService);
    private readonly receipts = inject(ReceiptService);
    readonly payments = signal<Payment[]>([]);
    readonly total = signal(0);
    readonly error = signal('');
    readonly busyId = signal('');
    /** A payment made on this page; it joins the list at once, without waiting for a reload. */
    readonly newPayment = input<Payment | null>(null);

    constructor() {
        effect(() => {
            const fresh = this.newPayment();
            if (fresh) this.merge(fresh);
        });
    }

    ngOnInit(): void {
        this.api.payments().subscribe({
            next: (res) => { this.payments.set(res.payments); this.total.set(res.total); },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    private merge(p: Payment): void {
        const list = this.payments();
        if (list.some((row) => row.id === p.id)) return;
        this.payments.set([p, ...list]);
        this.total.set(this.total() + Number(p.amount || 0));
        this.error.set('');
    }

    money(n: number): string {
        return Number(n || 0).toLocaleString('en-IN');
    }

    when(at: string): string {
        const d = new Date(at);
        if (!Number.isFinite(d.getTime())) return '';
        return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    }

    async download(p: Payment): Promise<void> {
        this.busyId.set(p.id);
        const ok = await this.receipts.download(p.id);
        this.busyId.set('');
        if (!ok) this.error.set('That slip could not be prepared. Try again in a moment.');
    }
}
