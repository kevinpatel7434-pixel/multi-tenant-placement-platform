import { Component, inject } from '@angular/core';
import { AssetCacheService } from './core/asset-cache.service';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterLink, RouterOutlet } from '@angular/router';
import { BrandLoaderComponent } from './core/brand-loader.component';
import { LoadingService } from './core/loading.service';

@Component({
    selector: 'app-root',
    imports: [RouterLink, RouterOutlet, BrandLoaderComponent],
    template: `
        <div class="site-frame">
            @if (loading.visible()) { <app-brand-loader [overlay]="true" /> }
            <router-outlet />
            <footer class="site-footer">
                <div class="site-footer-main">
                    <div class="site-footer-about">
                        <a class="site-footer-brand" routerLink="/">
                            <span class="brand-mark">CPP</span>
                            <span><strong>Campus Placement</strong><small>Skill tests, drives and offers</small></span>
                        </a>
                        <p>One place for students, placement teams, recruiters and mentors to manage campus hiring.</p>
                    </div>
                    <div class="site-footer-column">
                        <strong>Explore</strong>
                        <nav class="site-footer-links" aria-label="Explore">
                            <a routerLink="/platform">Platform</a>
                            <a routerLink="/roles">Roles</a>
                            <a routerLink="/pipeline">Pipeline</a>
                            <a routerLink="/plans">Plans</a>
                            <a routerLink="/how">How it works</a>
                            <a routerLink="/faq">FAQ</a>
                        </nav>
                    </div>
                    <div class="site-footer-column">
                        <strong>Get started</strong>
                        <nav class="site-footer-links" aria-label="Get started">
                            <a routerLink="/access">Access</a>
                            <a routerLink="/mentors">Mentors</a>
                            <a routerLink="/login">Sign in</a>
                            <a routerLink="/register">Create account</a>
                        </nav>
                    </div>
                </div>
                <div class="site-footer-bottom">
                    <span>© {{ currentYear }} Campus Placement Platform</span>
                    <span>Payments in this build are simulated; no money moves.</span>
                </div>
            </footer>
        </div>
    `,
})
export class AppComponent {
    readonly currentYear = new Date().getFullYear();
    private readonly router = inject(Router);
    private readonly cache = inject(AssetCacheService);
    readonly loading = inject(LoadingService);

    constructor() {
        // Opening the app is the moment the 24-hour rule is measured from: anything
        // cached before that window is gone, so a device that has been away for a day
        // fetches fresh copies instead of showing what it had.
        void this.cache.sweep();
        // Which way the page should move: forward for a link, back for the browser's
        // back button. The CSS reads this off the document element.
        this.router.events.subscribe((event) => {
            if (event instanceof NavigationStart) {
                // The next page's code has to arrive before anything can be drawn, so the
                // wait starts here and ends when the route is in.
                this.loading.start();
                if (typeof document !== 'undefined') {
                    document.documentElement.dataset['nav'] = event.navigationTrigger === 'popstate' ? 'back' : 'forward';
                }
            } else if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) {
                this.loading.stop();
            }
        });
        if (typeof document === 'undefined') return;
        // A table wider than its card gets fixed columns instead of a clipped last
        // column. Marked once per card; the CSS in styles.css takes it from there.
        const fitTables = () => {
            document.querySelectorAll('.table-wrap').forEach((wrap) => {
                const el = wrap as HTMLElement;
                if (el.hasAttribute('data-tight')) return;
                // The students table keeps its own column widths; squashing it clips labels.
                if (el.querySelector('.table--students, .table--activity, .table--attention, .table--colleges')) return;
                if (el.scrollWidth - el.clientWidth > 1) el.setAttribute('data-tight', '1');
            });
        };
        let queued = false;
        const label = () => {
            queued = false;
            document.querySelectorAll('table.table').forEach((table) => {
                const heads = Array.from(table.querySelectorAll('thead th')).map((th) => (th.textContent || '').trim());
                table.querySelectorAll('tbody tr').forEach((tr) => {
                    Array.from(tr.children).forEach((cell, index) => {
                        if (!cell.hasAttribute('data-label')) cell.setAttribute('data-label', heads[index] || '');
                    });
                });
            });
        };

        // One action row per page carries the search for that page's list; each
        // list card carries its own ten-row pager so long tables remain manageable.
        const PAGE = 10;
        const state = new WeakMap<HTMLTableElement, { page: number; query: string; size: number }>();
        let primary: HTMLTableElement | null = null;

        const pageHasOwnSearch = () =>
            !!document.querySelector('main .toolbar input[type="search"], main .toolbar input[placeholder*="Search" i], main .page-head input[type="search"]');

        const ensureTools = (): HTMLElement | null => {
            const main = document.querySelector('main');
            if (!main) return null;
            if (pageHasOwnSearch()) {
                const stale = document.querySelector('.page-tools');
                if (stale) stale.remove();
                return null;
            }
            let bar = document.querySelector('.page-tools') as HTMLElement | null;
            if (!bar) {
                bar = document.createElement('div');
                bar.className = 'page-tools';
                bar.innerHTML = '<input class="input page-search" type="search" placeholder="Search this list" aria-label="Search this list">'
                    + '<span class="page-count" aria-live="polite"></span>';
                // The page lives inside <router-outlet>, so place the row after the
                // page title and before the first card, never above the title.
                const outlet = main.querySelector(':scope > router-outlet');
                const root = (outlet && outlet.nextElementSibling) || main.firstElementChild;
                let heading: Element | null = root ? root.querySelector('.page-head, .dept-band') : null;
                if (root && !heading) {
                    const h1 = root.querySelector('h1');
                    if (h1) {
                        let node: Element | null = h1;
                        while (node && node.parentElement !== root) node = node.parentElement;
                        heading = node;
                    }
                }
                if (root) {
                    const target = heading ? heading.nextElementSibling : root.firstElementChild;
                    if (target && target.parentElement === root) root.insertBefore(bar, target);
                    else root.appendChild(bar);
                } else {
                    main.appendChild(bar);
                }
            }
            return bar;
        };

        const visibleRows = (table: HTMLTableElement) =>
            Array.from(table.tBodies[0]?.rows || []).filter((r) => !r.classList.contains('list-nomatch'));

        const render = (table: HTMLTableElement, allowShrink = true) => {
            const tbody = table.tBodies[0];
            if (!tbody) return;
            const st = state.get(table) || { page: 0, query: '', size: PAGE };
            const rows = visibleRows(table);
            const q = st.query.trim().toLowerCase();
            const matched = rows.filter((r) => !q || (r.textContent || '').toLowerCase().includes(q));
            const size = Math.max(5, Math.min(PAGE, st.size));
            const pages = Math.max(1, Math.ceil(matched.length / size));
            if (st.page > pages - 1) st.page = pages - 1;
            // Write only where the state differs. This render runs from a mutation
            // observer, so an unconditional write is itself a mutation: it loops at
            // frame rate and resets the search box on every pass.
            rows.forEach((r) => { if (!r.hidden) r.hidden = true; });
            matched.slice(st.page * size, st.page * size + size).forEach((r) => { if (r.hidden) r.hidden = false; });
            let empty = tbody.querySelector('.list-nomatch') as HTMLTableRowElement | null;
            if (!matched.length) {
                if (!empty) {
                    empty = document.createElement('tr');
                    empty.className = 'list-nomatch';
                    empty.innerHTML = '<td colspan="12"><span class="tiny muted">No matches. Clear the search to see the full list.</span></td>';
                    tbody.appendChild(empty);
                }
                empty.hidden = false;
            } else if (empty) { empty.hidden = true; }
            const bar = document.querySelector('.page-tools');
            const count = bar?.querySelector('.page-count') as HTMLElement | null;
            if (count && table === primary) {
                const label = matched.length
                    ? `${st.page * size + 1}-${Math.min(matched.length, st.page * size + size)} of ${matched.length}`
                    : '0 of 0';
                if (count.textContent !== label) count.textContent = label;
            }
            state.set(table, st);
            // If a page-specific height constraint still makes the content column
            // overflow, reduce the visible rows; the normal shell scrolls to its footer.
            const mainEl = document.querySelector('main');
            // Keep at least a small set visible if the main content is constrained.
            const floor = window.innerWidth <= 760 ? 2 : 5;
            const canShrink = window.innerWidth <= 760 ? size > floor : size > floor && matched.length > size;
            if (allowShrink && mainEl && table === primary && canShrink && mainEl.scrollHeight > mainEl.clientHeight + 2) {
                st.size = size - 1;
                state.set(table, st);
                render(table, false);
            }
        };

        const pagerFor = (table: HTMLTableElement) => {
            const tbody = table.tBodies[0];
            const wrap = table.closest('.table-wrap');
            if (!tbody || !wrap || !wrap.parentElement) return;
            let pager = wrap.parentElement.querySelector(':scope > .list-pager') as HTMLElement | null;
            if (!pager) {
                pager = document.createElement('div');
                pager.className = 'list-pager';
                pager.innerHTML = '<button type="button" class="btn ghost sm" data-step="-1">Prev</button>'
                    + '<button type="button" class="btn ghost sm" data-step="1">Next</button>';
                wrap.parentElement.insertBefore(pager, wrap.nextSibling);
                pager.querySelectorAll('button[data-step]').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const st = state.get(table) || { page: 0, query: '', size: PAGE };
                        const q = st.query.trim().toLowerCase();
                        const n = visibleRows(table).filter((r) => !q || (r.textContent || '').toLowerCase().includes(q)).length;
                        st.page = Math.min(Math.max(0, st.page + Number((btn as HTMLElement).dataset['step'])), Math.max(0, Math.ceil(n / PAGE) - 1));
                        state.set(table, st);
                        render(table);
                    });
                });
            }
        };

        const bindSearch = () => {
            const bar = ensureTools();
            const input = bar?.querySelector('.page-search') as HTMLInputElement | null;
            if (!input || input.dataset['bound']) return;
            input.dataset['bound'] = '1';
            let timer: number | undefined;
            input.addEventListener('input', () => {
                window.clearTimeout(timer);
                timer = window.setTimeout(() => {
                    if (!primary) return;
                    const st = state.get(primary) || { page: 0, query: '', size: PAGE };
                    st.query = input.value;
                    st.page = 0;
                    state.set(primary, st);
                    render(primary);
                }, 120);
            });
        };

        const enhanceAll = () => {
            const tables = Array.from(document.querySelectorAll('table.table')) as HTMLTableElement[];
            const shown = tables.filter((t) => t.offsetParent !== null);
            const next = shown.find((t) => (t.tBodies[0]?.rows.length ?? 0) >= 8) || null;
            primary = next;
            const bar = document.querySelector('.page-tools') as HTMLElement | null;
            // A page with no long list gets no search row. The bar lives in main and
            // survives route changes, so hide it before anything else can throw.
            if (bar && bar.hidden !== !primary) bar.hidden = !primary;
            if (!primary) {
                tables.forEach((t) => { try { render(t); } catch { /* list without a body */ } });
                return;
            }
            try {
                tables.forEach((t) => { pagerFor(t); render(t); });
                bindSearch();
                // Restore the box from state only when it is not the field being typed
                // in: overwriting a focused input drops what was typed since the last
                // committed query.
                const input = bar?.querySelector('.page-search') as HTMLInputElement | null;
                const st = state.get(primary);
                if (input && st && document.activeElement !== input && input.value !== st.query) input.value = st.query;
            } catch {
                if (bar) bar.hidden = true;
            }
        };

        const schedule = () => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { label(); fitTables(); enhanceAll(); });
        };
        schedule();
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
        window.addEventListener('resize', () => requestAnimationFrame(fitTables));
    }
}
