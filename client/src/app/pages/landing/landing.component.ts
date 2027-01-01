import {
    AfterViewInit,
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    computed,
    OnDestroy,
    effect,
    inject,
    signal,
    viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../../core/icon.component';
import { ApiService, CollegeOption } from '../../core/api.service';
import { ThemeService } from '../../core/theme.service';
import { prefersReducedMotion, weakDevice, webglAvailable } from '../../core/hero-support';
import type { HeroHandle } from '../../core/hero3d';

/**
 * Public landing page at the site root. The hero scene is mounted from a
 * dynamic import so the headline, sections and buttons paint first, and it is
 * skipped entirely on a reduced-motion setting, a weak device or no WebGL,
 * where a static composition takes its place.
 */
@Component({
    selector: 'app-landing',
    imports: [RouterLink, FormsModule, IconComponent],
    templateUrl: './landing.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingComponent implements AfterViewInit, OnDestroy {
    readonly theme = inject(ThemeService);
    private readonly router = inject(Router);

    // Home-page job search: two boxes and a button, straight into the public list.
    jobQuery = '';
    jobWhere = '';

    findJobs(): void {
        void this.router.navigate(['/jobs'], {
            queryParams: { q: this.jobQuery.trim() || null, where: this.jobWhere.trim() || null },
        });
    }
    private readonly api = inject(ApiService);
    /** Live colleges for the "already on the platform" strip: a logo when one is uploaded, else the code. */
    readonly stripColleges = signal<CollegeOption[]>([]);
    readonly stripQuery = signal('');
    private stripTimer: ReturnType<typeof setTimeout> | null = null;

    /** Name, short code and city, case-insensitive, debounced. */
    readonly stripMatches = computed(() => {
        const q = this.stripQuery().trim().toLowerCase();
        const all = this.stripColleges();
        if (!q) return all;
        return all.filter((c) =>
            c.name.toLowerCase().includes(q)
            || String(c.logoText || '').toLowerCase().includes(q)
            || String((c as any).city || '').toLowerCase().includes(q));
    });

    onStripSearch(event: Event): void {
        const value = (event.target as HTMLInputElement).value;
        if (this.stripTimer) clearTimeout(this.stripTimer);
        this.stripTimer = setTimeout(() => this.stripQuery.set(value), 200);
    }

    clearStripSearch(): void {
        if (this.stripTimer) clearTimeout(this.stripTimer);
        this.stripQuery.set('');
    }
    /** The landing page is split into routes so no public page needs a scroll. */
    readonly section = () => {
        const url = this.router.url.split('?')[0];
        if (url.startsWith('/platform')) return 'platform';
        if (url.startsWith('/roles')) return 'roles';
        if (url.startsWith('/pipeline')) return 'pipeline';
        if (url.startsWith('/plans')) return 'plans';
        if (url.startsWith('/faq')) return 'faq';
        return 'home';
    };
    readonly staticHero = signal(false);

    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly heroSection = viewChild<ElementRef<HTMLElement>>('heroSection');
    private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('heroCanvas');

    private hero: HeroHandle | null = null;
    private destroyed = false;
    private frame = 0;
    private revealObserver?: IntersectionObserver;
    private sceneObserver?: IntersectionObserver;
    private readonly onScroll = () => {
        if (this.frame) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            this.updateProgress();
        });
    };
    private readonly onResize = () => this.hero?.resize();
    private readonly onVisibility = () => {
        if (!this.hero) return;
        if (document.hidden) this.hero.pause();
        else this.hero.resume();
    };

    constructor() {
        effect(() => {
            const dark = this.theme.theme() === 'dark';
            this.hero?.setTheme(dark);
        });
    }

    /** The strip keeps its static codes when the API is unreachable: it is a marketing page. */
    private loadColleges(): void {
        this.api.publicColleges().subscribe({
            next: (res) => this.stripColleges.set((res.colleges || []).slice(0, 5)),
            error: () => this.stripColleges.set([]),
        });
    }

    ngAfterViewInit(): void {
        this.loadColleges();
        this.setupReveals();

        if (prefersReducedMotion() || weakDevice() || !webglAvailable()) {
            this.staticHero.set(true);
            return;
        }

        void import('../../core/hero3d')
            .then((mod) => {
                const canvas = this.canvasRef()?.nativeElement;
                if (this.destroyed || !canvas) return;
                try {
                    this.hero = mod.mountHero(canvas, this.theme.theme() === 'dark');
                } catch {
                    this.staticHero.set(true);
                    return;
                }
                this.hero.resize();
                this.watchScene(canvas);
                window.addEventListener('scroll', this.onScroll, { passive: true });
                window.addEventListener('resize', this.onResize);
                document.addEventListener('visibilitychange', this.onVisibility);
                this.updateProgress();
            })
            .catch(() => {
                if (!this.destroyed) this.staticHero.set(true);
            });
    }

    ngOnDestroy(): void {
        this.destroyed = true;
        window.removeEventListener('scroll', this.onScroll);
        window.removeEventListener('resize', this.onResize);
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.frame) cancelAnimationFrame(this.frame);
        this.revealObserver?.disconnect();
        this.sceneObserver?.disconnect();
        this.hero?.dispose();
        this.hero = null;
    }

    /** Sections fade up once, the first time they come into view. */
    private setupReveals(): void {
        const nodes = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-reveal]'));
        if (!nodes.length) return;
        if (typeof IntersectionObserver === 'undefined') {
            nodes.forEach((node) => node.classList.add('is-in'));
            return;
        }
        this.revealObserver = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    entry.target.classList.add('is-in');
                    this.revealObserver?.unobserve(entry.target);
                }
            },
            { rootMargin: '0px 0px -6% 0px', threshold: 0.1 },
        );
        nodes.forEach((node) => this.revealObserver?.observe(node));
    }

    /** The render loop only runs while the hero is on screen. */
    private watchScene(canvas: HTMLCanvasElement): void {
        if (typeof IntersectionObserver === 'undefined') return;
        this.sceneObserver = new IntersectionObserver(
            (entries) => {
                if (!this.hero) return;
                const visible = entries.some((entry) => entry.isIntersecting);
                if (visible && !document.hidden) this.hero.resume();
                else this.hero.pause();
            },
            { threshold: 0.02 },
        );
        this.sceneObserver.observe(canvas);
    }

    private updateProgress(): void {
        const hero = this.hero;
        const section = this.heroSection()?.nativeElement;
        if (!hero || !section) return;
        const rect = section.getBoundingClientRect();
        const height = rect.height || 1;
        hero.setProgress(Math.min(1, Math.max(0, -rect.top / height)));
    }
}
