// A small in-app assistant: it answers questions from this app's own data, with no
// outside API key. Every answer is computed from the same rows the pages show, so it
// can never invent a number. Anything it does not understand gets the things it can do.
import { db, findStudent, findDrive, findCompany, findUser, findTenant, findApplication } from './store.js';
import { STAGE_LABELS } from './engines.js';

const STAGE_WORDS = {
    applied: 'applied', shortlisted: 'shortlisted', aptitude: 'aptitude', technical: 'technical',
    hr: 'hr', offer_extended: 'offer', offer_accepted: 'accepted', rejected: 'rejected',
};

const CHIPS = [
    'How many students are placed?',
    'Which drives are open?',
    'How many applications this cycle?',
    'Highest package',
];

const n = (value) => Number(value || 0).toLocaleString('en-IN');

/** The students a user may see. */
function studentsFor(user, tenantId) {
    return db.students.filter((s) => (user.role === 'super_admin' ? true : s.tenantId === tenantId));
}

function applicationsFor(user, tenantId) {
    if (user.role === 'tpo') return db.applications.filter((a) => a.tenantId === tenantId);
    if (user.role === 'recruiter') {
        const mine = new Set(db.drives.filter((d) => d.createdBy === user.id || (user.companyId && d.companyId === user.companyId)).map((d) => d.id));
        return db.applications.filter((a) => mine.has(a.driveId));
    }
    return db.applications.filter((a) => a.studentId === (db.students.find((s) => s.userId === user.id)?.id));
}

function drivesFor(user, tenantId) {
    if (user.role === 'tpo') return db.drives.filter((d) => d.tenantId === tenantId);
    if (user.role === 'recruiter') return db.drives.filter((d) => d.createdBy === user.id || (user.companyId && d.companyId === user.companyId));
    if (user.role === 'student') return db.drives.filter((d) => d.tenantId === tenantId && d.status === 'open');
    return db.drives;
}

const label = (stage) => STAGE_LABELS[stage] || stage;

export function answerQuestion(question, { user, tenantId }) {
    const q = String(question || '').toLowerCase().trim();
    if (!q) return { answer: 'Kuch pooch lo — students, drives, applications ya package ke baare me.', chips: CHIPS };

    const students = studentsFor(user, tenantId);
    const apps = applicationsFor(user, tenantId);
    const drives = drivesFor(user, tenantId);

    // A named student first: "Ishita ka cgpa", "aarav mehta"
    const named = students.find((s) => {
        const name = String(findUser(s.userId)?.name || '').toLowerCase();
        return name && name.split(/\s+/).some((part) => part.length > 2 && q.includes(part));
    });
    if (named && /cgpa|backlog|branch|resume|application|profile|kaha|kaun|batao|status/.test(q)) {
        const name = findUser(named.userId)?.name || 'That student';
        const mine = db.applications.filter((a) => a.studentId === named.id);
        const parts = [
            `${name}: ${named.branch}, CGPA ${named.cgpa}${named.backlogs ? `, ${named.backlogs} backlog(s)` : ', no backlogs'}.`,
            `CGPA is ${named.cgpaStatus}. Resume: ${named.resume ? 'uploaded' : 'not uploaded'}.`,
            mine.length
                ? `Applications (${mine.length}): ` + mine.map((a) => `${findDrive(a.driveId)?.roleTitle || 'a drive'} — ${label(a.currentStage)}`).join('; ') + '.'
                : 'No applications yet.',
        ];
        return { answer: parts.join(' '), chips: CHIPS };
    }

    // Packages
    if (/package|ctc|lpa|salary/.test(q)) {
        const offers = apps.filter((a) => a.offer?.ctc);
        if (!offers.length) return { answer: 'Abhi tak koi offer package record nahi hua.', chips: CHIPS };
        const values = offers.map((a) => Number(a.offer.ctc));
        const best = Math.max(...values);
        const avg = values.reduce((x, y) => x + y, 0) / values.length;
        const who = offers.find((a) => Number(a.offer.ctc) === best);
        const name = findUser(db.students.find((s) => s.id === who.studentId)?.userId)?.name || 'a candidate';
        return {
            answer: `Highest package ${best} LPA (${name}). Average ${avg.toFixed(1)} LPA across ${offers.length} offer${offers.length === 1 ? '' : 's'}.`,
            chips: CHIPS,
        };
    }

    // Placed / offers
    if (/placed|offer/.test(q)) {
        const accepted = apps.filter((a) => a.currentStage === 'offer_accepted').length;
        const extended = apps.filter((a) => a.currentStage === 'offer_extended').length;
        const total = students.length;
        const rate = total ? Math.round((accepted / total) * 100) : 0;
        return {
            answer: `${accepted} of ${total} students have accepted an offer (${rate}% placement rate). ${extended} more offer${extended === 1 ? ' is' : 's are'} still pending a reply.`,
            chips: CHIPS,
        };
    }

    // Drives
    if (/drive|company|companies|opening|hiring/.test(q)) {
        const open = drives.filter((d) => d.status === 'open');
        if (!open.length) return { answer: 'Abhi koi drive open nahi hai.', chips: CHIPS };
        const lines = open.slice(0, 5).map((d) => {
            const company = findCompany(d.companyId)?.name || 'a company';
            const count = db.applications.filter((a) => a.driveId === d.id).length;
            return `${d.roleTitle} at ${company} — ${d.ctc} LPA, ${count} application${count === 1 ? '' : 's'}, closes ${String(d.deadline).slice(0, 10)}`;
        });
        return {
            answer: `${open.length} drive${open.length === 1 ? '' : 's'} open right now. ` + lines.join('. ') + (open.length > 5 ? `. Plus ${open.length - 5} more.` : '.'),
            chips: CHIPS,
        };
    }

    // A stage question: "how many rejected", "shortlisted kitne"
    const stageKey = Object.keys(STAGE_WORDS).find((s) => q.includes(STAGE_WORDS[s]));
    if (stageKey) {
        const rows = apps.filter((a) => a.currentStage === stageKey);
        return { answer: `${rows.length} application${rows.length === 1 ? ' is' : 's are'} at ${label(stageKey)} right now.`, chips: CHIPS };
    }

    // Applications / students counts
    if (/application|apply|applied/.test(q)) {
        const today = new Date().toISOString().slice(0, 10);
        const todayCount = apps.filter((a) => String(a.appliedAt).slice(0, 10) === today).length;
        return { answer: `${apps.length} application${apps.length === 1 ? '' : 's'} in total, ${todayCount} today, across ${drives.length} drive${drives.length === 1 ? '' : 's'}.`, chips: CHIPS };
    }
    if (/student|candidate|kitne|how many/.test(q)) {
        const branches = [...new Set(students.map((s) => s.branch))].filter(Boolean);
        return {
            answer: `${students.length} student${students.length === 1 ? '' : 's'} opted in${branches.length ? ` across ${branches.length} branches (${branches.join(', ')})` : ''}. ${students.filter((s) => s.cgpaStatus === 'pending').length} CGPA verification pending.`,
            chips: CHIPS,
        };
    }

    // Unverified queue
    if (/verif|pending|approval/.test(q)) {
        const pending = students.filter((s) => s.cgpaStatus === 'pending').length;
        const recruiters = db.recruiterLinks.filter((l) => l.tenantId === tenantId && l.status === 'pending').length;
        return { answer: `${pending} CGPA verification${pending === 1 ? ' is' : 's are'} waiting, and ${recruiters} recruiter request${recruiters === 1 ? '' : 's'} to approve.`, chips: CHIPS };
    }

    return {
        answer: 'Main in cheezon me madad kar sakta hoon: students ki ginti, drives, applications, offers, packages, aur kisi ek student ka profile. Naam le kar bhi pooch sakte ho, jaise "Ishita ka CGPA".',
        chips: CHIPS,
    };
}
