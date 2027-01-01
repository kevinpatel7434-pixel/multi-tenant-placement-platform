import { Component, EventEmitter, Input, OnDestroy, Output, signal } from '@angular/core';

/**
 * Six-digit email code entry: one box per digit, a countdown, and a Resend that
 * stays disabled until the countdown ends. Typing or pasting fills the boxes; the
 * parent gets the code once all six are in.
 */
@Component({
    selector: 'app-code-step',
    standalone: true,
    template: `
        <div class="code-step">
            @if (hint) {
                <p class="muted" style="margin: 0 0 10px">
                    No email was sent in local test mode. Use the code below for <strong>{{ email }}</strong>; it expires in ten minutes.
                </p>
            } @else {
                <p class="muted" style="margin: 0 0 10px">
                    We sent a six-digit code to <strong>{{ email }}</strong>. It works once and expires in ten minutes.
                </p>
            }
            @if (hint) {
                <div class="notice accent" style="margin-bottom: 10px">
                    Local test code: <strong>{{ hint }}</strong>
                </div>
            }
            <div class="code-boxes" (paste)="onPaste($event)">
                @for (d of boxes; track $index; let i = $index) {
                    <input
                        #box
                        class="code-box"
                        inputmode="numeric"
                        autocomplete="one-time-code"
                        maxlength="1"
                        [value]="digits()[i]"
                        [attr.aria-label]="'Digit ' + (i + 1)"
                        (input)="onInput(i, box)"
                        (keydown)="onKey($event, i, box)" />
                }
            </div>
            <div class="inline" style="margin-top: 12px; gap: 10px">
                <button type="button" class="btn" [disabled]="digits().join('').length !== 6 || busy" (click)="submit()">
                    {{ busy ? 'Checking...' : 'Verify code' }}
                </button>
                <button type="button" class="btn ghost" [disabled]="seconds() > 0 || busy" (click)="resend.emit()">
                    {{ seconds() > 0 ? 'Resend in ' + seconds() + 's' : 'Resend code' }}
                </button>
            </div>
            <p class="tiny muted" style="margin-top: 10px">The last code stops working as soon as a new one is sent.</p>
        </div>
    `,
})
export class CodeStepComponent implements OnDestroy {
    @Input() email = '';
    @Input() busy = false;
    @Input() hint: string | null = null;
    @Input() set reset(value: number) {
        if (value) this.start();
    }
    @Output() code = new EventEmitter<string>();
    @Output() resend = new EventEmitter<void>();

    readonly boxes = [0, 1, 2, 3, 4, 5];
    readonly digits = signal<string[]>(['', '', '', '', '', '']);
    readonly seconds = signal(0);
    private timer: ReturnType<typeof setInterval> | null = null;

    ngOnDestroy(): void { this.stop(); }

    /** Called by the parent after every send, including a resend. */
    start(): void {
        this.digits.set(['', '', '', '', '', '']);
        this.stop();
        this.seconds.set(60);
        this.timer = setInterval(() => {
            const left = this.seconds() - 1;
            this.seconds.set(left > 0 ? left : 0);
            if (left <= 0) this.stop();
        }, 1000);
    }

    private stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    onInput(index: number, box: HTMLInputElement): void {
        const clean = box.value.replace(/\D/g, '').slice(-1);
        box.value = clean;
        const next = [...this.digits()];
        next[index] = clean;
        this.digits.set(next);
        if (clean && index < 5) {
            const sibling = box.parentElement?.children[index + 1] as HTMLInputElement | undefined;
            sibling?.focus();
        }
        if (next.every((d) => d)) this.submit();
    }

    onKey(event: KeyboardEvent, index: number, box: HTMLInputElement): void {
        if (event.key === 'Backspace' && !box.value && index > 0) {
            const sibling = box.parentElement?.children[index - 1] as HTMLInputElement | undefined;
            sibling?.focus();
        }
    }

    onPaste(event: ClipboardEvent): void {
        const text = (event.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
        if (!text) return;
        event.preventDefault();
        this.digits.set(text.padEnd(6, ' ').slice(0, 6).split('').map((c) => (c === ' ' ? '' : c)));
        if (text.length === 6) this.submit();
    }

    submit(): void {
        const value = this.digits().join('');
        if (value.length === 6) this.code.emit(value);
    }
}
