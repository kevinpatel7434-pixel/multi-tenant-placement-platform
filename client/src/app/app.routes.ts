import { Routes } from '@angular/router';
import { authGuard, guestGuard, homeGuard, landingGuard, roleGuard } from './core/guards';
import { ShellComponent } from './shell.component';

export const routes: Routes = [
    // The public landing page is the first thing at the site root; a signed-in
    // user is sent on to their own home by landingGuard.
    { path: '', pathMatch: 'full', canActivate: [landingGuard], loadComponent: () => import('./pages/landing/landing.component').then((m) => m.LandingComponent) },
    // The landing page's three nav links are their own routes, so no public page
    // needs a scroll to reach them.
    // The landing page's sections are their own routes so no public page scrolls.
    { path: 'platform', loadComponent: () => import('./pages/landing/landing-platform.component').then((m) => m.LandingPlatformComponent) },
    { path: 'roles', loadComponent: () => import('./pages/landing/landing-roles.component').then((m) => m.LandingRolesComponent) },
    { path: 'pipeline', loadComponent: () => import('./pages/landing/landing-pipeline.component').then((m) => m.LandingPipelineComponent) },
    { path: 'plans', loadComponent: () => import('./pages/landing/landing-plans.component').then((m) => m.LandingPlansComponent) },
    { path: 'faq', loadComponent: () => import('./pages/landing/landing-faq.component').then((m) => m.LandingFaqComponent) },
    { path: 'access', loadComponent: () => import('./pages/landing/landing-access.component').then((m) => m.LandingAccessComponent) },
    { path: 'how', loadComponent: () => import('./pages/landing/landing-how.component').then((m) => m.LandingHowComponent) },
    { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent) },
    { path: 'register', canActivate: [guestGuard], loadComponent: () => import('./pages/register/register.component').then((m) => m.RegisterComponent) },
    // Public mentor pages: the list and a single session are readable without an
    // account. Booking inside them needs a signed-in student.
    { path: 'jobs', loadComponent: () => import('./pages/public/jobs.component').then((m) => m.PublicJobsComponent) },
    { path: 'mentors', loadComponent: () => import('./pages/public/mentors.component').then((m) => m.PublicMentorsComponent) },
    { path: 'mentors/:id', loadComponent: () => import('./pages/public/mentor-detail.component').then((m) => m.PublicMentorDetailComponent) },
    { path: 'reset-password', canActivate: [guestGuard], loadComponent: () => import('./pages/reset-password/reset-password.component').then((m) => m.ResetPasswordComponent) },
    // Signed in with a college's temporary password: the only screen that session reaches.
    { path: 'set-password', canActivate: [authGuard], loadComponent: () => import('./pages/set-password/set-password.component').then((m) => m.SetPasswordComponent) },
    {
        path: '',
        component: ShellComponent,
        canActivate: [authGuard],
        children: [
            { path: '', pathMatch: 'full', canActivate: [homeGuard], children: [] },
            // Support is one screen for every role; the server decides what each sees.
            { path: 'support', loadComponent: () => import('./pages/support/support.component').then((m) => m.SupportComponent) },
            {
                path: 'admin',
                canActivate: [roleGuard('super_admin')],
                children: [
                    { path: '', loadComponent: () => import('./pages/admin/dashboard.component').then((m) => m.AdminDashboardComponent) },
                    { path: 'tenants', loadComponent: () => import('./pages/admin/tenants.component').then((m) => m.AdminTenantsComponent) },
                    { path: 'mentors', loadComponent: () => import('./pages/admin/mentors.component').then((m) => m.AdminMentorsComponent) },
                    { path: 'platform', loadComponent: () => import('./pages/admin/dashboard.component').then((m) => m.AdminDashboardComponent) },
                    { path: 'activity', loadComponent: () => import('./pages/admin/activity.component').then((m) => m.AdminActivityComponent) },
                    { path: 'profile', loadComponent: () => import('./pages/admin/profile.component').then((m) => m.AdminProfileComponent) },
                ],
            },
            {
                path: 'tpo',
                canActivate: [roleGuard('tpo')],
                children: [
                    { path: '', loadComponent: () => import('./pages/tpo/dashboard.component').then((m) => m.TpoDashboardComponent) },
                    { path: 'students', loadComponent: () => import('./pages/tpo/students.component').then((m) => m.TpoStudentsComponent) },
                    { path: 'drives', loadComponent: () => import('./pages/tpo/drives.component').then((m) => m.TpoDrivesComponent) },
                    { path: 'verification', loadComponent: () => import('./pages/tpo/verification.component').then((m) => m.TpoVerificationComponent) },
                    { path: 'recruiters', loadComponent: () => import('./pages/tpo/recruiters.component').then((m) => m.TpoRecruitersComponent) },
                    { path: 'pipeline', loadComponent: () => import('./pages/tpo/pipeline.component').then((m) => m.TpoPipelineComponent) },
                    { path: 'profile', loadComponent: () => import('./pages/tpo/profile.component').then((m) => m.TpoProfileComponent) },
                    { path: 'plan', loadComponent: () => import('./pages/tpo/plan.component').then((m) => m.TpoPlanComponent) },
                    { path: 'insights', loadComponent: () => import('./pages/tpo/dashboard.component').then((m) => m.TpoDashboardComponent) },
                ],
            },
            {
                path: 'student',
                canActivate: [roleGuard('student')],
                children: [
                    { path: '', loadComponent: () => import('./pages/student/dashboard.component').then((m) => m.StudentDashboardComponent) },
                    { path: 'profile', loadComponent: () => import('./pages/student/profile.component').then((m) => m.StudentProfileComponent) },
                    { path: 'resume-builder', loadComponent: () => import('./pages/student/resume-builder.component').then((m) => m.StudentResumeBuilderComponent) },
                    { path: 'skills', loadComponent: () => import('./pages/student/skills.component').then((m) => m.StudentSkillsComponent) },
                    { path: 'drives', loadComponent: () => import('./pages/student/drives.component').then((m) => m.StudentDrivesComponent) },
                    { path: 'applications', loadComponent: () => import('./pages/student/applications.component').then((m) => m.StudentApplicationsComponent) },
                    { path: 'mentors', loadComponent: () => import('./pages/student/mentors.component').then((m) => m.StudentMentorsComponent) },
                    { path: 'aptitude', loadComponent: () => import('./pages/student/aptitude.component').then((m) => m.StudentAptitudeComponent) },
                    { path: 'coding', loadComponent: () => import('./pages/student/coding.component').then((m) => m.StudentCodingComponent) },
                ],
            },
            {
                path: 'mentor',
                canActivate: [roleGuard('mentor')],
                children: [
                    { path: '', loadComponent: () => import('./pages/mentor/dashboard.component').then((m) => m.MentorDashboardComponent) },
                    { path: 'profile', loadComponent: () => import('./pages/mentor/profile.component').then((m) => m.MentorProfileComponent) },
                ],
            },
            {
                path: 'recruiter',
                canActivate: [roleGuard('recruiter')],
                children: [
                    { path: '', loadComponent: () => import('./pages/recruiter/dashboard.component').then((m) => m.RecruiterDashboardComponent) },
                    { path: 'drives', loadComponent: () => import('./pages/recruiter/drives.component').then((m) => m.RecruiterDrivesComponent) },
                    { path: 'applicants', loadComponent: () => import('./pages/recruiter/applicants.component').then((m) => m.RecruiterApplicantsComponent) },
                    { path: 'pipeline', loadComponent: () => import('./pages/recruiter/pipeline.component').then((m) => m.RecruiterPipelineComponent) },
                    { path: 'credits', loadComponent: () => import('./pages/recruiter/credits.component').then((m) => m.RecruiterCreditsComponent) },
                    { path: 'profile', loadComponent: () => import('./pages/recruiter/profile.component').then((m) => m.RecruiterProfileComponent) },
                ],
            },
        ],
    },
    { path: '**', redirectTo: '' },
];
