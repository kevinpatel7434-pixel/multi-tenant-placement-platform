import { Component, Input, inject, signal } from '@angular/core';
import { Payment } from './api.service';
import { ReceiptService } from './receipt.service';
import { IconComponent } from './icon.component';

/**
 * The card a payer sees the moment a payment goes through. The slip is printed from the server's
 * payment row, so the figure here and the figure on the PDF are the same stored amount.
 */
@Component({
    selector: 'app-payment-success',
    imports: [IconComponent],
    template: `
        @if (payment) {
            <div class="pay-ok" role="status">
                <span class="pay-ok-mark"><app-icon name="checkcircle"></app-icon></span>
                <div class="pay-ok-body">
                    <strong>Payment successful</strong>
                    <span class="pay-ok-title">{{ payment.title }}</span>
                    <span class="pay-ok-meta">Rs. {{ money(payment.amount) }} · {{ when() }} · {{ payment.providerPaymentId || payment.orderId }}</span>
                </div>
                <button type="button" class="btn sm pay-ok-btn" [disabled]="busy()" (click)="download()">
                    <app-icon name="download"></app-icon>{{ busy() ? 'Preparing slip...' : 'Download slip' }}
                </button>
            </div>
            @if (failed()) { <div class="notice bad" style="margin-top: 10px">The slip could not be prepared. Try again in a moment.</div> }
        }
    `,
    styles: [`
        .pay-ok {
            display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
            padding: 14px 16px; margin-bottom: 14px;
            border-radius: 16px;
            border: 1px solid color-mix(in srgb, #15803d 32%, var(--cpp-line));
            background:
                radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, #15803d 12%, transparent), transparent 62%),
                linear-gradient(160deg, color-mix(in srgb, var(--cpp-surface) 94%, #ffffff), var(--cpp-surface));
            box-shadow: 0 16px 36px -30px rgba(16, 24, 40, .6);
        }
        .pay-ok-mark {
            flex: 0 0 auto; width: 38px; height: 38px; border-radius: 50%;
            display: grid; place-items: center;
            background: color-mix(in srgb, #15803d 16%, transparent);
            color: #15803d;
        }
        :host-context([data-theme="dark"]) .pay-ok-mark { background: rgba(34, 197, 94, .18); color: #4ade80; }
        .pay-ok-body { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .pay-ok-body strong { font-size: 14.5px; }
        .pay-ok-title { font-size: 13px; color: var(--cpp-ink-2); }
        .pay-ok-meta { font-size: 11.5px; color: var(--cpp-ink-3); overflow-wrap: anywhere; }
        .pay-ok-btn { flex: 0 0 auto; }
        @media (max-width: 700px) {
            .pay-ok { padding: 13px 14px; }
            .pay-ok-btn { width: 100%; justify-content: center; min-height: 40px; }
        }
    `],
})
export class PaymentSuccessComponent {
    private readonly receipts = inject(ReceiptService);
    @Input({ required: true }) payment: Payment | null = null;
    readonly busy = signal(false);
    readonly failed = signal(false);

    money(n: number): string {
        return Number(n || 0).toLocaleString('en-IN');
    }

    when(): string {
        const at = this.payment?.paidAt;
        if (!at) return '';
        const d = new Date(at);
        if (!Number.isFinite(d.getTime())) return '';
        return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    }

    async download(): Promise<void> {
        if (!this.payment) return;
        this.busy.set(true);
        this.failed.set(false);
        const ok = await this.receipts.download(this.payment.id);
        this.busy.set(false);
        if (!ok) this.failed.set(true);
    }
}
