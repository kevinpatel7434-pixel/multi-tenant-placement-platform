import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, PublicMentor, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../core/icon.component';
import { AvatarComponent } from '../../core/avatar.component';

/**
 * One mentor, publicly readable: what the session covers, how long it runs, what
 * it costs and which slots are open. Booking needs a signed-in student; anyone
 * else is sent to the login page and brought straight back here.
 */
@Component({
    selector: 'app-public-mentor-detail',
    imports: [RouterLink, IconComponent, AvatarComponent],
    template: `
        <header class="pub-top">
            <a class="pub-brand" routerLink="/"><span class="pub-mark">CPP</span><span>Campus Placement Platform</span></a>
            <div class="inline" style="gap: 8px">
                <a class="btn ghost sm" routerLink="/mentors"><app-icon name="arrowright"></app-icon>All mentors</a>
                @if (auth.signedIn()) {
                    <a class="btn sm" routerLink="/student/mentors"><app-icon name="star"></app-icon>My sessions</a>
                } @else {
                    <a class="btn sm" routerLink="/login">Sign in</a>
                }
            </div>
        </header>

        <main class="pub-wrap">
            @if (error()) { <div class="notice bad" style="margin-bottom: 16px">{{ error() }}</div> }
            @if (message()) { <div class="notice ok" style="margin-bottom: 16px">{{ message() }}</div> }

            @if (mentor(); as m) {
                <p class="land-eyebrow">Mentor session</p>
                <div class="inline" style="gap: 14px; align-items: center; margin-top: 8px">
                    <app-avatar [name]="m.name || ''" [photo]="m.photoUrl" [size]="64" />
                    <h1 style="margin: 0">{{ m.name }}</h1>
                </div>
                <div class="inline" style="gap: 6px; margin: 10px 0 14px; flex-wrap: wrap">
                    @for (topic of m.expertise; track topic) { <span class="chip">{{ topic }}</span> }
                    <span class="chip ok">₹{{ m.ratePerSession }} per session</span>
                    <span class="chip">{{ minutes }} minutes</span>
                </div>
                <p class="muted" style="max-width: 64ch; line-height: 1.6">{{ m.bio }}</p>

                <div class="card" style="margin-top: 20px">
                    <div class="card-head">
                        <div>
                            <h2>Open slots</h2>
                            <div class="card-title-note">Times are in your local timezone. A booked slot disappears from this list.</div>
                        </div>
                    </div>
                    <div class="card-body flush">
                        <div class="table-wrap"><table class="table">
                            <thead><tr><th>When</th><th class="num">Length</th><th class="num">Price</th><th>Book</th></tr></thead>
                            <tbody>
                                @for (slot of m.slots; track slot.id) {
                                    <tr>
                                        <td class="cell-strong">{{ when(slot.startsAt) }}</td>
                                        <td class="num">{{ slot.minutes }} min</td>
                                        <td class="num">₹{{ m.ratePerSession }}</td>
                                        <td>
                                            <button type="button" class="btn sm" [disabled]="busy()" (click)="book(m, slot.id)">
                                                <app-icon name="check"></app-icon>{{ auth.signedIn() ? 'Book this session' : 'Sign in to book' }}
                                            </button>
                                        </td>
                                    </tr>
                                } @empty {
                                    <tr><td colspan="4"><div class="empty">No open slot right now. Check back, or ask the placement cell.</div></td></tr>
                                }
                            </tbody>
                        </table></div>
                    </div>
                </div>

                <div class="notice accent" style="margin-top: 16px">
                    The fee is held in simulated escrow when you book. It releases to the mentor after both of you join, with the platform keeping {{ commissionPct() }}%; if the mentor misses the window you are refunded automatically. No money moves in this build.
                </div>
            } @else if (!error()) {
                <div class="empty">Loading the mentor...</div>
            }
        </main>
    `,
})
export class PublicMentorDetailComponent implements OnInit {
    readonly auth = inject(AuthService);
    private readonly api = inject(ApiService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);

    readonly mentor = signal<PublicMentor | null>(null);
    readonly commissionPct = signal(15);
    readonly error = signal('');
    readonly message = signal('');
    readonly busy = signal(false);
    minutes = 45;

    ngOnInit(): void { this.load(); }

    load(): void {
        const id = this.route.snapshot.paramMap.get('id') || '';
        this.api.publicMentor(id).subscribe({
            next: (res) => {
                this.mentor.set(res.mentor);
                this.commissionPct.set(res.commissionPct);
                if (res.mentor.slots.length) this.minutes = res.mentor.slots[0].minutes;
            },
            error: (err) => this.error.set(errorText(err)),
        });
    }

    when(iso: string): string {
        const date = new Date(iso);
        return date.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    }

    book(mentor: PublicMentor, slotId: string): void {
        // Nothing beyond the list is readable without an account, so a visitor is
        // sent to sign in and returned to this exact mentor afterwards.
        if (!this.auth.signedIn()) {
            this.router.navigate(['/login'], { queryParams: { next: `/mentors/${mentor.id}` } });
            return;
        }
        if (this.auth.role() !== 'student') {
            this.error.set('Only a student account can book a session.');
            return;
        }
        this.busy.set(true);
        this.error.set('');
        this.api.bookMentor({ mentorId: mentor.id, slotId }).subscribe({
            next: () => {
                this.busy.set(false);
                this.message.set('Session booked. The fee is held in simulated escrow; join it from My sessions.');
                this.load();
            },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }
}
