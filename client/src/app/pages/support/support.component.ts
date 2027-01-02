import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, Ticket, TicketCategory, TicketLookups, errorText } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../core/icon.component';
import { SkeletonComponent } from '../../core/skeleton.component';

/**
 * One support screen for every role. The server decides what a person may see: the
 * platform sees everything, a college sees its own college requests, and everyone
 * else sees the requests they raised. A complaint never reaches the party it is about.
 */
@Component({
    selector: 'app-support',
    imports: [FormsModule, IconComponent, SkeletonComponent],
    template: `
        <div class="page-head">
            <div>
                <h1>Support</h1>
                <p class="sub">{{ scopeLine() }}</p>
            </div>
            @if (!isAdmin()) {
                <button type="button" class="btn" (click)="startNew()"><app-icon name="add"></app-icon>New request</button>
            }
        </div>

        @if (notice()) { <div class="notice ok" style="margin-bottom: 14px">{{ notice() }}</div> }
        @if (error()) { <div class="notice bad" style="margin-bottom: 14px">{{ error() }}</div> }

        @if (mode() === 'new') {
            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>Raise a request</h2>
                        <div class="card-title-note">A college request goes to your placement cell and the platform. A complaint goes to the platform only.</div>
                    </div>
                    <button type="button" class="btn ghost sm x-close" (click)="cancelNew()" aria-label="Close" title="Close"><app-icon name="close"></app-icon></button>
                </div>
                <div class="card-body">
                    <div class="row">
                        <div class="field">
                            <label class="label" for="tcat">What is it about?</label>
                            <select id="tcat" class="select" [(ngModel)]="draft.category" name="tcat" (ngModelChange)="onCategory($event)">
                                <option value="">Choose one</option>
                                @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.label }}</option> }
                            </select>
                        </div>
                        <div class="field">
                            <label class="label" for="tabout">{{ aboutLabel() }} <span class="tiny muted">(optional)</span></label>
                            <select id="tabout" class="select" [(ngModel)]="draft.aboutId" name="tabout" [disabled]="!aboutOptions().length">
                                <option value="">Not about one record</option>
                                @for (o of aboutOptions(); track o.id) { <option [value]="o.id">{{ o.label }}</option> }
                            </select>
                        </div>
                    </div>
                    <div class="field">
                        <label class="label" for="tsub">Subject</label>
                        <input id="tsub" class="input" [(ngModel)]="draft.subject" name="tsub" placeholder="One line: what is wrong" maxlength="140" />
                    </div>
                    <div class="field">
                        <label class="label" for="tdet">Details</label>
                        <textarea id="tdet" class="textarea" [(ngModel)]="draft.detail" name="tdet" rows="5" placeholder="What happened, when, and what you have already tried. Include roll number or drive name if it helps."></textarea>
                    </div>
                    @if (newError()) { <div class="notice bad" style="margin-bottom: 12px">{{ newError() }}</div> }
                    <div class="inline" style="gap: 8px; justify-content: flex-end">
                        <button type="button" class="btn ghost" (click)="cancelNew()">Cancel</button>
                        <button type="button" class="btn" [disabled]="saving()" (click)="submit()">{{ saving() ? 'Sending...' : 'Send request' }}</button>
                    </div>
                </div>
            </div>
        } @else if (mode() === 'detail') {
            @if (open(); as t) {
            <button type="button" class="linkish" style="margin-bottom: 12px" (click)="back()">← All requests</button>
            <div class="card">
                <div class="card-head">
                    <div>
                        <h2>{{ t.subject }}</h2>
                        <div class="card-title-note">
                            raised by {{ t.raisedByName }} · {{ when(t.createdAt) }}
                            @if (t.aboutLabel) { · about {{ t.aboutLabel }} }
                        </div>
                    </div>
                    <div class="inline" style="gap: 8px">
                        @if (t.priority === 'high') { <span class="chip bad">High priority</span> }
                        <span class="chip" [class.warn]="t.status === 'open' || t.status === 'awaiting_student'" [class.accent]="t.status === 'in_progress'" [class.ok]="t.status === 'resolved'">{{ statusLabel(t.status) }}</span>
                    </div>
                </div>
                <div class="card-body">
                    @if (t.actionTaken) {
                        <div class="notice accent" style="margin-bottom: 14px">
                            The platform has taken action on this account. That is all we can share about it.
                        </div>
                    }
                    @if (canResolve()) {
                        <div class="inline" style="gap: 8px; margin-bottom: 14px; flex-wrap: wrap">
                            <span class="tiny muted">Status</span>
                            <button type="button" class="btn sm" [class.ghost]="t.status !== 'open'" [disabled]="t.status === 'open' || busy()" (click)="setStatus('open')">Open</button>
                            <button type="button" class="btn sm" [class.ghost]="t.status !== 'in_progress'" [disabled]="t.status === 'in_progress' || busy()" (click)="setStatus('in_progress')">In progress</button>
                            @if (t.status !== 'awaiting_student' && t.status !== 'resolved') {
                                <button type="button" class="btn sm" [disabled]="busy()" (click)="setStatus('resolved')">
                                    <app-icon name="checkcircle"></app-icon>Close and ask {{ t.raisedByName.split(' ')[0] }} to confirm
                                </button>
                            }
                        </div>
                    }
                    <div class="thread">
                        @for (m of t.messages; track m.id) {
                            <div class="thread-msg" [class.mine]="m.authorUserId === me()?.id">
                                <div class="thread-who">{{ m.authorName }} <span class="tiny muted">{{ roleLabel(m.authorRole) }} · {{ when(m.createdAt) }}</span></div>
                                <div class="thread-body">{{ m.body }}</div>
                            </div>
                        }
                    </div>
                    @if (canConfirm() && t.status === 'awaiting_student') {
                        <div class="notice accent" style="margin: 14px 0">
                            <div style="font-weight: 600; margin-bottom: 4px">{{ t.closedByName || 'The team' }} marked this solved. Is it?</div>
                            <div class="tiny" style="margin-bottom: 10px">Confirm and the request closes for good. Send it back and it returns to whoever was answering it.</div>
                            <div class="inline" style="gap: 8px; flex-wrap: wrap">
                                <button type="button" class="btn sm" [disabled]="busy()" (click)="confirmSolved()">
                                    <app-icon name="checkcircle"></app-icon>Yes, it is solved
                                </button>
                                <button type="button" class="btn sm ghost" [disabled]="busy()" (click)="sendBack()">
                                    <app-icon name="close"></app-icon>No, still a problem
                                </button>
                            </div>
                        </div>
                    }
                    @if (t.status !== 'resolved') {
                        <div class="field" style="margin-top: 14px">
                            <label class="label" for="treply">Reply</label>
                            <textarea id="treply" class="textarea" [(ngModel)]="replyText" name="treply" rows="3" placeholder="Add what you know, or answer the question."></textarea>
                        </div>
                        @if (replyError()) { <div class="notice bad" style="margin-bottom: 12px">{{ replyError() }}</div> }
                        <button type="button" class="btn" [disabled]="busy()" (click)="sendReply()">{{ busy() ? 'Sending...' : 'Send reply' }}</button>
                    } @else {
                        <div class="notice ok" style="margin-top: 12px">This request is resolved{{ t.resolvedBy ? ' by ' + t.resolvedBy : '' }}. Raise a new one if it is still a problem.</div>
                    }

                    <div class="rule-line" aria-hidden="true"></div>
                    <ul class="event-log">
                        @for (e of t.events; track e.id) {
                            <li><span class="tiny muted">{{ when(e.at) }}</span> · <strong>{{ e.actorName }}</strong> {{ eventText(e.action, e.note) }}</li>
                        }
                    </ul>
                </div>
            </div>
            }
        } @else {
            @if (isAdmin() || isTpo()) {
                <div class="card" style="margin-bottom: 14px">
                    <div class="card-body">
                        <div class="inline" style="gap: 8px; flex-wrap: wrap">
                            <button type="button" class="btn sm" [class.ghost]="filterStatus() !== ''" (click)="setFilter('')">All {{ total() }}</button>
                            @for (s of statuses(); track s) {
                                <button type="button" class="btn sm" [class.ghost]="filterStatus() !== s" (click)="setFilter(s)">{{ statusLabel(s) }} {{ counts()[s] || 0 }}</button>
                            }
                            <span class="spacer"></span>
                            @if (isAdmin()) {
                                <select class="select" style="max-width: 220px" [ngModel]="filterCategory()" (ngModelChange)="setCategory($event)" name="fcat">
                                    <option value="">Every category</option>
                                    @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.label }}</option> }
                                </select>
                                <select class="select" style="max-width: 220px" [ngModel]="filterTenant()" (ngModelChange)="setTenant($event)" name="ften">
                                    <option value="">Every college</option>
                                    @for (c of lookups().colleges; track c.id) { <option [value]="c.id">{{ c.name }}</option> }
                                </select>
                            }
                        </div>
                    </div>
                </div>
            }

            <div class="card">
                <div class="card-body flush">
                    <div class="table-wrap">
                        <table class="table table--tickets">
                            <colgroup><col style="width: 44%"><col style="width: 20%"><col style="width: 18%"><col style="width: 18%"></colgroup>
                            <thead><tr><th>Request</th><th>Category</th><th>Raised</th><th>Status</th></tr></thead>
                            <tbody>
                                @for (t of tickets(); track t.id) {
                                    <tr class="row-click" (click)="openTicket(t.id)">
                                        <td>
                                            <div class="cell-strong">
                                                @if (t.priority === 'high') { <span class="chip bad" style="margin-right: 6px">High</span> }
                                                {{ t.subject }}
                                            </div>
                                            <div class="cell-sub">{{ t.raisedByName }}@if (t.aboutLabel) { · {{ t.aboutLabel }} }@if (isAdmin() && t.tenantName !== t.aboutLabel) { · {{ t.tenantName }} }</div>
                                        </td>
                                        <td>{{ t.categoryLabel }}</td>
                                        <td>{{ when(t.updatedAt) }}</td>
                                        <td><span class="chip" [class.warn]="t.status === 'open' || t.status === 'awaiting_student'" [class.accent]="t.status === 'in_progress'" [class.ok]="t.status === 'resolved'">{{ statusLabel(t.status) }}</span></td>
                                    </tr>
                                } @empty {
                                    <tr><td colspan="4">@if (loading()) { <app-skeleton kind="rows" [count]="4" /> } @else { <div class="empty empty-state"><app-icon name="help"></app-icon><div class="cell-strong">No requests yet</div><div class="tiny muted">Anything you raise with your placement cell or the platform appears here, with the reply on it.</div></div> }</td></tr>
                                }
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        }
    `,
})
export class SupportComponent implements OnInit {
    private readonly api = inject(ApiService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    readonly auth = inject(AuthService);

    readonly mode = signal<'list' | 'new' | 'detail'>('list');
    readonly tickets = signal<Ticket[]>([]);
    readonly open = signal<Ticket | null>(null);
    readonly canResolve = signal(false);
    readonly canConfirm = signal(false);
    readonly categories = signal<TicketCategory[]>([]);
    readonly statuses = signal<string[]>(['open', 'in_progress', 'resolved']);
    readonly counts = signal<Record<string, number>>({});
    readonly lookups = signal<TicketLookups>({ colleges: [], recruiters: [], mentors: [], jobs: [], applications: [] });
    readonly loading = signal(true);
    readonly saving = signal(false);
    readonly busy = signal(false);
    readonly error = signal('');
    readonly newError = signal('');
    readonly replyError = signal('');
    readonly notice = signal('');
    readonly filterStatus = signal('');
    readonly filterCategory = signal('');
    readonly filterTenant = signal('');

    draft = { category: '', subject: '', detail: '', aboutId: '' };
    /** The chosen category as a signal, so the linked-record picker follows it. */
    readonly draftCategory = signal('');
    replyText = '';

    readonly me = computed(() => this.auth.user());
    readonly isAdmin = computed(() => this.auth.user()?.role === 'super_admin');
    readonly isTpo = computed(() => this.auth.user()?.role === 'tpo');
    readonly total = computed(() => this.tickets().length);
    readonly scopeLine = computed(() => {
        if (this.isAdmin()) return 'Every request from students, colleges, recruiters and mentors, with what the platform did about each.';
        if (this.isTpo()) return 'Requests your students raised about this college. The platform sees the same thread.';
        return 'Raise a problem with your account, a drive, a payment, or a person. You can follow the reply here.';
    });
    readonly aboutLabel = computed(() => {
        const c = this.categories().find((x) => x.id === this.draftCategory());
        const map: Record<string, string> = { college: 'Which college', recruiter: 'Which recruiter', mentor: 'Which mentor', job: 'Which job', payment: 'Which payment' };
        return map[c?.about || 'none'] || 'Linked record';
    });
    readonly aboutOptions = computed(() => {
        const c = this.categories().find((x) => x.id === this.draftCategory());
        const l = this.lookups();
        if (!c) return [];
        if (c.about === 'college') return l.colleges.map((x) => ({ id: x.id, label: x.name }));
        if (c.about === 'recruiter') return l.recruiters;
        if (c.about === 'mentor') return l.mentors;
        if (c.about === 'job') return l.jobs;
        if (c.about === 'payment') return [];
        return [];
    });

    ngOnInit(): void {
        this.loadLookups();
        this.load();
        this.route.queryParamMap.subscribe((q) => {
            const id = q.get('ticket');
            if (id) this.openTicket(id, false);
            else if (this.mode() === 'detail') this.mode.set('list');
        });
    }

    private loadLookups(): void {
        this.api.ticketLookups().subscribe({ next: (res) => this.lookups.set(res), error: () => undefined });
    }

    load(): void {
        this.loading.set(true);
        this.api.tickets({ status: this.filterStatus(), category: this.filterCategory(), tenantId: this.filterTenant() }).subscribe({
            next: (res) => {
                this.loading.set(false);
                this.tickets.set(res.tickets);
                this.categories.set(res.categories);
                this.statuses.set(res.statuses);
                this.counts.set(res.counts || {});
            },
            error: (err) => { this.loading.set(false); this.error.set(errorText(err)); },
        });
    }

    setFilter(status: string): void { this.filterStatus.set(status); this.load(); }
    setCategory(category: string): void { this.filterCategory.set(category); this.load(); }
    setTenant(tenantId: string): void { this.filterTenant.set(tenantId); this.load(); }

    startNew(): void {
        this.mode.set('new');
        this.newError.set('');
        this.draft = { category: '', subject: '', detail: '', aboutId: '' };
        this.draftCategory.set('');
        void this.router.navigate([], { queryParams: {} });
    }

    cancelNew(): void { this.mode.set('list'); this.newError.set(''); }

    onCategory(id: string): void {
        // The linked record follows the category: a recruiter complaint points at a
        // recruiter, a college request at the college.
        this.draft.category = id;
        this.draftCategory.set(id);
        this.draft.aboutId = '';
        const c = this.categories().find((x) => x.id === id);
        if (c?.about === 'college' && this.lookups().colleges.length === 1) this.draft.aboutId = this.lookups().colleges[0].id;
    }

    submit(): void {
        const d = this.draft;
        if (!d.category) { this.newError.set('Pick what the request is about.'); return; }
        if (d.subject.trim().length < 4) { this.newError.set('Give it a short subject.'); return; }
        if (d.detail.trim().length < 10) { this.newError.set('Describe the problem in a line or two.'); return; }
        const cat = this.categories().find((c) => c.id === d.category);
        this.saving.set(true);
        this.newError.set('');
        this.api.createTicket({
            category: d.category, subject: d.subject.trim(), detail: d.detail.trim(),
            aboutType: cat?.about || 'none', aboutId: d.aboutId || '',
        }).subscribe({
            next: (res) => {
                this.saving.set(false);
                this.mode.set('list');
                this.notice.set('Request raised. You will get a reply here.');
                setTimeout(() => this.notice.set(''), 4000);
                this.load();
                if (res?.ticket?.id) this.openTicket(res.ticket.id);
            },
            error: (err) => { this.saving.set(false); this.newError.set(errorText(err)); },
        });
    }

    openTicket(id: string, syncUrl = true): void {
        this.error.set('');
        this.api.ticket(id).subscribe({
            next: (res) => {
                this.open.set(res.ticket);
                this.canResolve.set(Boolean(res.canResolve));
                this.canConfirm.set(Boolean(res.canConfirm));
                this.mode.set('detail');
                this.replyText = '';
                if (syncUrl) void this.router.navigate([], { queryParams: { ticket: id } });
            },
            error: (err) => { this.error.set(errorText(err)); this.mode.set('list'); },
        });
    }

    back(): void {
        this.mode.set('list');
        this.open.set(null);
        void this.router.navigate([], { queryParams: {} });
        this.load();
    }

    sendReply(): void {
        const t = this.open();
        if (!t) return;
        if (this.replyText.trim().length < 2) { this.replyError.set('Write a reply first.'); return; }
        this.busy.set(true);
        this.replyError.set('');
        this.api.replyTicket(t.id, this.replyText.trim()).subscribe({
            next: (res) => { this.busy.set(false); this.open.set(res.ticket); this.replyText = ''; },
            error: (err) => { this.busy.set(false); this.replyError.set(errorText(err)); },
        });
    }

    setStatus(status: string): void {
        const t = this.open();
        if (!t) return;
        this.busy.set(true);
        this.api.setTicketStatus(t.id, status).subscribe({
            next: (res) => { this.busy.set(false); this.open.set(res.ticket); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }

    statusLabel(status: string): string {
        if (status === 'in_progress') return 'In progress';
        if (status === 'awaiting_student') return 'Waiting for student';
        if (status === 'resolved') return 'Resolved';
        return 'Open';
    }

    /** The raiser's yes: the ticket closes for good. */
    confirmSolved(): void {
        const t = this.open();
        if (!t) return;
        this.busy.set(true);
        this.api.confirmTicket(t.id).subscribe({
            next: (res) => { this.busy.set(false); this.open.set(res.ticket); this.notice.set('Confirmed. This request is closed.'); setTimeout(() => this.notice.set(''), 4000); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }

    /** The raiser's no: it goes back to whoever was answering it. */
    sendBack(): void {
        const t = this.open();
        if (!t) return;
        this.busy.set(true);
        this.api.reopenTicket(t.id, this.replyText.trim()).subscribe({
            next: (res) => { this.busy.set(false); this.open.set(res.ticket); this.replyText = ''; this.notice.set('Sent back. Whoever was answering it has it again.'); setTimeout(() => this.notice.set(''), 4000); },
            error: (err) => { this.busy.set(false); this.error.set(errorText(err)); },
        });
    }

    roleLabel(role: string): string {
        return role === 'super_admin' ? 'Platform' : role === 'tpo' ? 'Placement cell' : role === 'student' ? 'Student' : role === 'recruiter' ? 'Recruiter' : role === 'mentor' ? 'Mentor' : role;
    }

    eventText(action: string, note: string): string {
        if (action === 'created') return `raised it${note ? ` (${note})` : ''}`;
        if (action === 'replied') return 'replied';
        if (action === 'status') return `changed the status: ${note}`;
        if (action === 'confirmed') return 'confirmed it is solved';
        if (action === 'reopened') return 'sent it back as not solved';
        return action;
    }

    when(value: string): string {
        if (!value) return '';
        const d = new Date(value);
        return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    }
}
