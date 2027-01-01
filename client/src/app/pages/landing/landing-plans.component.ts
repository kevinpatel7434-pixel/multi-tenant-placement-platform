import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme.service';

/** The public plans page: its own route, no scroll to reach it. */
@Component({
    selector: 'app-landing-plans',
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

    <section id="plans" class="land-section land-section--alt">
        <div class="land-section-head" data-reveal>
            <p class="land-eyebrow">Plans</p>
            <h2>Four roles, and what each one gets</h2>
            <p class="land-lede" style="margin-left: 0; max-width: 62ch">What each side of the platform can do, before any price comes into it. Students use the platform free. Colleges, recruiters and mentors see their own pricing inside their account.</p>
        </div>
        <div class="land-pricing">
            <article class="land-price" data-reveal>
                <p class="land-price-who">College</p>
                <p class="land-price-note">For a placement cell running its own drives.</p>
                <ul>
                    <li>Every student, drive and application for your college in one place</li>
                    <li>Verified skill badges before a recruiter sees a shortlist</li>
                    <li>The aptitude gate, enforced on the server</li>
                    <li>Plan and billing on the college plan tab</li>
                </ul>
            </article>
            <article class="land-price" data-reveal>
                <p class="land-price-who">Recruiter</p>
                <p class="land-price-note">For a hiring team working the colleges that approved it.</p>
                <ul>
                    <li>Post drives only to the colleges that approved you</li>
                    <li>Shortlists unlocked per drive</li>
                    <li>Offers recorded with the acceptance</li>
                    <li>Balance and top-ups on the Drive credits screen</li>
                </ul>
            </article>
            <article class="land-price" data-reveal>
                <p class="land-price-who">Student</p>
                <p class="land-price-note">Free, for as long as you are on the platform.</p>
                <ul>
                    <li>Free for students, always: no plan, no per-application fee</li>
                    <li>Timed skill tests that earn a verified badge</li>
                    <li>Applications with the aptitude gate and the full stage history</li>
                    <li>Mentor sessions, booked and settled in simulated escrow</li>
                </ul>
            </article>
            <article class="land-price" data-reveal>
                <p class="land-price-who">Mentor</p>
                <p class="land-price-note">For people who want to take sessions with students.</p>
                <ul>
                    <li>List your sessions at your own advertised rate</li>
                    <li>Students book your open slots</li>
                    <li>Session money held in simulated escrow until both sides join</li>
                    <li>New mentors are approved by the platform admin</li>
                </ul>
            </article>
        </div>
        <p class="land-tiny" data-reveal style="margin-top: 16px">Pricing is shown once you sign in: the college plan tab, the recruiter Drive credits screen, and each mentor's own session fee.</p>
        <div class="land-cta" data-reveal style="justify-content: flex-start; margin-top: 14px">
            <a class="btn" routerLink="/register">Create an account</a>
            <a class="btn ghost" routerLink="/login">Sign in</a>
        </div>
    </section>

    
    `,
})
export class LandingPlansComponent {
    readonly theme = inject(ThemeService);
}
