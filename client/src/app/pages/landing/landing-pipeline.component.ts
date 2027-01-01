import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme.service';
import { inject } from '@angular/core';

/** The public pipeline page: its own route so nothing here needs a scroll to reach it. */
@Component({
    selector: 'app-landing-pipeline',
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

    <section id="pipeline" class="land-section">
        <div class="land-section-head" data-reveal>
            <p class="land-eyebrow">How a drive runs</p>
            <h2>Six stages, one gate in the middle</h2>
        </div>
        <div class="land-flow" data-reveal>
            <span>Applied</span><i></i><span>Shortlisted</span><i></i><span class="is-gate">Aptitude</span><i></i><span>Technical</span><i></i><span>HR</span><i></i><span>Offer</span>
        </div>
        <div class="land-split">
            <div class="land-panel" data-reveal>
                <h3>The pipeline</h3>
                <p>One line per candidate, oldest application first. The stage counts sit in the top bar and double as filters, so a TPO can see how many people are waiting at HR without opening the list.</p>
            </div>
            <div class="land-panel" data-reveal>
                <h3>The aptitude gate</h3>
                <p>A drive can switch the test on or off. When it is on, the server refuses to move a candidate past shortlisting until they pass, and the error says which skill, what the pass mark was, and whether they never attempted it or attempted and fell short.</p>
            </div>
        </div>
    </section>

    



    
    `,
})
export class LandingPipelineComponent {
    readonly theme = inject(ThemeService);
}
