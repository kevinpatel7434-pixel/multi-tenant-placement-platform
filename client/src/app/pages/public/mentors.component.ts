import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, PublicMentor, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../core/icon.component';
import { AvatarComponent } from '../../core/avatar.component';
import { ThemeService } from '../../core/theme.service';

/**
 * The public mentor list. Anyone can read it without an account: who mentors,
 * what they teach, what a session costs and which slots are open. Booking is the
 * first thing that needs a signed-in student.
 */
@Component({
    selector: 'app-public-mentors',
    imports: [RouterLink, IconComponent, AvatarComponent],
    template: `
        <header class="pub-top">
            <a class="pub-brand" routerLink="/"><span class="pub-mark">CPP</span><span>Campus Placement Platform</span></a>
            <div class="inline" style="gap: 8px">
                <button type="button" class="btn ghost sm" (click)="theme.toggle()"><app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'"></app-icon>{{ theme.theme() === 'dark' ? 'Light' : 'Dark' }}</button>
                @if (auth.signedIn()) {
                    <a class="btn sm" routerLink="/student/mentors"><app-icon name="star"></app-icon>My sessions</a>
                } @else {
                    <a class="btn ghost sm" routerLink="/login">Sign in</a>
                    <a class="btn sm" routerLink="/register">Create an account</a>
                }
            </div>
        </header>

        <main class="pub-wrap">
            <p class="land-eyebrow">Mentors</p>
            <h1 style="margin-top: 8px">Book a session with someone who has done the job</h1>
            <p class="muted" style="max-width: 62ch; margin-top: 10px">
                Browse who mentors, what they teach and what a session costs. You only need an account when you book one.
            </p>

            @if (error()) { <div class="notice bad" style="margin: 16px 0">{{ error() }}</div> }

            <div class="pub-grid" style="margin-top: 22px">
                @for (mentor of mentors(); track mentor.id) {
                    <article class="card">
                        <div class="card-body">
                            <div class="inline" style="justify-content: space-between; align-items: flex-start">
                                <div class="inline" style="gap: 10px; align-items: center">
                                    <app-avatar [name]="mentor.name || ''" [photo]="mentor.photoUrl" [size]="44" />
                                    <div>
                                    <div class="cell-strong" style="font-size: clamp(16.5px, calc(15px + 0.18vw), 18.75px)">{{ mentor.name }}</div>
                                    <div class="cell-sub">₹{{ mentor.ratePerSession }} per session</div>
                                    </div>
                                </div>
                                <span class="chip ok">{{ mentor.slots.length }} {{ mentor.slots.length === 1 ? 'slot' : 'slots' }} open</span>
                            </div>
                            <div class="inline" style="gap: 6px; margin: 10px 0; flex-wrap: wrap">
                                @for (topic of mentor.expertise; track topic) { <span class="chip">{{ topic }}</span> }
                            </div>
                            <p class="tiny muted" style="line-height: 1.5">{{ mentor.bio }}</p>
                            <a class="btn sm block" style="margin-top: 12px" [routerLink]="['/mentors', mentor.id]"><app-icon name="open"></app-icon>See sessions</a>
                        </div>
                    </article>
                } @empty {
                    <div class="empty">No mentor is listed yet.</div>
                }
            </div>

            <div class="notice accent" style="margin-top: 22px">
                Sessions are paid in simulated escrow: the fee is held until both sides join, then released to the mentor with the platform keeping {{ commissionPct() }}%. No money moves in this build.
            </div>

            <p class="tiny muted" style="margin-top: 16px">
                Teach on the platform? <a routerLink="/register" [queryParams]="{ as: 'mentor' }">Apply as a mentor</a>.
            </p>
        </main>
    `,
})
export class PublicMentorsComponent implements OnInit {
    readonly auth = inject(AuthService);
    readonly theme = inject(ThemeService);
    private readonly api = inject(ApiService);
    readonly mentors = signal<PublicMentor[]>([]);
    readonly commissionPct = signal(15);
    readonly error = signal('');

    ngOnInit(): void {
        this.api.publicMentors().subscribe({
            next: (res) => { this.mentors.set(res.mentors); this.commissionPct.set(res.commissionPct); },
            error: (err) => this.error.set(errorText(err)),
        });
    }
}
