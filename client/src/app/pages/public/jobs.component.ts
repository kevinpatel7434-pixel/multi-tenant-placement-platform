import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, PublicJob, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../core/icon.component';
import { ThemeService } from '../../core/theme.service';

/**
 * The public job search behind the home page's search bar. Anyone can look:
 * every open drive, which college runs it and what it needs. Applying is the
 * first thing that needs an account.
 */
@Component({
    selector: 'app-public-jobs',
    imports: [RouterLink, FormsModule, IconComponent, DecimalPipe, DatePipe],
    template: `
        <header class="pub-top">
            <a class="pub-brand" routerLink="/"><span class="pub-mark">CPP</span><span>Campus Placement Platform</span></a>
            <div class="inline" style="gap: 8px">
                <button type="button" class="btn ghost sm" (click)="theme.toggle()"><app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'"></app-icon>{{ theme.theme() === 'dark' ? 'Light' : 'Dark' }}</button>
                @if (auth.signedIn()) {
                    <a class="btn sm" routerLink="/student/drives"><app-icon name="jobboard"></app-icon>My drives</a>
                } @else {
                    <a class="btn ghost sm" routerLink="/login">Sign in</a>
                    <a class="btn sm" routerLink="/register">Create an account</a>
                }
            </div>
        </header>

        <main class="pub-wrap">
            <p class="land-eyebrow">Job search</p>
            <h1 style="margin-top: 8px">Every open drive on the platform</h1>
            <p class="muted" style="max-width: 62ch; margin-top: 10px">
                Search by role, company or skill. Each drive shows the college running it, the package and what it asks for.
            </p>

            <form class="job-search" (ngSubmit)="search()">
                <label class="job-search-field">
                    <app-icon name="search"></app-icon>
                    <input name="q" [(ngModel)]="query" placeholder="Role, company or skill" aria-label="Role, company or skill" />
                </label>
                <span class="job-search-split" aria-hidden="true"></span>
                <label class="job-search-field">
                    <app-icon name="colleges"></app-icon>
                    <input name="where" [(ngModel)]="where" placeholder="City or college" aria-label="City or college" />
                </label>
                <button type="submit" class="btn job-search-go">Find jobs</button>
            </form>

            @if (error()) { <div class="notice bad" style="margin: 16px 0">{{ error() }}</div> }

            <div class="inline" style="justify-content: space-between; margin-top: 18px">
                <p class="tiny muted" style="margin: 0">{{ loading() ? 'Searching…' : count() + (count() === 1 ? ' job' : ' jobs') + ' found' }}</p>
                @if (query() || where()) {
                    <button type="button" class="linkish" (click)="clear()">Clear search</button>
                }
            </div>

            <div class="job-grid">
                @for (job of jobs(); track job.id) {
                    <article class="job-card">
                        <div class="job-card-top">
                            <span class="job-mark">{{ job.company.slice(0, 2).toUpperCase() }}</span>
                            <div>
                                <h3 class="job-role">{{ job.roleTitle }}</h3>
                                <p class="job-company">{{ job.company }}<span class="muted"> · {{ job.college }}</span></p>
                            </div>
                        </div>
                        <div class="job-facts">
                            <span><b>{{ job.ctc | number:'1.0-1' }} LPA</b><em>Package</em></span>
                            <span><b>{{ job.seats }}</b><em>{{ job.seats === 1 ? 'seat' : 'seats' }}</em></span>
                            <span><b>{{ daysLeft(job.deadline) }}</b><em>days left</em></span>
                        </div>
                        <div class="job-chips">
                            <span class="chip">{{ job.category || 'Role' }}</span>
                            @if (job.city) { <span class="chip">{{ job.city }}</span> }
                            <span class="chip">CGPA {{ job.minCgpa }}+</span>
                            @if (job.requiresAptitude) { <span class="chip">Aptitude test</span> }
                        </div>
                        <div class="job-actions">
                            <a class="btn sm" [routerLink]="auth.signedIn() ? '/student/drives' : '/login'">{{ auth.signedIn() ? 'Open in my drives' : 'Sign in to apply' }}</a>
                            <span class="tiny muted">Closes {{ job.deadline | date:'d MMM' }}</span>
                        </div>
                    </article>
                } @empty {
                    @if (!loading()) {
                        <div class="card" style="padding: 22px; grid-column: 1 / -1">
                            <p style="margin: 0"><strong>No open drives match that search.</strong></p>
                            <p class="muted" style="margin: 6px 0 0">Try a shorter word, or clear the search to see every drive.</p>
                        </div>
                    }
                }
            </div>
        </main>
    `,
})
export class PublicJobsComponent implements OnInit {
    private readonly api = inject(ApiService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    readonly auth = inject(AuthService);
    readonly theme = inject(ThemeService);

    readonly jobs = signal<PublicJob[]>([]);
    readonly count = signal(0);
    readonly loading = signal(true);
    readonly error = signal('');
    readonly query = signal('');
    readonly where = signal('');

    queryText = '';
    whereText = '';

    ngOnInit(): void {
        const params = this.route.snapshot.queryParamMap;
        this.queryText = params.get('q') || '';
        this.whereText = params.get('where') || '';
        this.query.set(this.queryText);
        this.where.set(this.whereText);
        this.load();
    }

    search(): void {
        this.query.set(this.queryText.trim());
        this.where.set(this.whereText.trim());
        void this.router.navigate([], {
            queryParams: { q: this.query() || null, where: this.where() || null },
            queryParamsHandling: '',
            replaceUrl: true,
        });
        this.load();
    }

    clear(): void {
        this.queryText = '';
        this.whereText = '';
        this.search();
    }

    daysLeft(deadline: string): number {
        const ms = new Date(deadline).getTime() - Date.now();
        return Math.max(0, Math.ceil(ms / 86400000));
    }

    private load(): void {
        this.loading.set(true);
        this.api.publicJobs(this.query(), this.where()).subscribe({
            next: (res) => {
                this.jobs.set(res.jobs);
                this.count.set(res.count);
                this.loading.set(false);
            },
            error: (err) => {
                this.error.set(errorText(err));
                this.loading.set(false);
            },
        });
    }
}
