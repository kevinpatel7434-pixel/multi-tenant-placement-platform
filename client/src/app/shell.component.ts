import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService } from './core/api.service';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { NAV, PROFILE_PATH } from './core/nav';
import { Application, ROLE_LABELS, homeFor } from './core/models';
import { ThemeService } from './core/theme.service';
import { IconComponent } from './core/icon.component';
import { CandidateRecordComponent } from './core/candidate-record.component';
import { runEntryMotion } from './core/motion';
import { flipIcon, pop } from './core/micro';

@Component({
    selector: 'app-shell',
    imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, CandidateRecordComponent],
    template: `
        <div class="app-shell" [style.--college]="accent()">
            <header class="topbar">
                <div class="brand">
                    @if (auth.logoUrl(); as logo) {
                        <img class="brand-mark-img" [src]="logo" [alt]="auth.tenantName() + ' logo'" />
                    } @else {
                        <span class="brand-mark">{{ logoText() }}</span>
                    }
                    <span>
                        Campus Placement
                        <div class="brand-sub">{{ auth.tenantName() }}</div>
                    </span>
                </div>

                @if (planLabel()) {
                    <span class="chip accent">{{ planLabel() }}</span>
                }

                <button type="button" class="btn ghost sm nav-toggle"
                    [attr.aria-expanded]="navOpen()" aria-controls="app-navigation"
                    aria-label="Toggle navigation" (click)="toggleNav()">
                    {{ navOpen() ? 'Close menu' : 'Menu' }}
                </button>

                @if (stages().length) {
                    <div class="stage-strip" aria-label="Pipeline stage counts">
                        @for (row of stages(); track row.stage) {
                            <button type="button" class="stage-pill" [class]="'stage-pill tone-' + row.tone"
                                [attr.aria-pressed]="stageOpen() === row.stage" (click)="openStage(row.stage)">
                                <span class="stage-name">{{ row.label }}</span>
                                <span class="stage-count">{{ row.count }}</span>
                            </button>
                        }
                    </div>
                }

                <div class="topbar-right">
                    @if (readOnly()) {
                        <span class="chip warn dot">Read-only: plan expired</span>
                    }
                    <a class="user-chip user-chip--link" [routerLink]="profilePath()" title="Edit your profile" aria-label="Edit your profile">
                        <span class="user-chip-avatar" aria-hidden="true">{{ initials() }}</span>
                        <span class="user-chip-text">
                            <strong>{{ auth.user()?.name }}</strong>
                            <span>{{ roleLabel() }}</span>
                        </span>
                    </a>
                    <button type="button" class="btn ghost sm" (click)="toggleTheme($event)">
                        <app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'"></app-icon>{{ theme.theme() === 'dark' ? 'Light' : 'Dark' }}
                    </button>
                    <button type="button" class="btn ghost sm" (click)="auth.signOut()"><app-icon name="signout"></app-icon>Sign out</button>
                </div>
            </header>

            <div class="layout">
                <aside class="sidebar" id="app-navigation" [class.mobile-open]="navOpen()">
                    @for (group of nav(); track group.title; let groupIndex = $index) {
                        <div class="nav-group">
                            <div class="nav-title">{{ group.title }}</div>
                            @for (item of group.items; track item.path; let itemIndex = $index) {
                                <a class="nav-link" [routerLink]="item.path" routerLinkActive="active"
                                    [routerLinkActiveOptions]="{ exact: item.path.split('/').length === 2 }"
                                    [style.animation-delay]="((groupIndex * 8 + itemIndex) * 24) + 'ms'"
                                    (click)="closeMobileNav()">
                                    <app-icon [name]="item.icon"></app-icon><span class="nav-label">{{ item.label }}</span>
                                </a>
                            }
                        </div>
                    }
                </aside>
                <main>
                    <router-outlet />
                </main>
            </div>

            @if (stageOpen()) {
                <div class="stage-modal-backdrop" (click)="closeStage()">
                    <div class="stage-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
                        <div class="stage-modal-head">
                            <div>
                                <h2>{{ stageTitle() }}</h2>
                                <div class="sub">{{ stageRows().length }} candidate(s) in this stage</div>
                            </div>
                            <button type="button" class="btn ghost sm" (click)="closeStage()"><app-icon name="close"></app-icon>Close</button>
                        </div>
                        <div class="stage-modal-body">
                            <div class="stage-list">
                                @for (row of stageRows(); track row.id) {
                                    <button type="button" class="stage-list-row" [class.is-open]="studentOpen() === row.id" (click)="viewStudent(row.id)">
                                        <span class="stage-list-name">{{ row.student?.name }}</span>
                                        <span class="stage-list-meta">{{ row.student?.rollNo }} · {{ row.student?.branch }} · {{ row.company?.name }}</span>
                                        <span class="stage-list-view">View</span>
                                    </button>
                                }
                                @if (!stageRows().length) {
                                    <div class="empty">Nobody is at this stage right now.</div>
                                }
                            </div>
                            @if (studentRow(); as row) {
                                <div class="stage-detail">
                                    <app-candidate-record [app]="row" />
                                </div>
                            } @else {
                                <div class="stage-detail is-empty">Pick a candidate to see their full record.</div>
                            }
                        </div>
                    </div>
                </div>
            }
        </div>
    `,
})
export class ShellComponent implements OnInit {
    readonly auth = inject(AuthService);
    readonly theme = inject(ThemeService);
    private readonly api = inject(ApiService);
    private readonly router = inject(Router);

    // Stage counts live in the top bar so the officer sees the whole pipeline
    // without opening the board. Only the two roles that work the pipeline get them.
    private readonly apps = signal<Application[]>([]);
    readonly stages = computed(() => {
        const role = this.auth.role();
        if (role !== 'tpo' && role !== 'recruiter') return [];
        const rows = this.apps();
        if (!rows.length) return [];
        const order: { stage: string; label: string; tone: string }[] = [
            { stage: 'technical', label: 'Technical', tone: 'plain' },
            { stage: 'hr', label: 'HR', tone: 'plain' },
            { stage: 'offer_extended', label: 'Offer extended', tone: 'accent' },
            { stage: 'offer_accepted', label: 'Offer accepted', tone: 'ok' },
            { stage: 'rejected', label: 'Rejected', tone: 'bad' },
        ];
        return order.map((row) => ({
            ...row,
            count: rows.filter((a) => a.currentStage === row.stage).length,
        }));
    });

    // Clicking a pill opens the candidates in that stage; View opens the full record.
    readonly stageOpen = signal<string | null>(null);
    readonly studentOpen = signal<string | null>(null);
    readonly stageRows = computed(() => {
        const stage = this.stageOpen();
        if (!stage) return [];
        return this.apps().filter((a) => a.currentStage === stage);
    });
    readonly stageTitle = computed(() => {
        const stage = this.stageOpen();
        const row = this.stages().find((r) => r.stage === stage);
        return row ? row.label : 'Pipeline';
    });
    readonly studentRow = computed(() => this.stageRows().find((a) => a.id === this.studentOpen()) || null);
    readonly navOpen = signal(false);

    toggleNav(): void {
        this.navOpen.update((open) => !open);
    }
    /** The icon turns over as the theme changes, so the swap reads as one action. */
    toggleTheme(event: Event): void {
        const btn = event.currentTarget as HTMLElement | null;
        flipIcon(btn?.querySelector('app-icon') ?? btn);
        this.theme.toggle();
    }
    closeMobileNav(): void {
        this.navOpen.set(false);
    }
    openStage(stage: string): void {
        this.stageOpen.set(stage);
        this.studentOpen.set(null);
        // The pill is also the page filter: the pipeline list opens on that stage.
        const role = this.auth.role();
        const path = role === 'recruiter' ? '/recruiter/pipeline' : '/tpo/pipeline';
        void this.router.navigate([path], { queryParams: { stage } });
    }
    closeStage(): void {
        this.stageOpen.set(null);
        this.studentOpen.set(null);
    }
    viewStudent(id: string): void {
        this.studentOpen.set(this.studentOpen() === id ? null : id);
    }

    ngOnInit(): void {
        this.loadStages();
        // The first paint has no NavigationEnd after data arrives, so run once more.
        setTimeout(() => runEntryMotion(document.querySelector('main') || document), 700);
        this.router.events.subscribe((event) => {
            if (event instanceof NavigationEnd) {
                this.loadStages();
                // Numbers count up once per page: the page is painted by then.
                const paint = () => runEntryMotion(document.querySelector('main') || document);
                setTimeout(paint, 80);
                setTimeout(paint, 450);
            }
        });
    }

    private loadStages(): void {
        const role = this.auth.role();
        if (role !== 'tpo' && role !== 'recruiter') return;
        this.api.applications().subscribe({
            next: (res) => {
                this.apps.set(res.applications);
                // Count up once the real numbers are in the DOM, and bump a count that moved.
                setTimeout(() => {
                    runEntryMotion(document.querySelector('main') || document);
                    this.popChangedStageCounts();
                }, 40);
            },
            error: () => this.apps.set([]),
        });
    }

    /** The last count drawn per stage, so only a count that actually moved bumps. */
    private readonly lastStageCounts = new Map<string, string>();

    private popChangedStageCounts(): void {
        document.querySelectorAll<HTMLElement>('.stage-pill').forEach((pill) => {
            const stage = pill.querySelector('.stage-name')?.textContent?.trim() || '';
            const count = pill.querySelector<HTMLElement>('.stage-count');
            const value = count?.textContent?.trim() || '';
            const previous = this.lastStageCounts.get(stage);
            if (previous !== undefined && previous !== value) pop(count);
            this.lastStageCounts.set(stage, value);
        });
    }

    readonly nav = computed(() => {
        const role = this.auth.role();
        return role ? NAV[role] : [];
    });
    /** The name beside the theme button opens this role's profile page. */
    readonly profilePath = computed(() => {
        const role = this.auth.role();
        return role ? PROFILE_PATH[role] : homeFor(role);
    });
    readonly initials = computed(() => {
        const name = (this.auth.user()?.name || '').trim();
        if (!name) return '?';
        return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
    });
    readonly roleLabel = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : '';
    });
    readonly accent = computed(() => this.auth.accent());
    readonly logoText = computed(() => {
        const tenant = this.auth.tenant();
        const branding = tenant?.settings?.branding ?? tenant?.branding;
        return branding?.logoText || 'CPP';
    });
    readonly planLabel = computed(() => {
        const sub = this.auth.subscription();
        if (!sub) return '';
        const name = sub.plan?.name ?? sub.planId.replace('plan-', '');
        return `${name} plan`;
    });
    readonly readOnly = computed(() => {
        const sub = this.auth.subscription();
        if (!sub || this.auth.role() === 'super_admin' || this.auth.role() === 'recruiter') return false;
        return !['active', 'trial'].includes(sub.status);
    });
}
