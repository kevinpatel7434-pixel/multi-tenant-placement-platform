import { Role } from './models';
import type { IconName } from './icon.component';

export interface NavItem { label: string; path: string; icon: IconName; }
export interface NavGroup { title: string; items: NavItem[]; }

/** The profile page is reached from the name beside the theme button, not the side nav. */
export const PROFILE_PATH: Record<Role, string> = {
    super_admin: '/admin/profile',
    tpo: '/tpo/profile',
    student: '/student/profile',
    recruiter: '/recruiter/profile',
    mentor: '/mentor/profile',
};

export const NAV: Record<Role, NavGroup[]> = {
    super_admin: [
        { title: 'Platform', items: [
            { label: 'Dashboard', path: '/admin', icon: 'dashboard' },
            { label: 'Colleges & plans', path: '/admin/tenants', icon: 'colleges' },
            { label: 'Mentors', path: '/admin/mentors', icon: 'star' },
            { label: 'Platform', path: '/admin/platform', icon: 'plans' },
            { label: 'Activity', path: '/admin/activity', icon: 'verification' },
            { label: 'Support', path: '/support', icon: 'help' },
        ] },
    ],
    tpo: [
        { title: 'Placement cell', items: [
            { label: 'Dashboard', path: '/tpo', icon: 'dashboard' },
            { label: 'Students', path: '/tpo/students', icon: 'students' },
            { label: 'Drives & companies', path: '/tpo/drives', icon: 'drives' },
            { label: 'Verification queue', path: '/tpo/verification', icon: 'verification' },
            { label: 'Recruiters', path: '/tpo/recruiters', icon: 'applicants' },
            { label: 'Pipeline board', path: '/tpo/pipeline', icon: 'pipeline' },
            { label: 'Insights', path: '/tpo/insights', icon: 'star' },
            { label: 'Plans & billing', path: '/tpo/plan', icon: 'plans' },
            { label: 'Support', path: '/support', icon: 'help' },
        ] },
    ],
    student: [
        { title: 'My placement', items: [
            { label: 'Dashboard', path: '/student', icon: 'dashboard' },
            { label: 'Resume builder', path: '/student/resume-builder', icon: 'edit' },
            { label: 'Skills & assessments', path: '/student/skills', icon: 'skills' },
            { label: 'Aptitude test', path: '/student/aptitude', icon: 'clock' },
            { label: 'Coding practice', path: '/student/coding', icon: 'play' },
            { label: 'Job board', path: '/student/drives', icon: 'jobboard' },
            { label: 'Applications', path: '/student/applications', icon: 'applications' },
            { label: 'Mentors', path: '/student/mentors', icon: 'star' },
            { label: 'Support', path: '/support', icon: 'help' },
        ] },
    ],
    recruiter: [
        { title: 'Hiring', items: [
            { label: 'Dashboard', path: '/recruiter', icon: 'dashboard' },
            { label: 'Drives', path: '/recruiter/drives', icon: 'drives' },
            { label: 'Applicants', path: '/recruiter/applicants', icon: 'applicants' },
            { label: 'Pipeline & offers', path: '/recruiter/pipeline', icon: 'pipeline' },
            { label: 'Drive credits', path: '/recruiter/credits', icon: 'plans' },
            { label: 'Support', path: '/support', icon: 'help' },
        ] },
    ],
    mentor: [
        { title: 'Mentoring', items: [
            { label: 'Sessions', path: '/mentor', icon: 'dashboard' },
            { label: 'Support', path: '/support', icon: 'help' },
        ] },
    ],
};
