import { Component, Input } from '@angular/core';
import { Application } from './models';
import { AvatarComponent } from './avatar.component';

/** The full candidate record, shared by the navbar stage drawer and the pipeline cards. */
@Component({
    selector: 'app-candidate-record',
    imports: [AvatarComponent],
    template: `
        <div class="stage-detail-head">
            <app-avatar [name]="app.student?.name || ''" [photo]="app.student?.photoUrl" [size]="34" radius="11px" />
            <div>
                <div class="who">{{ app.student?.name }}</div>
                <div class="role">{{ app.student?.rollNo }} · {{ app.student?.branch }} · CGPA {{ app.student?.cgpa }}</div>
            </div>
        </div>
        <div class="kv">
            <div><span>Email</span><strong>{{ app.student?.email }}</strong></div>
            <div><span>Company</span><strong>{{ app.company?.name }}</strong></div>
            <div><span>Role</span><strong>{{ app.drive?.roleTitle }} · {{ app.drive?.ctc }} LPA</strong></div>
            <div><span>Stage</span><strong>{{ app.stageLabel }}</strong></div>
            <div><span>Applied</span><strong>{{ app.appliedAt.slice(0, 10) }}</strong></div>
            <div><span>Resume</span><strong>{{ app.student?.resume?.filename || 'Not uploaded' }}</strong></div>
            <div><span>General aptitude</span><strong>{{ app.student?.generalAptitude != null ? app.student?.generalAptitude + '/100' : 'Not taken' }}</strong></div>
        </div>
        @if (app.drive && app.drive.aptitudeRequired === false) {
            <div class="stage-detail-block">
                <div class="rail-title">Portfolio and skill test</div>
                <div class="tiny">Portfolio: {{ app.student?.portfolioUrl || 'not added yet' }}</div>
                <div class="tiny muted">{{ app.drive.category }} drive: no aptitude gate, so the portfolio and the skill-test scores below carry the weight.</div>
            </div>
        }
        <div class="stage-detail-block">
            <div class="rail-title">Verified skills</div>
            <div class="chips">
                @for (skill of app.verifiedSkills; track skill.skillId) {
                    <span class="chip ok">{{ skill.name }}{{ skill.score ? ' · ' + skill.score : '' }}</span>
                }
                @if (!app.verifiedSkills.length) { <span class="tiny muted">No verified badges yet</span> }
            </div>
        </div>
        @if (app.aptitude; as gate) {
            <div class="stage-detail-block">
                <div class="rail-title">Aptitude test</div>
                <div class="tiny">
                    {{ gate.skillName }} · pass mark {{ gate.passMark }}% · attempts {{ gate.attempts }}/{{ gate.maxAttempts }} · best {{ gate.bestScore }}%
                </div>
                <div class="tiny" [class.muted]="gate.passed">
                    {{ gate.passed ? 'Passed on ' + (gate.passedAt?.slice(0, 10)) : (gate.attempted ? 'Attempted, not passed yet. The candidate cannot leave the aptitude stage.' : 'Not attempted yet. The candidate cannot leave the aptitude stage.') }}
                </div>
            </div>
        }
        <div class="stage-detail-block">
            <div class="rail-title">Rounds</div>
            @for (round of app.rounds; track round.id) {
                <div class="tiny">{{ round.stageName }} · {{ round.scheduledAt.slice(0, 16).replace('T', ' ') }} · {{ round.interviewerName }} · {{ round.result }}</div>
            }
            @if (!app.rounds.length) { <span class="tiny muted">No round scheduled</span> }
        </div>
        <div class="stage-detail-block">
            <div class="rail-title">Stage history</div>
            @for (h of app.stageHistory; track h.at) {
                <div class="tiny">{{ h.at.slice(0, 10) }} · {{ h.from ? h.from + ' to ' : '' }}{{ h.to }} · {{ h.by }}</div>
            }
        </div>
    `,
})
export class CandidateRecordComponent {
    @Input({ required: true }) app!: Application;
}
