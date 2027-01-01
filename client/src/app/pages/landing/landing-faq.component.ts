import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme.service';

/** The public faq page: its own route, no scroll to reach it. */
@Component({
    selector: 'app-landing-faq',
    imports: [RouterLink],
    template: `
    <header class="land-top">
        <a class="land-brand" routerLink="/">
            <span class="brand-mark">CPP</span>
            <span class="land-brand-text">Campus Placement<span class="brand-sub">Skill tests, drives and offers</span></span>
        </a>
        <nav class="land-nav" aria-label="Sections">
            <a routerLink="/platform">Platform</a>
            <a routerLink="/roles">Roles</a>
            <a routerLink="/pipeline">Pipeline</a>
            <a routerLink="/plans">Plans</a>
            <a routerLink="/faq">FAQ</a>
        </nav>
        <div class="land-top-right">
            <a class="btn ghost sm" routerLink="/login">Sign in</a>
            <a class="btn sm" routerLink="/register">Create account</a>
        </div>
    </header>

    <section id="faq" class="land-section land-section--alt">
        <div class="land-section-head" data-reveal>
            <p class="land-eyebrow">Questions</p>
            <h2>Four things people ask first</h2>
        </div>
        <div class="land-faq">
            <div class="land-faq-item" data-reveal>
                <h3>How does a college get on the platform?</h3>
                <p>A college registers from the sign-up page and the platform admin activates its plan. The demo colleges are already seeded.</p>
            </div>
            <div class="land-faq-item" data-reveal>
                <h3>Is the aptitude test compulsory?</h3>
                <p>Per drive. A drive can switch it on or off; when it is on, nobody moves past shortlisting until they pass it.</p>
            </div>
            <div class="land-faq-item" data-reveal>
                <h3>Is this demo data, and does it reset?</h3>
                <p>It is seeded demo data. Run the reset script and everything returns to the seed, which is what the demo views sign you into.</p>
            </div>
            <div class="land-faq-item" data-reveal>
                <h3>Are payments real?</h3>
                <p>No. Escrow, mentor fees and plan billing are simulated end to end, and no money moves. A real gateway plugs in at the payments module.</p>
            </div>
        </div>
    </section>

    
    `,
})
export class LandingFaqComponent {
    readonly theme = inject(ThemeService);
}
