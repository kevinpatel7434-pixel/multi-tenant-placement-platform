import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme.service';
import { inject } from '@angular/core';

/** The public platform page: its own route so nothing here needs a scroll to reach it. */
@Component({
    selector: 'app-landing-platform',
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

    <section id="platform" class="land-section">
        <div class="land-section-head" data-reveal>
            <p class="land-eyebrow">What it does</p>
            <h2>Three things a placement cell actually needs</h2>
        </div>
        <div class="land-grid land-grid--shots">
            <article class="land-card" data-reveal>
                <span class="land-card-tag">01</span>
                <figure class="land-mock">
                    <div class="land-mock-bar" aria-hidden="true"><span></span><span></span><span></span><em>app</em></div>
                    <img src="shots/shot-pipeline.jpg" alt="Pipeline list: every candidate for a drive in one line, with stage chips and the counts in the top bar." loading="lazy" decoding="async" width="1100" height="760">
                </figure>
                <div class="land-card-body">
                    <h3>Skills that are checked, not claimed</h3>
                <p>Each student sits a timed test per skill. A pass is scored on the server, and the badge it earns is what a recruiter sees on the application.</p>
                </div>
            </article>
            <article class="land-card" data-reveal>
                <span class="land-card-tag">02</span>
                <figure class="land-mock">
                    <div class="land-mock-bar" aria-hidden="true"><span></span><span></span><span></span><em>app</em></div>
                    <img src="shots/shot-record.jpg" alt="Candidate record: skills, stage history and the aptitude result, opened from the pipeline row." loading="lazy" decoding="async" width="1100" height="760">
                </figure>
                <div class="land-card-body">
                    <h3>Drives with a real gate</h3>
                <p>A drive can require an aptitude test. Until the candidate passes it, the pipeline refuses to move them on, and the refusal names the skill and the pass mark.</p>
                </div>
            </article>
            <article class="land-card" data-reveal>
                <span class="land-card-tag">03</span>
                <figure class="land-mock">
                    <div class="land-mock-bar" aria-hidden="true"><span></span><span></span><span></span><em>app</em></div>
                    <img src="shots/shot-aptitude.jpg" alt="Aptitude result: skill, pass mark, attempts and the date it was passed." loading="lazy" decoding="async" width="1100" height="760">
                </figure>
                <div class="land-card-body">
                    <h3>One list per drive</h3>
                <p>Shortlisted, technical, HR, offer. Every candidate sits in one compact list with their record one click away, and the stage counts stay in the top bar.</p>
                </div>
            </article>
        </div>
    </section>


    
    `,
})
export class LandingPlatformComponent {
    readonly theme = inject(ThemeService);
}
