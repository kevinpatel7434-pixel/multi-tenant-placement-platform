import { Injectable, inject } from '@angular/core';
import { jsPDF } from 'jspdf';
import { ApiService, PaymentReceipt } from './api.service';

/**
 * Prints the payment slip. Everything on the page comes from `/payments/:id/receipt`, which reads
 * the payment row the server wrote when the money moved - this service only lays it out, so a slip
 * can never show a total the browser worked out for itself.
 */
@Injectable({ providedIn: 'root' })
export class ReceiptService {
    private readonly api = inject(ApiService);

    fileNameFor(paymentId: string): string {
        return `receipt-${paymentId}.pdf`;
    }

    /** Fetches the receipt, then saves the PDF. Returns false when the fetch was refused. */
    download(paymentId: string): Promise<boolean> {
        return new Promise((resolve) => {
            this.api.paymentReceipt(paymentId).subscribe({
                next: (res) => {
                    this.print(res.receipt).save(this.fileNameFor(paymentId));
                    resolve(true);
                },
                error: () => resolve(false),
            });
        });
    }

    print(receipt: PaymentReceipt): jsPDF {
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        const W = doc.internal.pageSize.getWidth();
        const M = 48;
        const accent: [number, number, number] = [59, 83, 201];
        const ink: [number, number, number] = [17, 24, 39];
        const soft: [number, number, number] = [107, 114, 128];
        const line: [number, number, number] = [226, 230, 238];
        const rupees = (n: number) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;

        // brand bar, the product mark, and the header
        doc.setFillColor(...accent);
        doc.rect(0, 0, W, 6, 'F');
        const mark = (x0: number, y0: number, size: number) => {
            const s = size / 48;
            const bars: Array<[number, number, number, number, number]> = [
                [6, 30, 9, 11, 0.45], [19, 24, 9, 17, 0.72], [32, 18, 9, 23, 1],
            ];
            doc.setFillColor(...accent);
            for (const [bx, by, bw, bh, op] of bars) {
                doc.saveGraphicsState();
                doc.setGState(new (doc as unknown as { GState: new (o: { opacity: number }) => unknown }).GState({ opacity: op }));
                doc.roundedRect(x0 + bx * s, y0 + by * s, bw * s, bh * s, 2.4 * s, 2.4 * s, 'F');
                doc.restoreGraphicsState();
            }
            doc.triangle(x0 + 23.5 * s, y0 + 5 * s, x0 + 8 * s, y0 + 11.5 * s, x0 + 39 * s, y0 + 11.5 * s, 'F');
            doc.triangle(x0 + 8 * s, y0 + 11.5 * s, x0 + 39 * s, y0 + 11.5 * s, x0 + 23.5 * s, y0 + 18 * s, 'F');
        };
        mark(M, 40, 26);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(18);
        doc.setTextColor(...ink);
        doc.text(receipt.platform || 'Campus Placement', M + 36, 62);

        let subY = 80;
        if (receipt.college?.name) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(10.5);
            doc.setTextColor(...soft);
            doc.text(receipt.college.name, M + 36, subY);
            subY += 15;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...accent);
        doc.text('PAYMENT RECEIPT', W - M, 62, { align: 'right' });
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...soft);
        doc.text(receipt.payment.id, W - M, 78, { align: 'right' });

        doc.setDrawColor(...line);
        doc.setLineWidth(1);
        doc.line(M, subY + 6, W - M, subY + 6);

        // the amount, and the same amount in words
        let y = subY + 46;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(...soft);
        doc.text('AMOUNT PAID', M, y);
        y += 34;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(30);
        doc.setTextColor(...ink);
        doc.text(rupees(receipt.payment.amount), M, y);
        y += 18;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(...soft);
        doc.text(receipt.amountInWords, M, y);
        y += 30;

        // what the money was for, and the trail a support desk would ask for
        const rows: [string, string][] = [
            ['Paid for', receipt.payment.title],
            ['Details', receipt.payment.detail || '-'],
            ['Paid on', receipt.paidAtLabel],
            ['Payment ID', receipt.payment.providerPaymentId || receipt.payment.id],
            ['Order ID', receipt.payment.orderId || '-'],
            ['Payer', receipt.payer.name],
            ['Email', receipt.payer.email || '-'],
            ['Method', receipt.methodLabel],
            ['Status', 'Paid'],
        ];
        const labelX = M;
        const valueX = M + 132;
        for (const [label, value] of rows) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9.5);
            doc.setTextColor(...soft);
            doc.text(label, labelX, y);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(...ink);
            const wrapped = doc.splitTextToSize(String(value || '-'), W - M - valueX);
            doc.text(wrapped, valueX, y);
            y += 15 * Math.max(1, wrapped.length) + 8;
            doc.setDrawColor(...line);
            doc.setLineWidth(0.6);
            doc.line(M, y - 6, W - M, y - 6);
        }

        // footer, tucked under the last row rather than stranded at the bottom of the page
        const footY = Math.min(y + 24, doc.internal.pageSize.getHeight() - 90);
        doc.setDrawColor(...line);
        doc.setLineWidth(1);
        doc.line(M, footY, W - M, footY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...ink);
        doc.text(receipt.footer || 'This is a computer generated receipt.', M, footY + 20);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...soft);
        const trail = [receipt.platform, receipt.college?.name].filter(Boolean).join(' · ');
        doc.text(`${trail}${trail ? ' · ' : ''}Keep this slip for your records.`, M, footY + 35);
        return doc;
    }
}
