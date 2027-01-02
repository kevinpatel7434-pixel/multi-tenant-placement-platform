import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';

/** One row in the bell menu. */
/** One paid row, as the payments list and the receipt both see it. */
export interface Payment {
    id: string;
    kind: string;
    title: string;
    detail: string;
    amount: number;
    currency: string;
    status: string;
    method: string;
    paidAt: string;
    providerPaymentId: string;
    orderId: string;
    refId: string;
}

/** What the PDF is printed from: the payment row plus the names around it. */
export interface PaymentReceipt {
    payment: Payment;
    platform: string;
    college: { name: string; logoUrl: string } | null;
    payer: { name: string; email: string };
    amountInWords: string;
    paidAtLabel: string;
    methodLabel: string;
    footer: string;
}

export interface AppNotification {
    id: string;
    title: string;
    body: string;
    kind: string;
    link: string;
    createdAt: string;
    readAt: string | null;
}
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AdminOverview, Analytics, Application, Assessment, AuditLog, Badge, Drive, Plan, RecruiterOverview, Session, Skill, Student, Subscription, Tenant, TenantUsage, User, EmailPrefs } from './models';

export interface ApiError {
    error?: string;
    reasons?: string[];
}

/** Thin typed wrapper over the v1 REST API. */
export interface AdminUserRow {
    id: string; name: string; email: string; role: string; status: string;
    tenantId: string | null; college: string | null; companyId: string | null;
}

export interface Announcement { id: string; title: string; message: string; authorName: string; createdAt: string }

export interface AdminDriveRow {
    id: string; roleTitle: string; ctc: number; status: string;
    company: string | null; college: string | null; applicants: number;
}

export interface AdminMentorRow {
    id: string; name: string; email: string; expertise: string[]; ratePerSession: number; bio: string;
    status: string; reason: string; createdAt: string; decidedAt: string | null; decidedBy: string | null; slots: number;
}

export interface CreditLedgerRow {
    id: string; delta: number; balanceAfter: number; kind: string; note: string; at: string; simulated: boolean;
}

export interface CreditPack { id: string; credits: number; price: number; perCredit: number; label: string; note: string }

export interface CreditDrive {
    id: string; roleTitle: string; status: string; company: string; college: string; candidates: number; unlocked: boolean;
}

export interface RecruiterCredits {
    balance: number; perCredit: number; costs: { shortlistUnlock: number; offer: number };
    packs: CreditPack[]; simulated: boolean; company: { id: string; name: string } | null;
    drives: CreditDrive[]; ledger: CreditLedgerRow[];
}

export interface RecruiterCompany {
    id: string; name: string; website: string; industry: string; verifiedStatus: string; credits: number;
}

export interface LockedDrive { driveId: string; roleTitle: string; college: string; candidates: number }

/** What the public mentor pages are allowed to know: no email, no bookings, no payouts. */
export interface PublicJob {
    id: string; roleTitle: string; category: string; ctc: number;
    company: string; companyIndustry: string; college: string; city: string;
    seats: number; minCgpa: number; maxBacklogs: number; branches: string[];
    gradYear: number; requiresAptitude: boolean; deadline: string; description: string;
}

export interface PublicMentorSlot { id: string; startsAt: string; minutes: number }
export interface PublicMentor {
    id: string; name: string; expertise: string[]; ratePerSession: number; bio: string; slots: PublicMentorSlot[];
    photoUrl?: string | null;
}

export interface MotivationMilestone { id: string; label: string; done: boolean; detail: string }
export interface Motivation {
    role: string;
    headline: string;
    line: string;
    progress: { done: number; total: number; pct: number };
    next: MotivationMilestone | null;
    milestones: MotivationMilestone[];
}

export interface MentorSlot { id: string; startsAt: string; minutes: number; booked?: boolean }

export interface MentorCard {
    id: string; userId: string; name: string; email: string; expertise: string[]; bio: string;
    ratePerSession: number; payoutBalance: number; slots: MentorSlot[];
    rating?: number; ratingsCount?: number; sessions?: number;
    photoUrl?: string | null;
}

export interface BookingRating { stars: number; comment: string; at: string }

export interface Booking {
    id: string; mentorId: string; studentUserId: string; slotId: string; startsAt: string; minutes: number;
    amount: number; currency: string; status: string; statusLabel: string; paymentRef: string;
    mentorName: string; studentName: string; mentorRate: number;
    studentJoinedAt: string | null; mentorJoinedAt: string | null; settledAt: string | null;
    reason: string | null; commission?: number; payout?: number;
    rating?: BookingRating | null;
}

/** An announcement a signed-in user may read: platform-wide or its own college's. */
export interface CollegeAnnouncement {
    id: string; title: string; message: string; authorName: string;
    tenantId: string | null; audience: string; createdAt: string;
}

/** One line of a CSV import, with the reason it was refused when it was. */
export interface ActivityRow {
    id: string; name: string; email: string; status: string;
    company?: string | null; companyId?: string | null; mentorStatus?: string; rate?: number | null;
    warnings: number; warnedAt: string | null; moderationReason: string | null;
    offersSent?: number; offersAccepted?: number; drives?: number;
    sessions?: number; completed?: number; cancellations?: number; noShows?: number; reschedules30?: number;
    complaints: number; moneyComplaints?: number; openComplaints: number;
    reports: { id: string; subject: string; status: string; category: string; createdAt: string; raisedByName: string }[];
    flags: string[]; flagged: boolean;
    role?: 'recruiter' | 'mentor';
}
export interface ActivityResponse {
    recruiters: ActivityRow[]; mentors: ActivityRow[]; flagged: ActivityRow[];
    flaggedCount: number; actions: string[];
}

export interface TicketCategory { id: string; label: string; audience: 'college' | 'admin'; about: string; }
export interface TicketMessage { id: string; authorUserId: string; authorName: string; authorRole: string; body: string; kind: string; createdAt: string; }
export interface TicketEvent { id: string; at: string; actorUserId: string | null; actorName: string; actorRole: string | null; action: string; note: string; }
export interface Ticket {
    id: string; tenantId: string | null; tenantName: string;
    raisedByUserId: string; raisedByName: string; raisedByRole: string;
    category: string; categoryLabel: string; audience: 'college' | 'admin';
    priority?: 'normal' | 'high';
    actionTaken?: { action: string; at: string; label: string; by: string } | null;
    subject: string; detail: string;
    aboutType: string; aboutId: string | null; aboutLabel: string;
    status: 'open' | 'in_progress' | 'awaiting_student' | 'resolved';
    statusLabel?: string;
    closedByName?: string | null;
    closedAt?: string | null;
    messages: TicketMessage[]; events: TicketEvent[];
    createdAt: string; updatedAt: string; resolvedAt: string | null; resolvedBy: string | null;
}
export interface TicketLookups {
    colleges: { id: string; name: string }[];
    recruiters: { id: string; label: string }[];
    mentors: { id: string; label: string }[];
    jobs: { id: string; label: string }[];
    applications: { id: string; label: string }[];
}

export interface BulkStudentResult {
    line: number; rollNo: string; name: string; ok: boolean; error: string | null; tempPassword?: string;
}

export interface AdminCompanyRow {
    id: string; name: string; industry: string; website: string; verifiedStatus: string;
    drives: number; recruiters: { id: string; name: string; email: string }[];
}

/** What a mentor sees about the student coming to a booked session. */
export interface MentorStudentView {
    id: string; name: string; email: string; rollNo: string; branch: string; gradYear: number;
    cgpa: number; backlogs: number; headline: string; phone: string; readiness: { score: number };
    college: string; skills: { name: string; score?: number }[];
    resume: { filename: string; bytes?: number; uploadedAt?: string; url: string } | null;
}

export interface AttemptRow {
    id: string; skillId: string; skillName: string; startedAt: string; submittedAt: string;
    correct: number; total: number; score: number; passed: boolean; timedOut: boolean;
}

export interface AssessmentSettings {
    bankSize: number; passThreshold: number; timeLimitMinutes: number; cooldownMinutes: number;
}

export interface TimelineEvent {
    at: string; kind: 'stage' | 'round' | 'audit';
    from?: string | null; to?: string; fromLabel?: string | null; toLabel?: string;
    label?: string; by: string; role: string; result?: string;
}

export interface CollegeOption { id: string; name: string; city: string; logoText?: string; logoUrl?: string | null }

export interface RecruiterLink {
    id: string; userId: string; tenantId: string; status: 'pending' | 'approved' | 'rejected';
    reason: string; requestedAt: string; decidedAt: string | null; decidedBy: string | null;
    college: { id: string; name: string; city: string } | null;
    recruiter: { id: string; name: string; email: string } | null;
    company: { id: string; name: string; website: string; industry: string } | null;
}

export interface CgpaQueueRow {
    id: string; name: string; rollNo: string; branch: string; gradYear: number;
    photoUrl?: string | null;
    cgpa: number; backlogs: number; cgpaStatus: string; submittedAt: string | null; note: string | null;
    marksheet: { filename: string; bytes: number; uploadedAt: string; url: string } | null;
}

/** General aptitude test (Module B): the paper carries no answers. */
export interface AptitudeQuestion { id: string; section: string; topic: string; prompt: string; options: string[] }
export interface AptitudeSection { name: string; minutes: number; questions: AptitudeQuestion[] }
export interface AptitudePaper { sections: AptitudeSection[]; totalQuestions: number; totalMinutes: number }
export interface AptitudeAnswer { id: string; choice: number | null; seconds: number }
export interface AptitudeSectionScore { section: string; total: number; attempted: number; correct: number; accuracy: number }
export interface AptitudeWeakTopic { section: string; topic: string; total: number; correct: number; wrong: number; accuracy: number }
export interface AptitudeScorecard {
    attemptId: string; submittedAt: string; durationSeconds: number | null;
    overall: { total: number; attempted: number; correct: number; wrong: number; accuracy: number };
    perSection: AptitudeSectionScore[]; weakTopics: AptitudeWeakTopic[];
    rank: number | null; totalRanked: number; collegeName: string;
}
export interface AptitudeHistoryRow { attemptId: string; submittedAt: string; accuracy: number; correct: number; total: number }

/** Coding practice (Module B). executes is false for the simulated languages. */
export interface CodingSample { input: string; output: string }
export interface CodingProblemRow {
    id: string; title: string; difficulty: string; statement: string; constraints: string[];
    samples: CodingSample[]; submitCase: CodingSample; starterCode: Record<string, string>;
}
export interface CodingLanguageRow { id: string; label: string; executes: boolean }
export interface CodingAttemptRow {
    id: string; problemId: string; problemTitle: string; language: string;
    verdict: string; executed: boolean; submittedAt: string;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
    private readonly http = inject(HttpClient);
    private readonly base = '/api/v1';

    private get<T>(path: string, params?: Record<string, string | number>): Observable<T> {
        let httpParams = new HttpParams();
        for (const [key, value] of Object.entries(params || {})) httpParams = httpParams.set(key, String(value));
        return this.http.get<T>(this.base + path, { params: httpParams });
    }
    private post<T>(path: string, body: unknown = {}): Observable<T> {
        return this.http.post<T>(this.base + path, body);
    }
    private patch<T>(path: string, body: unknown = {}): Observable<T> {
        return this.http.patch<T>(this.base + path, body);
    }

    // auth
    login(email: string, password: string): Observable<Session> { return this.post('/auth/login', { email, password }); }
    demo(role: string, tenantId?: string): Observable<Session> { return this.post('/auth/demo', { role, tenantId }); }
    registerCollege(body: unknown): Observable<Session> { return this.post('/auth/register-college', body); }
    registerStudent(body: unknown): Observable<Session> { return this.post('/auth/register-student', body); }
    registerRecruiter(body: unknown): Observable<Session & { colleges: RecruiterLink[] }> { return this.post('/auth/register-recruiter', body); }

    // recruiter entry path
    publicColleges(): Observable<{ colleges: CollegeOption[] }> { return this.get('/public/colleges'); }
    myColleges(): Observable<{ colleges: RecruiterLink[] }> { return this.get('/recruiter/colleges'); }
    requestColleges(tenantIds: string[]): Observable<{ colleges: RecruiterLink[] }> { return this.post('/recruiter/colleges', { tenantIds }); }
    tpoRecruiters(): Observable<{ pending: RecruiterLink[]; approved: RecruiterLink[]; rejected: RecruiterLink[] }> { return this.get('/tpo/recruiters'); }
    approveRecruiter(linkId: string): Observable<{ link: RecruiterLink }> { return this.post(`/tpo/recruiters/${linkId}/approve`); }
    rejectRecruiter(linkId: string, reason: string): Observable<{ link: RecruiterLink }> { return this.post(`/tpo/recruiters/${linkId}/reject`, { reason }); }
    me(): Observable<{ user: User; tenant: Tenant | null; subscription: Subscription | null }> { return this.get('/auth/me'); }

    notifications(): Observable<{ notifications: AppNotification[]; unread: number }> { return this.get('/notifications'); }

    askAssistant(question: string): Observable<{ answer: string; chips: string[] }> {
        return this.post('/assistant/ask', { question });
    }
    markNotificationsRead(ids?: string[]): Observable<{ ok: boolean; changed: number; unread: number }> {
        return this.post('/notifications/read', ids && ids.length ? { ids } : {});
    }
    clearNotification(id: string): Observable<{ ok: boolean; removed: number; unread: number }> {
        return this.http.delete<{ ok: boolean; removed: number; unread: number }>(this.base + `/notifications/${id}`);
    }
    clearAllNotifications(): Observable<{ ok: boolean; cleared: number; unread: number }> {
        return this.http.delete<{ ok: boolean; cleared: number; unread: number }>(this.base + '/notifications');
    }

    // payments: the caller's own paid rows, and the receipt behind each slip
    payments(): Observable<{ payments: Payment[]; total: number }> { return this.get('/payments'); }
    paymentReceipt(id: string): Observable<{ receipt: PaymentReceipt }> { return this.get(`/payments/${id}/receipt`); }

    // announcements: what the bell carries, plus the college's own
    userAnnouncements(): Observable<{ announcements: CollegeAnnouncement[] }> { return this.get('/announcements'); }
    tpoAnnouncements(): Observable<{ announcements: CollegeAnnouncement[] }> { return this.get('/tpo/announcements'); }
    publishCollegeAnnouncement(body: { title: string; message: string }):
        Observable<{ announcement: CollegeAnnouncement; reached: number; college: string }> {
        return this.post('/tpo/announcements', body);
    }

    // the college enrols its own students
    addStudent(body: {
        name: string; rollNo: string; branch: string; gradYear: number; cgpa: number;
        backlogs: number; email: string; password?: string;
    }): Observable<{ student: Student; tempPassword: string; message: string }> {
        return this.post('/tpo/students', body);
    }
    bulkStudents(rows: Record<string, unknown>[]):
        Observable<{ added: number; failed: number; results: BulkStudentResult[] }> {
        return this.post('/tpo/students/bulk', { rows });
    }

    withdrawApplication(id: string): Observable<{ application: Application }> {
        return this.post(`/applications/${id}/withdraw`);
    }

    // company verification
    adminCompanies(): Observable<{ companies: AdminCompanyRow[]; pending: number }> { return this.get('/admin/companies'); }
    verifyCompany(id: string, status: 'verified' | 'rejected' | 'pending'):
        Observable<{ company: { id: string; name: string; verifiedStatus: string } }> {
        return this.post(`/admin/companies/${id}/verify`, { status });
    }

    // ---------------------------------------------------------------- recruiter and mentor activity
    notifyPerson(): Observable<{ userId: string | null; name: string | null; email?: string | null; role?: string | null }> {
        return this.get('/admin/notify-person');
    }
    setNotifyPerson(userId: string | null): Observable<{ ok: boolean; userId: string | null; name?: string; message: string }> {
        return this.http.put<{ ok: boolean; userId: string | null; name?: string; message: string }>(this.base + '/admin/notify-person', { userId });
    }
    adminActivity(): Observable<ActivityResponse> { return this.get('/admin/activity'); }
    moderateUser(userId: string, action: 'warn' | 'suspend' | 'block', note: string):
        Observable<{ ok: boolean; user: { id: string; name: string; status: string; warnings: number }; message: string }> {
        return this.post(`/admin/moderation/${userId}`, { action, note });
    }
    rescheduleBooking(bookingId: string, startsAt: string, reason: string): Observable<{ booking: Booking }> {
        return this.post(`/mentors/bookings/${bookingId}/reschedule`, { startsAt, reason });
    }

    // ---------------------------------------------------------------- support tickets
    ticketCategories(): Observable<{ categories: TicketCategory[]; statuses: string[] }> {
        return this.get('/tickets/categories');
    }
    ticketLookups(): Observable<TicketLookups> { return this.get('/tickets/lookups'); }
    tickets(params: { status?: string; category?: string; tenantId?: string } = {}):
        Observable<{ tickets: Ticket[]; counts: Record<string, number>; categories: TicketCategory[]; statuses: string[]; scope: string }> {
        const q = new URLSearchParams();
        if (params.status) q.set('status', params.status);
        if (params.category) q.set('category', params.category);
        if (params.tenantId) q.set('tenantId', params.tenantId);
        const qs = q.toString();
        return this.get('/tickets' + (qs ? '?' + qs : ''));
    }
    ticket(id: string): Observable<{ ticket: Ticket; canReply: boolean; canResolve: boolean; canConfirm?: boolean }> {
        return this.get(`/tickets/${id}`);
    }
    createTicket(body: { category: string; subject: string; detail: string; aboutType?: string; aboutId?: string }):
        Observable<{ ticket: Ticket; message: string }> {
        return this.post('/tickets', body);
    }
    replyTicket(id: string, body: string): Observable<{ ticket: Ticket }> {
        return this.post(`/tickets/${id}/reply`, { body });
    }
    setTicketStatus(id: string, status: string): Observable<{ ticket: Ticket }> {
        return this.patch(`/tickets/${id}/status`, { status });
    }
    /** The raiser confirms the fix: the ticket closes for good. */
    confirmTicket(id: string): Observable<{ ticket: Ticket }> {
        return this.post(`/tickets/${id}/confirm`, {});
    }
    /** The raiser says it is not solved: the ticket goes back to the staff. */
    reopenTicket(id: string, reason = ''): Observable<{ ticket: Ticket }> {
        return this.post(`/tickets/${id}/reopen`, { reason });
    }

    // a mentor's view of the student coming to a session, and the student's rating of it
    bookingStudent(bookingId: string): Observable<{ student: MentorStudentView; booking: Booking }> {
        return this.get(`/mentors/bookings/${bookingId}/student`);
    }
    rateBooking(bookingId: string, stars: number, comment: string):
        Observable<{ booking: Booking; mentorRating: number | null; ratingsCount: number }> {
        return this.post(`/mentors/bookings/${bookingId}/rate`, { stars, comment });
    }
    logout(): Observable<{ ok: boolean }> { return this.post('/auth/logout'); }
    forgotPassword(email: string, tenantId?: string): Observable<{ ok: boolean; message: string; delivery: 'email' | 'console' }> {
        return this.post('/auth/forgot-password', { email, identifier: email, tenantId });
    }

    /** A six-digit code by email. `purpose` is 'register', 'reset' or 'login'. */
    requestOtp(email: string, purpose: 'register' | 'reset' | 'login') {
        return this.post('/auth/otp/request', { email, identifier: email, purpose });
    }

    /** Checks the code. A 'reset' code answers with a one-use resetToken. */
    verifyOtp(email: string, purpose: 'register' | 'reset' | 'login', code: string) {
        return this.post('/auth/otp/verify', { email, identifier: email, purpose, code });
    }
    resetTokenInfo(token: string): Observable<{ valid: boolean; email: string | null }> {
        return this.get('/auth/reset-password', { token });
    }
    resetPassword(token: string, password: string): Observable<{ ok: boolean; message: string }> {
        return this.post('/auth/reset-password', { token, password });
    }

    /** The college adds or changes a student's email address. */
    setStudentEmail(studentId: string, email: string): Observable<{ student: Student; message: string }> {
        return this.patch(`/tpo/students/${studentId}/email`, { email });
    }

    /** A college generates a five-minute, one-use password for one student. */
    tempPassword(studentId: string): Observable<{ id: string; password: string; expiresAt: string; expiresInSeconds: number; studentName: string; studentEmail: string; note: string }> {
        return this.post(`/students/${studentId}/temp-password`, {});
    }

    /** Sets the real password after a temporary one was used. */
    setPassword(password: string): Observable<{ ok: boolean; message: string }> {
        return this.post('/auth/set-password', { password });
    }
    publicTenants(): Observable<{ tenants: Tenant[] }> { return this.get('/public/tenants'); }

    // resume uploads: the PDF itself is the request body, so no multipart dependency
    uploadResume(file: File): Observable<{ student: Student; storage: { mode: string } }> {
        return this.http.post<{ student: Student; storage: { mode: string } }>(this.base + '/students/me/resume', file, {
            headers: { 'Content-Type': 'application/pdf', 'X-Filename': file.name },
        });
    }
    uploadMarksheet(file: File): Observable<{ student: Student }> {
        return this.http.post<{ student: Student }>(this.base + '/students/me/marksheet', file, {
            headers: { 'Content-Type': 'application/pdf', 'X-Filename': file.name },
        });
    }
    deleteResume(): Observable<{ student: Student }> {
        return this.http.delete<{ student: Student }>(this.base + '/students/me/resume');
    }
    resumeLink(studentId: string): string { return `${this.base}/resumes/${studentId}`; }
    marksheetLink(studentId: string): string { return `${this.base}/marksheets/${studentId}`; }
    /** The college logo goes up the same way a resume does: raw bytes, type in the header. */
    uploadCollegeLogo(file: File): Observable<{ tenant: Tenant; storage: { mode: string } }> {
        return this.http.post<{ tenant: Tenant; storage: { mode: string } }>(this.base + '/colleges/me/logo', file, {
            headers: { 'Content-Type': file.type || 'image/png', 'X-Filename': file.name },
        });
    }
    deleteCollegeLogo(): Observable<{ tenant: Tenant }> {
        return this.http.delete<{ tenant: Tenant }>(this.base + '/colleges/me/logo');
    }
    /** A profile photo goes up the same way a logo does: raw image bytes, type in the header. */
    uploadPhoto(file: File): Observable<{ user: User }> {
        return this.http.post<{ user: User }>(this.base + '/me/photo', file, {
            headers: { 'Content-Type': file.type || 'image/jpeg', 'X-Filename': file.name },
        });
    }
    deletePhoto(): Observable<{ user: User }> {
        return this.http.delete<{ user: User }>(this.base + '/me/photo');
    }
    /** What this role has achieved so far and the next reachable step. */
    motivation(): Observable<Motivation> { return this.get('/motivation'); }

    // The health payload carries modes only; no address, host or cloud name is served.
    health(): Observable<{ ok: boolean; resumes: { mode: string } }> {
        return this.http.get<{ ok: boolean; resumes: { mode: string } }>('/api/health');
    }
    publicPlans(): Observable<{ plans: Plan[] }> { return this.get('/public/plans'); }

    // platform admin
    adminOverview(): Observable<AdminOverview> { return this.get('/admin/overview'); }
    adminUsers(): Observable<{ users: AdminUserRow[] }> { return this.get('/admin/users'); }
    setUserStatus(id: string, status: 'active' | 'disabled'): Observable<{ user: { id: string; status: string } }> {
        return this.patch(`/admin/users/${id}`, { status });
    }
    announcements(): Observable<{ announcements: Announcement[] }> { return this.get('/admin/announcements'); }
    publishAnnouncement(body: { title: string; message: string }): Observable<{ announcement: Announcement; reached: number }> {
        return this.post('/admin/announcements', body);
    }
    adminDrives(): Observable<{ drives: AdminDriveRow[] }> { return this.get('/admin/drives'); }
    setAdminDriveStatus(id: string, status: string): Observable<{ drive: { id: string; status: string } }> {
        return this.patch(`/admin/drives/${id}`, { status });
    }
    resetDemoData(): Observable<{ ok: boolean; counts: Record<string, number> }> { return this.post('/admin/reset'); }
    tenants(): Observable<{ tenants: Tenant[] }> { return this.get('/tenants'); }
    createTenant(body: unknown): Observable<{ tenant: Tenant }> { return this.post('/tenants', body); }
    setTenantStatus(id: string, status: string): Observable<{ tenant: Tenant }> { return this.patch(`/tenants/${id}`, { status }); }
    activatePlan(id: string, planId: string): Observable<{ subscription: Subscription }> { return this.post(`/tenants/${id}/subscription`, { planId }); }
    plans(): Observable<{ plans: Plan[]; subscriptions: Subscription[] }> { return this.get('/plans'); }

    // tenant settings
    tenant(): Observable<{ tenant: Tenant; usage: TenantUsage }> { return this.get('/tenant'); }
    activateOwnPlan(planId: string): Observable<{ subscription: Subscription; usage: TenantUsage; payment: Payment }> { return this.post('/tenant/subscription', { planId }); }
    saveSettings(body: unknown): Observable<{ tenant: Tenant }> { return this.patch('/tenants/settings', body); }
    /** Name, city, domain and branding: the college's own profile. */
    updateCollegeProfile(body: {
        name?: string; city?: string; domain?: string;
        branding?: { logoText?: string; accent?: string; tagline?: string };
    }): Observable<{ tenant: Tenant }> { return this.patch('/college/profile', body); }

    // account: the same section on every role's profile page
    /** The signed-in user's own name. The email address is the sign-in identity and stays fixed. */
    updateAccountName(name: string): Observable<{ user: User }> { return this.patch('/auth/profile', { name }); }

    /** The mail switches, read back from the database rather than from the session. */
    getEmailPreferences(): Observable<{ preferences: EmailPrefs; defaults: EmailPrefs; labels: Record<string, string>; editable: string[] }> {
        return this.get('/me/email-preferences');
    }
    saveEmailPreferences(patch: Partial<EmailPrefs>): Observable<{ preferences: EmailPrefs; message?: string }> {
        return this.patch('/me/email-preferences', patch);
    }
    changePassword(body: { currentPassword: string; newPassword: string }): Observable<{ ok: boolean; message: string; sessionsRevoked: number }> {
        return this.patch('/auth/password', body);
    }

    // recruiter company profile
    recruiterProfile(): Observable<{ company: RecruiterCompany; recruiter: User }> { return this.get('/recruiter/profile'); }
    updateRecruiterProfile(body: { name?: string; website?: string }): Observable<{ company: RecruiterCompany }> {
        return this.patch('/recruiter/profile', body);
    }

    // mentor profile: what a mentor can change about their own listing
    updateMentorProfile(body: { expertise?: string[]; ratePerSession?: number }): Observable<{ mentor: MentorCard }> {
        return this.patch('/mentor/profile', body);
    }

    // students
    students(): Observable<{ students: Student[] }> { return this.get('/students'); }
    student(id: string): Observable<{ student: Student; applications: Application[] }> { return this.get(`/students/${id}`); }
    verifyStudent(id: string, verified: boolean): Observable<{ student: Student }> { return this.patch(`/students/${id}`, { profileVerified: verified }); }
    myProfile(): Observable<{ student: Student; skills: Skill[] }> { return this.get('/students/me'); }
    saveProfile(body: unknown): Observable<{ student: Student }> { return this.patch('/students/me', body); }
    skills(): Observable<{ skills: Skill[] }> { return this.get('/skills'); }

    // badges
    claimSkill(skillId: string, evidenceUrl?: string): Observable<{ badge: Badge }> { return this.post('/students/skills', { skillId, evidenceUrl }); }
    pendingBadges(): Observable<{ pending: Badge[]; recent: Badge[] }> { return this.get('/tpo/skills/pending'); }
    verifyBadge(id: string, status: 'verified' | 'rejected', note?: string): Observable<{ badge: Badge }> { return this.patch(`/tpo/skills/${id}/verify`, { status, note }); }

    // assessments
    startAssessment(skillId: string): Observable<{ assessment: Assessment }> { return this.post(`/assessments/${skillId}/start`); }
    submitAssessment(skillId: string, token: string, answers: number[]): Observable<{ result: { correct: number; total: number; score: number; passed: boolean }; badge: Badge }> {
        return this.post(`/assessments/${skillId}/submit`, { token, answers });
    }

    // companies + drives
    companies(): Observable<{ companies: { id: string; name: string; industry: string; website?: string; verifiedStatus: string }[] }> { return this.get('/companies'); }
    drives(): Observable<{ drives: Drive[] }> { return this.get('/drives'); }
    createDrive(body: unknown): Observable<{ drives: Drive[] }> { return this.post('/drives', body); }
    setDriveStatus(id: string, status: string): Observable<{ drive: Drive }> { return this.patch(`/drives/${id}`, { status }); }
    apply(driveId: string): Observable<{ application: Application }> { return this.post(`/drives/${driveId}/apply`); }
    driveApplications(driveId: string, stage?: string): Observable<{ drive: Drive; applications: Application[] }> {
        return this.get(`/drives/${driveId}/applications`, stage ? { stage } : undefined);
    }

    // applications
    applications(stage?: string): Observable<{ applications: Application[]; locked?: LockedDrive[] }> { return this.get('/applications', stage ? { stage } : undefined); }
    myApplications(): Observable<{ applications: Application[] }> { return this.get('/applications/me'); }
    moveStage(id: string, to: string): Observable<{ application: Application }> { return this.patch(`/applications/${id}/stage`, { to }); }
    scheduleRound(id: string, body: unknown): Observable<{ round: unknown }> { return this.post(`/applications/${id}/rounds`, body); }
    cgpaQueue(): Observable<{ pending: CgpaQueueRow[] }> { return this.get('/tpo/cgpa/pending'); }
    myAttempts(): Observable<{ attempts: AttemptRow[]; settings: AssessmentSettings }> { return this.get('/students/me/attempts'); }
    publicMentors(): Observable<{ mentors: PublicMentor[]; commissionPct: number; graceMinutes: number; simulated: boolean }> {
        return this.get('/public/mentors');
    }
    /** Open drives across every college, for the public job search. */
    publicJobs(q = '', where = ''): Observable<{ jobs: PublicJob[]; count: number }> {
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (where) params.set('where', where);
        const qs = params.toString();
        return this.get(`/public/jobs${qs ? `?${qs}` : ''}`);
    }
    publicMentor(id: string): Observable<{ mentor: PublicMentor; commissionPct: number; graceMinutes: number; simulated: boolean }> {
        return this.get(`/public/mentors/${id}`);
    }

    registerMentor(body: unknown): Observable<{ mentor: { id: string; name: string; email: string; expertise: string[]; ratePerSession: number; status: string }; message: string }> {
        return this.post('/auth/register-mentor', body);
    }
    adminMentors(): Observable<{ pending: AdminMentorRow[]; active: AdminMentorRow[]; rejected: AdminMentorRow[] }> { return this.get('/admin/mentors'); }
    approveMentor(id: string): Observable<{ mentor: AdminMentorRow }> { return this.post(`/admin/mentors/${id}/approve`); }
    rejectMentor(id: string, reason: string): Observable<{ mentor: AdminMentorRow }> { return this.post(`/admin/mentors/${id}/reject`, { reason }); }

    // drive credits
    credits(): Observable<RecruiterCredits> { return this.get('/recruiter/credits'); }
    unlockShortlist(driveId: string): Observable<{ balance: number; unlockedDriveIds: string[] }> { return this.post('/recruiter/credits/unlock', { driveId }); }
    topUp(packId: string): Observable<{ balance: number; message: string; payment: Payment }> { return this.post('/recruiter/credits/topup', { packId }); }

    mentors(): Observable<{ mentors: MentorCard[]; simulated: boolean; commissionPct: number; graceMinutes: number }> { return this.get('/mentors'); }
    mentorMe(): Observable<{ mentor: MentorCard; bookings: Booking[]; payouts: { balance: number; released: number; simulated: boolean; commissionPct: number } }> {
        return this.get('/mentors/me');
    }
    addSlot(body: { startsAt: string; minutes: number }): Observable<{ slot: { id: string; startsAt: string; minutes: number }; mentor: MentorCard }> {
        return this.post('/mentors/me/slots', body);
    }
    bookMentor(body: { mentorId: string; slotId: string; note?: string }): Observable<{ booking: Booking; simulated: boolean; payment: Payment }> {
        return this.post('/mentors/bookings', body);
    }
    myBookings(): Observable<{ bookings: Booking[] }> { return this.get('/mentors/bookings'); }
    joinBooking(id: string): Observable<{ booking: Booking }> { return this.post(`/mentors/bookings/${id}/join`); }
    cancelBooking(id: string): Observable<{ booking: Booking }> { return this.post(`/mentors/bookings/${id}/cancel`); }
    assessmentSettings(): Observable<{ settings: AssessmentSettings }> { return this.get('/admin/assessment-settings'); }
    saveAssessmentSettings(body: Partial<AssessmentSettings>): Observable<{ settings: AssessmentSettings }> {
        return this.patch('/admin/assessment-settings', body);
    }
    timeline(applicationId: string): Observable<{ application: Application; timeline: TimelineEvent[]; student: string; company: string | null }> {
        return this.get(`/applications/${applicationId}/timeline`);
    }
    decideCgpa(studentId: string, status: 'approved' | 'rejected', note?: string): Observable<{ student: Student }> {
        return this.patch(`/tpo/students/${studentId}/cgpa`, { status, note });
    }
    saveScorecard(id: string, body: unknown): Observable<{ round: unknown }> { return this.post(`/applications/${id}/rounds`, body); }
    respondOffer(id: string, accept: boolean): Observable<{ application: Application }> { return this.patch(`/applications/${id}/offer-response`, { accept }); }

    // applicant pipeline: bulk moves and the resume bundle
    bulkStage(ids: string[], to: string): Observable<{
        moved: { id: string; name: string; rollNo: string }[];
        refused: { id: string; name: string; rollNo: string; reason: string }[];
        movedCount: number; refusedCount: number; stage: string; stageLabel: string;
    }> {
        return this.post('/applications/bulk-stage', { ids, to });
    }
    resumeBundle(ids: string[]): Observable<HttpResponse<Blob>> {
        return this.http.post(this.base + '/recruiter/resumes/zip', { ids }, { observe: 'response', responseType: 'blob' });
    }

    // general aptitude and coding practice
    aptitudePaper(): Observable<{ paper: AptitudePaper; lastAttempt: { attemptId: string; submittedAt: string; accuracy: number } | null }> {
        return this.get('/aptitude/paper');
    }
    submitAptitude(body: { startedAt: string; endedAt: string; answers: AptitudeAnswer[] }): Observable<{ scorecard: AptitudeScorecard }> {
        return this.post('/aptitude/attempts', body);
    }
    aptitudeScorecard(attemptId: string): Observable<{ scorecard: AptitudeScorecard }> {
        return this.get(`/aptitude/scorecard/${attemptId}`);
    }
    aptitudeHistory(): Observable<{ attempts: AptitudeHistoryRow[] }> { return this.get('/aptitude/history'); }
    codingProblems(): Observable<{ problems: CodingProblemRow[]; languages: CodingLanguageRow[]; execution: Record<string, string> }> {
        return this.get('/coding/problems');
    }
    submitCoding(body: { problemId: string; language: string; code: string; verdict: string; output: string }): Observable<{ attempt: CodingAttemptRow }> {
        return this.post('/coding/attempts', body);
    }
    codingAttempts(): Observable<{ attempts: CodingAttemptRow[] }> { return this.get('/coding/attempts'); }

    // analytics
    analytics(): Observable<Analytics> { return this.get('/analytics/overview'); }
    exportUrl(): string { return `${this.base}/analytics/export?format=csv`; }
    exportCsv(): Observable<Blob> { return this.http.get(this.base + '/analytics/export?format=csv', { responseType: 'blob' }); }
    naacReport(): Observable<HttpResponse<Blob>> {
        return this.http.get(this.base + '/analytics/naac-export', { observe: 'response', responseType: 'blob' });
    }
    auditLogs(): Observable<{ logs: AuditLog[] }> { return this.get('/audit-logs'); }
    recruiterOverview(): Observable<RecruiterOverview> { return this.get('/recruiter/overview'); }
}

export function errorText(err: unknown): string {
    const body = (err as { error?: ApiError })?.error;
    if (body?.reasons?.length) return `${body.error}: ${body.reasons.join('; ')}`;
    return body?.error || 'Something went wrong. Try again.';
}
