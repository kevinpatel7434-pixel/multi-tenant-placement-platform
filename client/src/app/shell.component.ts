import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, AppNotification } from './core/api.service';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { NAV, PROFILE_PATH } from './core/nav';
import { Application, ROLE_LABELS, homeFor } from './core/models';
import { ThemeService } from './core/theme.service';
import { DuoIconName, IconComponent } from './core/icon.component';
import { CandidateRecordComponent } from './core/candidate-record.component';
import { AvatarComponent } from './core/avatar.component';
import { BrandMarkComponent } from './core/brand-mark.component';
import { CachedImageDirective } from './core/cached-image.directive';
import { SkeletonComponent } from './core/skeleton.component';
import { BusyDirective } from './core/busy.directive';
import { runEntryMotion } from './core/motion';
import { flipIcon, pop } from './core/micro';

/* The phone quick row is the five or six things a role reaches for most. Each one gets its
   own two-tone glyph and its own tint, so the row reads as a set of distinct actions rather
   than five copies of the same circle. Everything unmapped keeps its nav icon. */
const QUICK_ACTIONS: Record<string, { icon: DuoIconName; tint: string }> = {
    '/tpo/recruiters': { icon: 'duo-recruiters', tint: '#2f5fc4' },
    '/tpo/pipeline': { icon: 'duo-pipeline', tint: '#0f8f86' },
    '/tpo/insights': { icon: 'duo-insights', tint: '#6a4fc8' },
    '/tpo/plan': { icon: 'duo-plans', tint: '#b0791a' },
    '/recruiter/credits': { icon: 'duo-plans', tint: '#b0791a' },
    '/student/coding': { icon: 'duo-coding', tint: '#4a63d8' },
    '/student/drives': { icon: 'duo-job', tint: '#2b8a5a' },
    '/student/applications': { icon: 'duo-applications', tint: '#3a7ca5' },
    '/student/mentors': { icon: 'duo-mentors', tint: '#b34d7d' },
};
const QUICK_FALLBACK_TINT = '#3b53c9';

@Component({
    selector: 'app-shell',
    imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, CandidateRecordComponent, FormsModule, AvatarComponent, BrandMarkComponent, CachedImageDirective, SkeletonComponent, BusyDirective],
    template: `
        <div class="app-shell" [style.--college]="accent()">
            @if (bellOpen()) {
                <button type="button" class="panel-scrim" aria-label="Close notifications" (click)="bellOpen.set(false)"></button>
            }
            <header class="topbar">
                <a class="mob-head" [routerLink]="profilePath()" title="Your profile" aria-label="Open your profile">
                    <app-avatar class="mob-avatar" [name]="auth.user()?.name || ''" [photo]="auth.user()?.photoUrl" [size]="40" />
                    <span class="mob-hello">
                        <span class="mob-greet">{{ greeting() }}</span>
                        <strong>Hello, {{ firstName() }}</strong>
                    </span>
                    <app-icon class="mob-head-go" name="arrowright" aria-hidden="true"></app-icon>
                </a>
                <div class="brand">
                    <app-brand-mark class="brand-mark-svg" [size]="34" />
                    <span>
                        Campus Placement
                        <div class="brand-sub">
                            @if (auth.logoUrl(); as logo) {
                                <img class="brand-tenant-logo" [appCachedImage]="logo" [alt]="auth.tenantName() + ' logo'" />
                            }
                            {{ auth.tenantName() }}
                        </div>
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
                    <div class="bell-wrap">
                        <button type="button" class="btn ghost sm bell-btn" [class.has-unread]="bell().unread > 0" (click)="toggleBell($event)"
                            [attr.aria-expanded]="bellOpen()" [attr.aria-label]="bell().unread ? bell().unread + ' unread notifications' : 'Notifications'">
                            <app-icon name="bell"></app-icon>
                            @if (bell().unread) {
                                <span class="bell-badge">{{ bell().unread > 9 ? '9+' : bell().unread }}</span>
                            }
                        </button>
                        @if (bellOpen()) {
                            <div class="bell-panel" role="dialog" aria-label="Notifications" (click)="$event.stopPropagation()">
                                <div class="bell-head">
                                    <strong>Notifications</strong>
                                    <span class="bell-actions">
                                        @if (bell().unread) {
                                            <button type="button" class="btn ghost sm" (click)="markAllRead()">Mark all read</button>
                                        }
                                        @if (bell().items.length && !clearAsk()) {
                                            <button type="button" class="btn ghost sm bell-clear-all" (click)="askClearAll()">Clear all</button>
                                        }
                                    </span>
                                </div>
                                @if (clearAsk()) {
                                    <div class="bell-confirm" role="alertdialog" aria-label="Clear all notifications">
                                        <strong>Clear all {{ bell().items.length }} notification{{ bell().items.length === 1 ? '' : 's' }}?</strong>
                                        <p>Every notification goes for good. Marking them read is a different thing, and keeps them here.</p>
                                        <div class="bell-confirm-actions">
                                            <button type="button" class="btn ghost sm" (click)="clearAsk.set(false)">Cancel</button>
                                            <button type="button" class="btn sm bell-danger" [appBusy]="clearing()" (click)="clearAll()">Clear all</button>
                                        </div>
                                    </div>
                                } @else if (bellLoading() && !bell().items.length) {
                                    <app-skeleton kind="rows" [rows]="3" />
                                } @else if (!bell().items.length) {
                                    <div class="bell-empty">
                                        <strong>No notifications</strong>
                                        <span>You are all caught up. Anything new shows up here.</span>
                                    </div>
                                } @else {
                                    @for (n of bell().items; track n.id) {
                                        <div class="bell-item" [class.unread]="!n.readAt">
                                            <button type="button" class="bell-open" (click)="openNotification(n)">
                                                <span class="bell-dot" aria-hidden="true"></span>
                                                <span class="bell-text">
                                                    <strong>{{ n.title }}</strong>
                                                    @if (n.body) { <span class="bell-body">{{ n.body }}</span> }
                                                    <span class="bell-when">{{ when(n.createdAt) }}</span>
                                                </span>
                                            </button>
                                            <button type="button" class="bell-clear" (click)="clearOne(n, $event)"
                                                [attr.aria-label]="'Clear notification: ' + n.title" title="Clear this notification">
                                                <app-icon name="close"></app-icon>
                                            </button>
                                        </div>
                                    }
                                }
                            </div>
                        }
                    </div>
                    <a class="user-chip user-chip--link" [routerLink]="profilePath()" title="Edit your profile" aria-label="Edit your profile">
                        <app-avatar class="user-chip-avatar" [name]="auth.user()?.name || ''" [photo]="auth.user()?.photoUrl" [size]="32" />
                        <span class="user-chip-text">
                            <strong>{{ auth.user()?.name }}</strong>
                            <span>{{ roleLabel() }}</span>
                        </span>
                    </a>
                    <button type="button" class="btn ghost sm" (click)="toggleTheme($event)">
                        <app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'"></app-icon>{{ theme.theme() === 'dark' ? 'Light' : 'Dark' }}
                    </button>
                    <button type="button" class="btn ghost sm" (click)="auth.signOut()"><app-icon name="signout"></app-icon>Sign out</button>
                    <button type="button" class="btn ghost sm mob-menu-btn" (click)="toggleNav()"
                        [attr.aria-expanded]="navOpen()" aria-controls="app-navigation" aria-label="More pages">
                        <app-icon name="menu"></app-icon>
                    </button>
                </div>
            </header>

            <div class="mob-quick" aria-label="Quick actions">
                @for (quick of mobileShortcuts(); track quick.path) {
                    <a class="mob-quick-item" [routerLink]="quick.path" routerLinkActive="active"
                        [routerLinkActiveOptions]="{ exact: quick.path.split('/').length === 2 }"
                        [style.--tint]="quick.tint"
                        (click)="closeMobileNav()">
                        <span class="qi"><app-icon [name]="quick.icon"></app-icon></span>
                        <span class="ql">{{ quick.short }}</span>
                    </a>
                }
                <button type="button" class="mob-quick-item" [style.--tint]="assistantTint" (click)="toggleChat()">
                    <span class="qi"><app-icon name="duo-assistant"></app-icon></span>
                    <span class="ql">Assistant</span>
                </button>
            </div>

            @if (navOpen()) {
                <button type="button" class="nav-scrim" aria-label="Close menu" (click)="closeMobileNav()"></button>
            }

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
                    <div class="nav-group nav-group--foot">
                        <a class="nav-link" [routerLink]="profilePath()" (click)="closeMobileNav()">
                            <app-icon name="profile"></app-icon>
                            <span class="nav-label">Profile</span>
                        </a>
                        <button type="button" class="nav-link" (click)="toggleChat()">
                            <app-icon name="search"></app-icon>
                            <span class="nav-label">Assistant</span>
                        </button>
                        <button type="button" class="nav-link" (click)="toggleTheme($event)">
                            <app-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'"></app-icon>
                            <span class="nav-label">{{ theme.theme() === 'dark' ? 'Light mode' : 'Dark mode' }}</span>
                        </button>
                        <button type="button" class="nav-link" (click)="auth.signOut()">
                            <app-icon name="signout"></app-icon>
                            <span class="nav-label">Sign out</span>
                        </button>
                    </div>
                </aside>
                <main>
                    <router-outlet />
                </main>
            </div>

            <nav class="mob-tabs" aria-label="Primary navigation">
                @for (tab of mobileTabs(); track tab.path) {
                    <a class="mob-tab" [routerLink]="tab.path" routerLinkActive="active"
                        [routerLinkActiveOptions]="{ exact: tab.path.split('/').length === 2 }"
                        (click)="closeMobileNav()">
                        <app-icon [name]="tab.icon"></app-icon>
                        <span>{{ tab.short }}</span>
                    </a>
                }
                <button type="button" class="mob-tab" [class.active]="navOpen()" (click)="toggleNav()"
                    [attr.aria-expanded]="navOpen()" aria-controls="app-navigation">
                    <app-icon name="menu"></app-icon>
                    <span>More</span>
                </button>
            </nav>

            <div class="assist">
                @if (chatOpen()) {
                    <button type="button" class="assist-scrim" aria-label="Close assistant" (click)="chatOpen.set(false)"></button>
                    <div class="assist-panel" role="dialog" aria-label="Ask about this college">
                        <div class="assist-head">
                            <strong>Assistant</strong>
                            <button type="button" class="btn ghost sm" (click)="chatOpen.set(false)" aria-label="Close assistant">Close</button>
                        </div>
                        <div class="assist-log">
                            @for (line of chatLog(); track $index) {
                                <div class="assist-msg" [class.mine]="line.who === 'you'">
                                    <span>{{ line.text }}</span>
                                </div>
                            }
                            @if (chatBusy()) { <div class="assist-msg"><span>Soch raha hoon...</span></div> }
                        </div>
                        <div class="assist-chips">
                            @for (chip of chatChips(); track chip) {
                                <button type="button" class="chip" (click)="askAssistant(chip)">{{ chip }}</button>
                            }
                        </div>
                        <form class="assist-form" (submit)="submitChat($event)">
                            <input class="input" name="assistQuestion" [(ngModel)]="chatDraft" placeholder="Kuch bhi poocho..." aria-label="Your question" />
                            <button type="submit" class="btn sm" [disabled]="chatBusy()">Ask</button>
                        </form>
                    </div>
                }
                <button type="button" class="assist-btn" (click)="toggleChat()" [attr.aria-expanded]="chatOpen()" aria-label="Ask the assistant">
                    <app-icon name="search"></app-icon>
                </button>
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

    // The assistant answers from this app's own data; there is no outside model behind it.
    readonly chatOpen = signal(false);
    readonly chatBusy = signal(false);
    chatDraft = '';
    readonly chatLog = signal<{ who: 'you' | 'bot'; text: string }[]>([]);
    readonly chatChips = signal<string[]>(['How many students are placed?', 'Which drives are open?', 'Highest package']);

    toggleChat(): void {
        // the assistant is its own layer: the phone drawer gets out of the way
        this.navOpen.set(false);
        this.chatOpen.update((open) => !open);
        if (this.chatOpen() && !this.chatLog().length) {
            this.chatLog.set([{ who: 'bot', text: 'Hi! Is college ke data se jawab de sakta hoon — students, drives, applications, packages. Kuch poocho.' }]);
        }
    }

    submitChat(event: Event): void {
        event.preventDefault();
        const text = String(this.chatDraft || '').trim();
        if (!text) return;
        this.chatDraft = '';
        this.askAssistant(text);
    }

    askAssistant(text: string): void {
        const question = String(text || '').trim();
        if (!question || this.chatBusy()) return;
        this.chatLog.update((log) => [...log, { who: 'you', text: question }]);
        this.chatBusy.set(true);
        this.api.askAssistant(question).subscribe({
            next: (res) => {
                this.chatBusy.set(false);
                this.chatLog.update((log) => [...log, { who: 'bot', text: res.answer }]);
                if (res.chips?.length) this.chatChips.set(res.chips);
            },
            error: () => {
                this.chatBusy.set(false);
                this.chatLog.update((log) => [...log, { who: 'bot', text: 'Jawab nahi de paya. Ek baar phir try karo.' }]);
            },
        });
    }

    // The bell: one list per user, kept small and read from the API whenever the page changes.
    readonly bell = signal<{ items: AppNotification[]; unread: number }>({ items: [], unread: 0 });
    readonly bellLoading = signal(false);
    readonly clearing = signal(false);
    readonly bellOpen = signal(false);

    toggleBell(event: Event): void {
        event.stopPropagation();
        this.bellOpen.update((open) => !open);
        this.clearAsk.set(false);
        if (this.bellOpen()) this.loadBell();
    }

    loadBell(): void {
        // Only a panel with nothing in it shows the skeleton, so a refresh of a list that is
        // already there never blanks it.
        this.bellLoading.set(true);
        this.api.notifications().subscribe({
            next: (res) => { this.bell.set({ items: res.notifications, unread: res.unread }); this.bellLoading.set(false); },
            error: () => this.bellLoading.set(false),
        });
    }

    // Clearing removes the row for good; marking read never does. The confirm step lives in the
    // panel itself rather than a browser dialog, so it looks like the rest of the app.
    readonly clearAsk = signal(false);

    askClearAll(): void {
        this.clearAsk.set(true);
    }

    clearOne(n: AppNotification, event: Event): void {
        event.stopPropagation();
        this.api.clearNotification(n.id).subscribe({
            next: (res) => this.bell.update((b) => ({ items: b.items.filter((x) => x.id !== n.id), unread: res.unread })),
            error: () => this.loadBell(),
        });
    }

    clearAll(): void {
        this.clearing.set(true);
        this.api.clearAllNotifications().subscribe({
            next: (res) => {
                this.bell.set({ items: [], unread: res.unread });
                this.clearAsk.set(false);
                this.clearing.set(false);
            },
            error: () => {
                this.clearAsk.set(false);
                this.clearing.set(false);
                this.loadBell();
            },
        });
    }

    markAllRead(): void {
        this.api.markNotificationsRead().subscribe({
            next: (res) => this.bell.update((b) => ({ items: b.items.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })), unread: res.unread })),
            error: () => undefined,
        });
    }

    openNotification(n: AppNotification): void {
        this.bellOpen.set(false);
        this.api.markNotificationsRead([n.id]).subscribe({
            next: (res) => this.bell.update((b) => ({ items: b.items.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)), unread: res.unread })),
            error: () => undefined,
        });
        if (n.link) void this.router.navigate([n.link]);
    }

    when(iso: string): string {
        const then = new Date(iso).getTime();
        if (!Number.isFinite(then)) return '';
        const mins = Math.round((Date.now() - then) / 60000);
        if (mins < 1) return 'just now';
        if (mins < 60) return `${mins} min ago`;
        const hours = Math.round(mins / 60);
        if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
        const days = Math.round(hours / 24);
        return days === 1 ? 'yesterday' : `${days} days ago`;
    }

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
        // A session opened with a temporary password cannot wander into the app.
        if (this.auth.user()?.mustSetPassword) { this.router.navigateByUrl('/set-password'); }
        this.loadStages();
        this.loadBell();
        // The first paint has no NavigationEnd after data arrives, so run once more.
        setTimeout(() => runEntryMotion(document.querySelector('main') || document), 700);
        this.router.events.subscribe((event) => {
            if (event instanceof NavigationEnd) {
                window.scrollTo(0, 0);
                this.loadStages();
                this.loadBell();
                this.bellOpen.set(false);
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
    /** First four destinations of the role's nav, shown as the phone tab bar. */
    /** The phone header row carries the pages the tab bar has no room for. */
    readonly assistantTint = QUICK_FALLBACK_TINT;
    readonly mobileShortcuts = computed(() =>
        (this.nav()[0]?.items ?? []).slice(4, 8).map((item) => {
            const action = QUICK_ACTIONS[item.path];
            return {
                path: item.path,
                icon: action ? action.icon : item.icon,
                tint: action ? action.tint : QUICK_FALLBACK_TINT,
                short: item.label.split(' ')[0],
            };
        }),
    );
    readonly mobileTabs = computed(() =>
        (this.nav()[0]?.items ?? []).slice(0, 4).map((item) => ({
            path: item.path,
            icon: item.icon,
            short: item.label.split(' ')[0],
        })),
    );
    /** The name beside the theme button opens this role's profile page. */
    readonly profilePath = computed(() => {
        const role = this.auth.role();
        return role ? PROFILE_PATH[role] : homeFor(role);
    });
    readonly firstName = computed(() => (this.auth.user()?.name || '').trim().split(/\s+/)[0] || 'there');
    readonly greeting = computed(() => {
        const hour = new Date().getHours();
        if (hour < 12) return 'Good morning';
        if (hour < 17) return 'Good afternoon';
        return 'Good evening';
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
