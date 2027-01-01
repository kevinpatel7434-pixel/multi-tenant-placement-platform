import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme.service';

/** The public access page: its own route, no scroll to reach it. */
@Component({
    selector: 'app-landing-access',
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

    <section id="what-roles" class="land-section">
        <div class="land-section-head" data-reveal>
            <p class="land-eyebrow">Roles</p>
            <h2>What each role can do today</h2>
        </div>
        <div class="land-grid land-grid--roles">
            <article class="land-card land-rolecard" data-reveal>
                <span class="land-card-tag">Student</span>
                <ul class="land-list">
                    <li>Profile and resume, with a completeness score</li>
                    <li>Timed skill tests; a pass earns a verified badge</li>
                    <li>Job board of drives open to their college</li>
                    <li>Applications, with the aptitude gate and full stage history</li>
                    <li>Mentor sessions, booked and settled in simulated escrow</li>
                </ul>
            </article>
            <article class="land-card land-rolecard" data-reveal>
                <span class="land-card-tag">Placement cell</span>
                <ul class="land-list">
                    <li>Verifies students and their skills</li>
                    <li>Creates drives with eligibility, stages, dates and the aptitude flag</li>
                    <li>Works the pipeline list per drive; every move is audited</li>
                    <li>Approves recruiters who ask to hire here, with a reason on rejection</li>
                    <li>Owns the question bank per skill, and the plan and billing view</li>
                </ul>
            </article>
            <article class="land-card land-rolecard" data-reveal>
                <span class="land-card-tag">Recruiter</span>
                <ul class="land-list">
                    <li>Signs up, picks colleges by name or city, and waits for approval</li>
                    <li>Posts drives for the colleges that approved them, and only those</li>
                    <li>Sees applicants and the pipeline, and schedules the rounds</li>
                    <li>Extends offers and records the acceptance</li>
                </ul>
            </article>
        </div>
        <p class="land-tiny" data-reveal>Students pay nothing to use the platform: no plan, no per-application fee, and the only paid thing a student can choose is a mentor session at the mentor's own fee.</p>
        <p class="land-tiny" data-reveal>Two more roles sit behind these: a mentor takes the sessions students book, and a platform admin onboards colleges and sets their plans. <a routerLink="/mentors">Browse mentors</a>, or <a routerLink="/register" [queryParams]="{ as: 'mentor' }">teach on the platform</a>.</p>
    </section>
    `,
})
export class LandingAccessComponent {
    readonly theme = inject(ThemeService);
}
