import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../core/theme.service';
import { inject } from '@angular/core';

/** The public roles page: its own route so nothing here needs a scroll to reach it. */
@Component({
    selector: 'app-landing-roles',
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

    <section id="roles" class="land-section land-section--alt">
        <div class="land-section-head" data-reveal>
            <p class="land-eyebrow">Five roles</p>
            <h2>Everyone sees their own work, nobody sees the rest</h2>
        </div>
        <div class="land-roles">
            <div class="land-role" data-reveal>
                <span class="land-role-mark">SA</span>
                <div><strong>Platform admin</strong><p>Onboards colleges and sets each plan.</p></div>
            </div>
            <div class="land-role" data-reveal>
                <span class="land-role-mark">TPO</span>
                <div><strong>Placement officer</strong><p>Verifies students and runs the drives.</p></div>
            </div>
            <div class="land-role" data-reveal>
                <span class="land-role-mark">ST</span>
                <div><strong>Student</strong><p>Tests, applications, every stage tracked.</p></div>
            </div>
            <div class="land-role" data-reveal>
                <span class="land-role-mark">HR</span>
                <div><strong>Recruiter</strong><p>Posts drives, works pipeline and offers.</p></div>
            </div>
            <div class="land-role" data-reveal>
                <span class="land-role-mark">ME</span>
                <div><strong>Mentor</strong><p>Takes the sessions students book.</p></div>
            </div>
        </div>
    </section>

    


    
    `,
})
export class LandingRolesComponent {
    readonly theme = inject(ThemeService);
}
