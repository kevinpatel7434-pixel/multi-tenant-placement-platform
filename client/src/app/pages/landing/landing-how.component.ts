import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme.service';

/** The public how page: its own route, no scroll to reach it. */
@Component({
    selector: 'app-landing-how',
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

    <section id="how" class="land-section land-section--alt">
        <div class="land-section-head" data-reveal>
            <p class="land-eyebrow">How it works</p>
            <h2>Three steps, and one gate in the middle</h2>
        </div>
        <ol class="land-steps">
            <li class="land-step" data-reveal>
                <span class="land-step-num">1</span>
                <h3>The student proves a skill</h3>
                <p>A profile and resume go in first. Then a timed test per skill, scored on the server. A pass is what earns the badge a recruiter sees later.</p>
            </li>
            <li class="land-step" data-reveal>
                <span class="land-step-num">2</span>
                <h3>The placement cell runs the drive</h3>
                <p>A drive carries its eligibility (CGPA, backlogs, branch), its stages, its dates, and whether it has an aptitude test. Students apply from the job board.</p>
            </li>
            <li class="land-step" data-reveal>
                <span class="land-step-num">3</span>
                <h3>The recruiter works the shortlist</h3>
                <p>Recruiters see only the candidates who cleared the gate, schedule the rounds and record the offer. Every stage move is written to the audit log.</p>
            </li>
        </ol>
        <div class="land-gate" data-reveal>
            <strong>The gate</strong>
            <p>Shortlisted, then aptitude, then technical. A candidate cannot be moved past shortlisting until the aptitude test is passed, and the refusal names the skill and the pass mark. It is enforced on the server, so no button and no API call gets around it.</p>
        </div>
    </section>
    `,
})
export class LandingHowComponent {
    readonly theme = inject(ThemeService);
}
