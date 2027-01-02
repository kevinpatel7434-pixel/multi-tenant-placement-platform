export type Role = 'super_admin' | 'tpo' | 'student' | 'recruiter' | 'mentor';

export const ROLE_LABELS: Record<Role, string> = {
    super_admin: 'Super Admin',
    tpo: 'TPO / College Admin',
    student: 'Student',
    recruiter: 'Recruiter',
    mentor: 'Mentor',
};

export const ROLE_HOME: Record<Role, string> = {
    super_admin: '/admin',
    tpo: '/tpo',
    student: '/student',
    recruiter: '/recruiter',
    mentor: '/mentor',
};

export const homeFor = (role: Role | null | undefined): string => (role ? ROLE_HOME[role] : '/login');

export interface Branding {
    logoText: string;
    accent: string;
    tagline: string;
    /** Present only when the college uploaded a logo; otherwise the short code is the mark. */
    logoUrl?: string | null;
    logo?: { filename: string; bytes: number; mime: string; provider: string; uploadedAt: string } | null;
}

export interface TenantSettings {
    maxOffersPerStudent: number;
    allowDreamOfferUpgrade: boolean;
    defaultMinCgpa: number;
    maxActiveBacklogs: number;
    /** A student who has accepted an offer cannot apply below this CTC, in LPA. */
    offerCtcFloor?: number;
    branding: Branding;
}

export interface Tenant {
    id: string;
    name: string;
    city?: string;
    domain: string;
    status: 'active' | 'suspended';
    settings?: TenantSettings;
    branding?: Branding;
    createdAt?: string;
    counts?: { students: number; drives: number; users: number };
    subscription?: Subscription | null;
}

export interface Plan {
    id: string;
    name: string;
    priceYearly: number;
    maxStudents: number;
    maxDrives: number;
    maxAdminUsers: number;
    targetAudience: string;
    skillVerification: string;
    branding: string;
    reports: string;
    billingCycle: string;
    features: string[];
    status: string;
}

export interface TenantUsage {
    students: number;
    drives: number;
    tpoUsers: number;
}

export interface Subscription {
    id: string;
    tenantId: string;
    planId: string;
    startDate: string;
    endDate: string;
    status: 'active' | 'trial' | 'expired';
    requestedPlanId?: string;
    plan?: Plan;
}

export interface User {
    id: string;
    role: Role;
    email: string;
    name: string;
    tenantId: string | null;
    companyId?: string | null;
    /** This API's path for the photo bytes; null means the initials stand in. */
    photoUrl?: string | null;
    /** Signed in with a college's temporary password: only setting a new one is allowed. */
    mustSetPassword?: boolean;
    /** Which notifications this account wants by mail. */
    emailPrefs?: EmailPrefs;
}

/** Which notifications this person wants emailed. The bell in the app is separate. */
export interface EmailPrefs {
    master: boolean;
    applicationUpdates: boolean;
    interview: boolean;
    offer: boolean;
    securityAlerts: boolean;
    accountUpdates: boolean;
}

export interface Session {
    token: string;
    user: User;
    tenant: Tenant | null;
    subscription: Subscription | null;
}

export interface Skill {
    id: string;
    name: string;
    category: string;
}

export interface Badge {
    id: string;
    /** The student's photo, when the row is about a person. */
    photoUrl?: string | null;
    tenantId: string;
    studentId: string;
    skillId: string;
    skillName?: string;
    score: number | null;
    evidenceUrl: string | null;
    badgeStatus: 'self_claimed' | 'pending' | 'verified' | 'rejected';
    verifiedBy: string | null;
    verifiedAt: string | null;
    note: string | null;
    updatedAt: string;
    studentName?: string;
    rollNo?: string;
    branch?: string;
}

export interface Readiness {
    score: number;
    verifiedSkills: number;
    avgAssessment: number;
    profileCompleteness: number;
    band: string;
}

export interface Student {
    id: string;
    tenantId: string;
    userId: string;
    name: string;
    email: string;
    photoUrl?: string | null;
    rollNo: string;
    branch: string;
    gradYear: number;
    cgpa: number;
    cgpaStatus?: 'approved' | 'pending' | 'rejected' | 'not_submitted';
    cgpaSubmittedAt?: string | null;
    cgpaVerifiedAt?: string | null;
    cgpaNote?: string | null;
    marksheet?: { filename: string; bytes: number; uploadedAt: string; url: string } | null;
    backlogs: number;
    phone: string;
    resumeUrl: string;
    resume?: { filename: string; bytes: number; uploadedAt: string; provider: string; url: string } | null;
    headline: string;
    /** The site's own standard test: one sitting, Quant + Logical + Verbal. */
    generalAptitude?: { score: number; quantitative: number; logical: number; verbal: number; takenAt: string } | null;
    /** Shown to recruiters; carries the weight on the portfolio categories. */
    portfolioUrl?: string | null;
    profileVerified: boolean;
    skills: Badge[];
    readiness: Readiness;
    applications: number;
    offers: number;
}

export interface EligibilityCheck {
    label: string;
    pass: boolean;
    detail: string;
}

export interface Eligibility {
    eligible: boolean;
    checks: EligibilityCheck[];
    reasons: string[];
}

/** What kind of role a drive is for. Aptitude is compulsory in the first five. */
export const DRIVE_CATEGORIES = [
    'IT', 'Software', 'Core Engineering', 'Finance', 'Sales / Operations',
    'Design', 'Video Editing', 'Content Writing', 'Pure Coding / Hackathon',
] as const;
export type DriveCategory = typeof DRIVE_CATEGORIES[number];
export const APTITUDE_COMPULSORY_CATEGORIES: readonly DriveCategory[] = ['IT', 'Software', 'Core Engineering', 'Finance', 'Sales / Operations'];
export const aptitudeIsCompulsory = (category?: string | null): boolean =>
    !!category && (APTITUDE_COMPULSORY_CATEGORIES as readonly string[]).includes(category);
export const driveNeedsAptitude = (drive: { category?: string | null; requiresAptitude?: boolean }): boolean =>
    aptitudeIsCompulsory(drive.category) || drive.requiresAptitude !== false;

export interface Drive {
    id: string;
    tenantId: string;
    companyId: string;
    roleTitle: string;
    /** The recruiter's job description, shown to students on the drive card. */
    description?: string;
    ctc: number;
    minCgpa: number;
    maxBacklogs: number;
    allowedBranches: string[];
    gradYear: number;
    requiresAptitude?: boolean;
    /** What kind of role this is; IT and Software and three more always test aptitude. */
    category?: DriveCategory;
    /** The company's cutoff on the site's general aptitude test, out of 100. */
    minAptitude?: number | null;
    requiredSkills: { skillId: string; minScore: number; name?: string }[];
    deadline: string;
    status: 'open' | 'closed' | 'draft';
    seats: number;
    createdBy: string;
    groupId: string;
    createdAt: string;
    company?: { id: string; name: string; industry: string; verifiedStatus?: string } | null;
    college?: string;
    applications?: number;
    eligibility?: Eligibility;
    applied?: boolean;
    applicationStage?: string | null;
}

export interface InterviewRound {
    id: string;
    tenantId: string;
    applicationId: string;
    stageName: string;
    scheduledAt: string;
    interviewerName: string;
    score: number | null;
    feedback: string;
    result: 'pending' | 'pass' | 'fail';
    mode: string;
    slots: string[];
}

export interface StageMove {
    stage: string;
    label: string;
}

export interface Application {
    id: string;
    tenantId: string;
    driveId: string;
    studentId: string;
    currentStage: string;
    stageLabel: string;
    status: string;
    /** The student took themselves out of this drive before an offer. */
    withdrawn?: boolean;
    withdrawnAt?: string | null;
    appliedAt: string;
    updatedAt: string;
    offer: { ctc: number; extendedAt: string; respondedAt: string | null; accepted: boolean | null } | null;
    stageHistory: { from: string | null; to: string; at: string; by: string }[];
    nextStages: StageMove[];
    drive: { id: string; roleTitle: string; ctc: number; tenantId: string; companyId: string; createdBy: string; requiredSkills?: { skillId: string; minScore: number; name: string }[]; category?: DriveCategory; aptitudeRequired?: boolean; minAptitude?: number | null; college?: string; description?: string } | null;
    company: { id: string; name: string; industry: string } | null;
    student: {
        id: string; name: string; rollNo: string; branch: string; cgpa: number; email: string; photoUrl?: string | null;
        resume?: { filename: string; bytes: number; uploadedAt: string; provider: string; url: string } | null;
        generalAptitude?: number | null;
        portfolioUrl?: string | null;
    } | null;
    verifiedSkills: { skillId: string; name: string; score: number | null }[];
    aptitude?: { skillId: string; skillName: string; passMark: number; attempts: number; maxAttempts: number; bestScore: number; passed: boolean; passedAt: string | null; attempted: boolean } | null;
    rounds: InterviewRound[];
}

export interface AuditLog {
    id: string;
    tenantId: string | null;
    actorUserId: string | null;
    actorName: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata: Record<string, unknown>;
    createdAt: string;
}

export interface Analytics {
    tenantId: string;
    totals: {
        students: number; placed: number; placementRate: number; drives: number; openDrives: number;
        applications: number; offers: number; verifiedBadges: number;
    };
    ctc: { highest: number; average: number; median: number };
    departments: { branch: string; students: number; placed: number; rate: number }[];
    offersByCompany: { company: string; count: number }[];
    skillGap: { skill: string; category: string; demand: number; supply: number; gap: number }[];
    funnel: { stage: string; label: string; count: number }[];
}

export interface AdminOverview {
    totals: {
        tenants: number; activeTenants: number; suspended: number; students: number;
        drives: number; applications: number; mrrYearly: number;
    };
    tenants: { id: string; name: string; status: string; students: number; drives: number; subscription: Subscription | null }[];
    recentAudit: AuditLog[];
}

export interface RecruiterOverview {
    totals: { drives: number; colleges: number; applicants: number; inPipeline: number; offers: number; accepted: number };
    byStage: { stage: string; label: string; count: number }[];
    drives: (Drive & { college?: string; company?: string; applicants?: number })[];
}

export interface Assessment {
    token: string;
    skillId: string;
    skillName: string;
    questions: { q: string; options: string[] }[];
    durationSeconds: number;
}

export const STAGE_ORDER = ['applied', 'shortlisted', 'aptitude', 'technical', 'hr', 'offer_extended', 'offer_accepted'];
