// Domain engines: eligibility, readiness, pipeline state machine, analytics.
import { db, findSkill, findCompany, findDrive, findStudent, findUser } from './store.js';

export const STAGES = ['applied', 'shortlisted', 'aptitude', 'technical', 'hr', 'offer_extended', 'offer_accepted'];
export const STAGE_LABELS = {
  applied: 'Applied', shortlisted: 'Shortlisted', aptitude: 'Aptitude / Tech Test',
  technical: 'Technical Interview', hr: 'HR Round', offer_extended: 'Offer Extended',
  offer_accepted: 'Offer Accepted', rejected: 'Rejected',
};

export const NEXT_STAGES = {
  applied: ['shortlisted', 'rejected'],
  shortlisted: ['aptitude', 'technical', 'rejected'],
  aptitude: ['technical', 'rejected'],
  technical: ['hr', 'rejected'],
  hr: ['offer_extended', 'rejected'],
  offer_extended: ['offer_accepted', 'rejected'],
  offer_accepted: [],
  rejected: [],
};

export const canTransition = (from, to) => (NEXT_STAGES[from] || []).includes(to);

// ------------------------------------------------------------------ categories
// The categories a drive can carry. Aptitude is compulsory in the first five:
// the recruiter's toggle is on and cannot be switched off for them.
export const DRIVE_CATEGORIES = [
  'IT', 'Software', 'Core Engineering', 'Finance', 'Sales / Operations',
  'Design', 'Video Editing', 'Content Writing', 'Pure Coding / Hackathon',
];
export const APTITUDE_COMPULSORY_CATEGORIES = ['IT', 'Software', 'Core Engineering', 'Finance', 'Sales / Operations'];
export const aptitudeIsCompulsory = (category) => APTITUDE_COMPULSORY_CATEGORIES.includes(category);
/** A drive tests aptitude when its category says so, or when the recruiter left it on. */
export const driveNeedsAptitude = (drive) => aptitudeIsCompulsory(drive?.category) || drive?.requiresAptitude !== false;

// ------------------------------------------------------------------ readiness
export function readiness(student, skills) {
  const verified = skills.filter((s) => s.badgeStatus === 'verified');
  const coverage = Math.min(1, verified.length / 5);
  const scored = verified.filter((s) => typeof s.score === 'number');
  const avgScore = scored.length ? scored.reduce((a, s) => a + s.score, 0) / scored.length : 0;
  const fields = [student.resumeUrl, student.headline, student.phone, student.profileVerified ? 'y' : ''];
  const completeness = fields.filter(Boolean).length / fields.length;
  const score = Math.round(coverage * 55 + (avgScore / 100) * 30 + completeness * 15);
  return {
    score: Math.min(100, score),
    verifiedSkills: verified.length,
    avgAssessment: Math.round(avgScore),
    profileCompleteness: Math.round(completeness * 100),
    band: score >= 75 ? 'Strong' : score >= 50 ? 'Developing' : 'Needs work',
  };
}

// ------------------------------------------------------------------ eligibility
export function evaluateEligibility(student, drive, tenant, studentSkills, applications) {
  const checks = [];
  const push = (label, pass, detail) => checks.push({ label, pass, detail });
  const skillsForStudent = studentSkills.filter((s) => s.studentId === student.id);
  const alreadyApplied = applications.some((a) => a.driveId === drive.id && a.studentId === student.id);

  push('Drive is open', drive.status === 'open', drive.status === 'open' ? 'Accepting applications' : `Drive is ${drive.status}`);
  const deadlinePassed = new Date(drive.deadline).getTime() < Date.now();
  push('Before deadline', !deadlinePassed, deadlinePassed ? 'Deadline has passed' : `Closes ${drive.deadline.slice(0, 10)}`);
  // An unapproved CGPA is only a claim, so it cannot satisfy a drive's minimum.
  const cgpaState = student.cgpaStatus || 'not_submitted';
  push('CGPA approved', cgpaState === 'approved',
    cgpaState === 'approved' ? `CGPA ${student.cgpa} approved by the placement cell`
      : cgpaState === 'pending' ? `CGPA ${student.cgpa} is waiting for placement-cell approval`
        : cgpaState === 'rejected' ? `CGPA ${student.cgpa} was rejected: submit it again`
          : 'CGPA not submitted yet');
  push('Minimum CGPA', cgpaState === 'approved' && student.cgpa >= drive.minCgpa,
    cgpaState === 'approved' ? `Your CGPA ${student.cgpa} / required ${drive.minCgpa}`
      : `Needs an approved CGPA of at least ${drive.minCgpa}`);
  push('Backlog limit', student.backlogs <= drive.maxBacklogs, `${student.backlogs} active / allowed ${drive.maxBacklogs}`);
  push('Allowed branch', drive.allowedBranches.includes(student.branch), `${student.branch} / drive allows ${drive.allowedBranches.join(', ')}`);
  push('Graduation year', student.gradYear === drive.gradYear, `${student.gradYear} batch / drive for ${drive.gradYear}`);
  // The company's own cutoff on the site's general aptitude test. Blank means no cutoff.
  const cutoff = typeof drive.minAptitude === 'number' ? drive.minAptitude : null;
  if (cutoff !== null) {
    const own = student.generalAptitude?.score ?? null;
    push('General aptitude', own !== null && own >= cutoff, own !== null
      ? `Your score ${own} / required ${cutoff}`
      : `Test not taken yet / required ${cutoff}`);
  }

  for (const req of drive.requiredSkills) {
    const row = skillsForStudent.find((s) => s.skillId === req.skillId && s.badgeStatus === 'verified');
    const name = findSkill(req.skillId)?.name || req.skillId;
    const min = req.minScore || 0;
    push(`${name} verified`, !!row && (row.score ?? 100) >= min, row ? `Score ${row.score ?? 'n/a'} / required ${min}` : `No verified ${name} badge`);
  }

  push('Not already applied', !alreadyApplied, alreadyApplied ? 'You already applied to this drive' : 'No earlier application');

  // Offer policy from the tenant settings.
  const accepted = applications.filter((a) => a.studentId === student.id && a.currentStage === 'offer_accepted' && a.offer);
  const maxOffers = tenant.settings.maxOffersPerStudent;
  if (accepted.length) {
    const best = Math.max(...accepted.map((a) => a.offer.ctc));
    const dreamUpgrade = tenant.settings.allowDreamOfferUpgrade && drive.ctc >= best * 1.5;
    const withinPolicy = accepted.length < maxOffers || dreamUpgrade;
    push('Offer policy', withinPolicy, dreamUpgrade
      ? `Dream offer upgrade: ${drive.ctc} LPA is 1.5x your current ${best} LPA`
      : `You already hold ${accepted.length} of ${maxOffers} allowed offers`);

    // The college's CTC floor: a student who has accepted an offer cannot take a
    // drive below it. The refusal names the offer held, this drive's CTC and the floor.
    const floor = Number(tenant.settings.offerCtcFloor ?? 6);
    const held = accepted.reduce((top, row) => (row.offer.ctc > top.offer.ctc ? row : top), accepted[0]);
    const heldDrive = findDrive(held.driveId);
    const heldCompany = heldDrive ? findCompany(heldDrive.companyId) : null;
    const clearsFloor = drive.ctc >= floor;
    push('Offer CTC floor', clearsFloor, clearsFloor
      ? `${drive.ctc} LPA clears the ${floor} LPA floor`
      : `You hold an accepted offer of ${held.offer.ctc} LPA for ${heldDrive ? heldDrive.roleTitle : 'a role'}${heldCompany ? ` at ${heldCompany.name}` : ''}. This drive pays ${drive.ctc} LPA, below your college's ${floor} LPA floor for students who already have an offer.`);
  } else {
    push('Offer policy', true, `${maxOffers} offer${maxOffers > 1 ? 's' : ''} allowed per student`);
  }

  return { eligible: checks.every((c) => c.pass), checks, reasons: checks.filter((c) => !c.pass).map((c) => c.detail) };
}

// ------------------------------------------------------------------ analytics
const csvCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csvRows = (rows) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n');

/** The academic year the report covers, as Indian colleges write it: June to May. */
function academicYearOf(date = new Date()) {
  const y = date.getFullYear();
  const start = date.getMonth() >= 5 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/**
 * The accreditation report (NAAC / NIRF paperwork): one CSV, sections separated by
 * a blank line, every number computed from this college's students, drives and
 * applications. "Eligible" means the student passes every check for at least one
 * open drive, so it is a measured number rather than a headcount.
 */
export function naacReport(tenantId) {
  const tenant = db.tenants.find((t) => t.id === tenantId) || { name: 'College', settings: {} };
  const students = db.students.filter((s) => s.tenantId === tenantId);
  const drives = db.drives.filter((d) => d.tenantId === tenantId);
  const apps = db.applications.filter((a) => a.tenantId === tenantId);
  const accepted = apps.filter((a) => a.currentStage === 'offer_accepted' && a.offer);
  const placedIds = new Set(accepted.map((a) => a.studentId));
  const openDrives = drives.filter((d) => d.status === 'open');

  const eligibleIds = new Set();
  for (const student of students) {
    const skills = db.studentSkills.filter((s) => s.studentId === student.id);
    const mine = apps.filter((a) => a.studentId === student.id);
    for (const drive of openDrives) {
      if (evaluateEligibility(student, drive, tenant, skills, mine).eligible) { eligibleIds.add(student.id); break; }
    }
  }

  const branches = [...new Set(students.map((s) => s.branch))].sort();
  const branchRows = branches.map((branch) => {
    const inBranch = students.filter((s) => s.branch === branch);
    const eligible = inBranch.filter((s) => eligibleIds.has(s.id)).length;
    const placed = inBranch.filter((s) => placedIds.has(s.id)).length;
    return { branch, students: inBranch.length, eligible, placed, rate: eligible ? Math.round((placed / eligible) * 100) : 0 };
  });

  const bands = [
    { label: 'Below 6 LPA', min: 0, max: 6 },
    { label: '6 to 10 LPA', min: 6, max: 10 },
    { label: '10 to 15 LPA', min: 10, max: 15 },
    { label: '15 LPA and above', min: 15, max: Infinity },
  ];
  const bandRows = bands.map((band) => ({
    label: band.label,
    offers: accepted.filter((a) => a.offer.ctc >= band.min && a.offer.ctc < band.max).length,
  }));

  const ctcRows = branches.map((branch) => {
    const ids = new Set(students.filter((s) => s.branch === branch).map((s) => s.id));
    const ctcs = accepted.filter((a) => ids.has(a.studentId)).map((a) => a.offer.ctc);
    const avg = ctcs.length ? Math.round((ctcs.reduce((sum, n) => sum + n, 0) / ctcs.length) * 100) / 100 : 0;
    return { branch, offers: ctcs.length, average: avg, highest: ctcs.length ? Math.max(...ctcs) : 0 };
  });

  const categories = [...new Set(drives.map((d) => d.category || 'Uncategorised'))].sort();
  const categoryRows = categories.map((category) => {
    const inCategory = drives.filter((d) => (d.category || 'Uncategorised') === category);
    const ids = new Set(inCategory.map((d) => d.id));
    return { category, drives: inCategory.length, applications: apps.filter((a) => ids.has(a.driveId)).length };
  });

  const verified = students.filter((s) => s.cgpaStatus === 'approved').length;
  const pending = students.filter((s) => s.cgpaStatus === 'pending').length;
  const notSubmitted = students.length - verified - pending;

  const year = academicYearOf();
  const generated = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const totalPlaced = students.filter((s) => placedIds.has(s.id)).length;
  const totalEligible = eligibleIds.size;
  const allCtcs = accepted.map((a) => a.offer.ctc);

  const sections = [
    [
      [tenant.name],
      ['Accreditation report: placements (NAAC / NIRF)'],
      ['Academic year', year],
      ['Generated (UTC)', generated],
      ['Offers accepted', accepted.length],
      ['Students placed', totalPlaced],
      ['Students eligible (at least one open drive)', totalEligible],
      ['Placement rate of eligible students', totalEligible ? `${Math.round((totalPlaced / totalEligible) * 100)}%` : 'n/a'],
      ['Average CTC (LPA)', allCtcs.length ? Math.round((allCtcs.reduce((a, b) => a + b, 0) / allCtcs.length) * 100) / 100 : 0],
      ['Highest CTC (LPA)', allCtcs.length ? Math.max(...allCtcs) : 0],
    ],
    [
      ['SECTION 1: BRANCH-WISE PLACEMENT'],
      ['Branch', 'Students', 'Eligible', 'Placed', 'Placement % of eligible'],
      ...branchRows.map((r) => [r.branch, r.students, r.eligible, r.placed, `${r.rate}%`]),
      ['Total', students.length, totalEligible, totalPlaced, totalEligible ? `${Math.round((totalPlaced / totalEligible) * 100)}%` : 'n/a'],
    ],
    [
      ['SECTION 2: OFFERS BY CTC BAND'],
      ['CTC band', 'Offers accepted'],
      ...bandRows.map((r) => [r.label, r.offers]),
      ['Total', accepted.length],
    ],
    [
      ['SECTION 3: CTC BY BRANCH'],
      ['Branch', 'Offers', 'Average CTC (LPA)', 'Highest CTC (LPA)'],
      ...ctcRows.map((r) => [r.branch, r.offers, r.average, r.highest]),
    ],
    [
      ['SECTION 4: DRIVES BY CATEGORY'],
      ['Category', 'Drives', 'Applications'],
      ...categoryRows.map((r) => [r.category, r.drives, r.applications]),
      ['Total', drives.length, apps.length],
    ],
    [
      ['SECTION 5: STUDENT VERIFICATION'],
      ['Status', 'Students'],
      ['CGPA verified', verified],
      ['CGPA pending', pending],
      ['Not submitted or rejected', notSubmitted],
      ['Total', students.length],
    ],
  ];

  const csv = sections.map((rows) => csvRows(rows)).join('\r\n\r\n') + '\r\n';
  const slug = tenant.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'college';
  return {
    csv,
    academicYear: year,
    filename: `naac-placement-report-${slug}-${year}.csv`,
    rows: sections.reduce((sum, rows) => sum + rows.length, 0),
  };
}


export function analyticsOverview(tenantId) {
  const students = db.students.filter((s) => s.tenantId === tenantId);
  const drives = db.drives.filter((d) => d.tenantId === tenantId);
  const apps = db.applications.filter((a) => a.tenantId === tenantId);
  const accepted = apps.filter((a) => a.currentStage === 'offer_accepted' && a.offer);
  const placedIds = new Set(accepted.map((a) => a.studentId));

  const departments = [...new Set(students.map((s) => s.branch))].sort().map((branch) => {
    const inDept = students.filter((s) => s.branch === branch);
    const placed = inDept.filter((s) => placedIds.has(s.id)).length;
    return { branch, students: inDept.length, placed, rate: inDept.length ? Math.round((placed / inDept.length) * 100) : 0 };
  });

  const ctcs = accepted.map((a) => a.offer.ctc).sort((a, b) => a - b);
  const median = ctcs.length ? (ctcs.length % 2 ? ctcs[(ctcs.length - 1) / 2] : (ctcs[ctcs.length / 2 - 1] + ctcs[ctcs.length / 2]) / 2) : 0;

  const offersByCompany = {};
  for (const a of apps) {
    if (!['offer_extended', 'offer_accepted'].includes(a.currentStage)) continue;
    const drive = findDrive(a.driveId);
    const company = drive ? findCompany(drive.companyId) : null;
    const name = company?.name || 'Unknown';
    offersByCompany[name] = (offersByCompany[name] || 0) + 1;
  }

  const skillGap = db.skills.map((skill) => {
    const demand = drives.filter((d) => d.status === 'open' && d.requiredSkills.some((r) => r.skillId === skill.id)).length;
    const supply = db.studentSkills.filter((s) => s.tenantId === tenantId && s.skillId === skill.id && s.badgeStatus === 'verified').length;
    return { skill: skill.name, category: skill.category, demand, supply, gap: demand - supply };
  }).filter((r) => r.demand > 0 || r.supply > 0).sort((a, b) => b.demand - a.demand || a.supply - b.supply);

  const funnel = STAGES.map((stage) => ({ stage, label: STAGE_LABELS[stage], count: apps.filter((a) => a.currentStage === stage).length }));
  funnel.push({ stage: 'rejected', label: 'Rejected', count: apps.filter((a) => a.currentStage === 'rejected').length });

  return {
    tenantId,
    totals: {
      students: students.length,
      placed: placedIds.size,
      placementRate: students.length ? Math.round((placedIds.size / students.length) * 100) : 0,
      drives: drives.length,
      openDrives: drives.filter((d) => d.status === 'open').length,
      applications: apps.length,
      offers: apps.filter((a) => ['offer_extended', 'offer_accepted'].includes(a.currentStage)).length,
      verifiedBadges: db.studentSkills.filter((s) => s.tenantId === tenantId && s.badgeStatus === 'verified').length,
    },
    ctc: { highest: ctcs.length ? Math.max(...ctcs) : 0, average: ctcs.length ? Number((ctcs.reduce((a, b) => a + b, 0) / ctcs.length).toFixed(2)) : 0, median },
    departments,
    offersByCompany: Object.entries(offersByCompany).map(([company, count]) => ({ company, count })).sort((a, b) => b.count - a.count),
    skillGap,
    funnel,
  };
}

export function placementCsv(tenantId) {
  const rows = [['Roll No', 'Student', 'Branch', 'CGPA', 'Verified Skills', 'Company', 'Role', 'CTC (LPA)', 'Stage', 'Offer Status', 'Applied On']];
  const apps = db.applications.filter((a) => a.tenantId === tenantId);
  for (const a of apps) {
    const student = findStudent(a.studentId);
    const user = student ? findUser(student.userId) : null;
    const drive = findDrive(a.driveId);
    const company = drive ? findCompany(drive.companyId) : null;
    const skills = db.studentSkills.filter((s) => s.tenantId === tenantId && s.studentId === a.studentId && s.badgeStatus === 'verified').map((s) => findSkill(s.skillId)?.name).filter(Boolean).join('; ');
    rows.push([
      student?.rollNo || '', user?.name || '', student?.branch || '', student?.cgpa ?? '',
      skills, company?.name || '', drive?.roleTitle || '', drive?.ctc ?? '',
      STAGE_LABELS[a.currentStage] || a.currentStage, a.offer ? (a.offer.accepted ? 'Accepted' : a.offer.accepted === false ? 'Declined' : 'Extended') : 'None',
      a.appliedAt.slice(0, 10),
    ]);
  }
  return rows.map((r) => r.map((cell) => {
    const value = String(cell ?? '');
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  }).join(',')).join('\n');
}

// ------------------------------------------------------------------ assessments
import { BANK } from './question-bank.js';
const Q = (q, options, answer) => ({ q, options, answer });
export const QUESTIONS = {
  'sk-js': [
    Q('What does `typeof null` return in JavaScript?', ['"null"', '"object"', '"undefined"', '"boolean"'], 1),
    Q('Which method creates a new array with elements that pass a test?', ['forEach', 'filter', 'reduce', 'push'], 1),
    Q('What is the result of `[1,2,3].map(n => n * 2)`?', ['[1,2,3]', '[2,4,6]', '6', 'undefined'], 1),
  ],
  'sk-py': [
    Q('Which structure is immutable in Python?', ['list', 'dict', 'tuple', 'set'], 2),
    Q('What does `len("placement")` return?', ['9', '10', '11', '8'], 0),
    Q('Which keyword defines a generator function?', ['async', 'yield', 'lambda', 'global'], 1),
  ],
  'sk-sql': [
    Q('Which clause filters groups after aggregation?', ['WHERE', 'HAVING', 'GROUP BY', 'ORDER BY'], 1),
    Q('A LEFT JOIN returns rows from:', ['only the left table', 'only matches', 'the left table plus matches', 'the cross product'], 2),
    Q('Which index helps most for `WHERE tenant_id = ? AND drive_id = ?`?', ['index on drive_id', 'index on tenant_id', 'composite (tenant_id, drive_id)', 'no index'], 2),
  ],
  'sk-react': [
    Q('Which hook stores local component state?', ['useEffect', 'useState', 'useMemo', 'useRef'], 1),
    Q('Keys in a list should be:', ['array index always', 'stable and unique per item', 'random', 'optional'], 1),
    Q('What does the dependency array in useEffect control?', ['render order', 'when the effect re-runs', 'CSS scope', 'state type'], 1),
  ],
  'sk-node': [
    Q('Which module reads environment variables?', ['fs', 'process', 'path', 'http'], 1),
    Q('Express middleware calls the next handler with:', ['next()', 'return()', 'go()', 'done()'], 0),
    Q('Which is non-blocking file read?', ['readFileSync', 'readFile with a callback', 'require', 'statSync'], 1),
  ],
  'sk-java': [
    Q('Which collection forbids duplicate elements?', ['List', 'Set', 'Map', 'Queue'], 1),
    Q('What is the entry point of a Java program?', ['start()', 'main(String[] args)', 'run()', 'init()'], 1),
    Q('Which keyword prevents inheritance?', ['static', 'final', 'abstract', 'private'], 1),
  ],
  'sk-dsa': [
    Q('Time complexity of binary search on a sorted array?', ['O(n)', 'O(log n)', 'O(n log n)', 'O(1)'], 1),
    Q('Which structure gives O(1) average lookup by key?', ['array', 'linked list', 'hash map', 'stack'], 2),
    Q('A queue is:', ['LIFO', 'FIFO', 'random access', 'sorted'], 1),
  ],
  'sk-ml': [
    Q('Which metric suits an imbalanced classifier?', ['accuracy', 'F1 score', 'mean squared error', 'R squared'], 1),
    Q('Overfitting means:', ['low train and low test error', 'low train and high test error', 'high train and low test error', 'both high'], 1),
    Q('Which step must come before fitting a model?', ['drop the target', 'scale or encode features', 'export to CSV', 'round the target'], 1),
  ],
  'sk-figma': [
    Q('Which feature reuses one design across screens?', ['frame', 'component', 'slice', 'pen'], 1),
    Q('Auto layout is used for:', ['colour styles', 'responsive spacing and stacking', 'prototyping links', 'export'], 1),
    Q('A variant set groups:', ['colours only', 'related states of one component', 'pages', 'comments'], 1),
  ],
  'sk-testing': [
    Q('A unit test should test:', ['the whole system', 'one unit in isolation', 'only the UI', 'production data'], 1),
    Q('Which is a boundary value for a 1-100 range?', ['0', '50', '99', '1000'], 2),
    Q('A regression test guards against:', ['new features', 'previously fixed bugs returning', 'slow builds', 'code style'], 1),
  ],
};

// A second page per skill, so each attempt draws a different subset.
const MORE_QUESTIONS = {
  'sk-js': [
    Q('Which value is NOT falsy in JavaScript?', ['0', '""', '[]', 'null'], 2),
    Q('`===` differs from `==` because it:', ['converts types', 'compares types too', 'is faster', 'works on objects only'], 1),
    Q('Which one blocks the event loop?', ['Promise', 'setTimeout', 'a long synchronous loop', 'queueMicrotask'], 2),
  ],
  'sk-py': [
    Q('Which of these is a Python dictionary?', ['[]', '()', '{}', 'set()'], 2),
    Q('`range(3)` produces:', ['0,1,2', '1,2,3', '0,1,2,3', '3'], 0),
    Q('Which statement handles an exception?', ['if', 'with', 'try/except', 'assert'], 2),
  ],
  'sk-sql': [
    Q('Which statement adds rows?', ['INSERT', 'UPDATE', 'SELECT', 'ALTER'], 0),
    Q('`COUNT(*)` counts:', ['columns', 'rows', 'tables', 'distinct values'], 1),
    Q('A foreign key enforces:', ['uniqueness', 'referential integrity', 'sorting', 'indexing'], 1),
  ],
  'sk-react': [
    Q('Props are:', ['mutable inside the child', 'read-only in the child', 'global', 'stored in state'], 1),
    Q('`useEffect` runs after:', ['the render commits', 'the module loads', 'state changes only', 'props change only'], 0),
    Q('Lifting state up means:', ['moving state to a common parent', 'deleting state', 'using Redux', 'moving state to the server'], 0),
  ],
  'sk-node': [
    Q('Which module reads a file asynchronously?', ['fs.readFile', 'fs.readFileSync', 'path.join', 'os.cpus'], 0),
    Q('`npm ci` installs from:', ['package.json only', 'the lockfile', 'the registry latest', 'a git tag'], 1),
    Q('An unhandled promise rejection should be:', ['ignored', 'caught and logged', 'rethrown as a string', 'swallowed'], 1),
  ],
  'sk-java': [
    Q('Which keyword inherits a class?', ['implements', 'extends', 'super', 'this'], 1),
    Q('`String` in Java is:', ['mutable', 'immutable', 'primitive', 'an interface'], 1),
    Q('Which collection keeps insertion order?', ['HashSet', 'HashMap', 'ArrayList', 'TreeSet'], 2),
  ],
  'sk-dsa': [
    Q('Binary search needs the array to be:', ['sorted', 'unique', 'small', 'numeric'], 0),
    Q('A stack is:', ['FIFO', 'LIFO', 'random access', 'sorted'], 1),
    Q('Big-O of a hash lookup on average:', ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], 0),
  ],
  'sk-ml': [
    Q('Overfitting means:', ['good on training, poor on new data', 'poor on both', 'too few features', 'a slow model'], 0),
    Q('Which is supervised?', ['k-means', 'linear regression', 'PCA', 'DBSCAN'], 1),
    Q('A confusion matrix reports:', ['training time', 'prediction outcomes', 'feature count', 'learning rate'], 1),
  ],
  'sk-figma': [
    Q('A component instance is updated by:', ['editing the instance', 'editing the main component', 'renaming the layer', 'copying the frame'], 1),
    Q('Auto layout controls:', ['colour', 'spacing and flow', 'prototypes only', 'fonts'], 1),
    Q('Constraints define:', ['how a layer resizes', 'the export size', 'the font scale', 'the grid colour'], 0),
  ],
  'sk-testing': [
    Q('A regression test protects against:', ['new features', 'old bugs returning', 'slow builds', 'style changes'], 1),
    Q('A unit test should be:', ['slow and broad', 'fast and isolated', 'manual', 'run in production'], 1),
    Q('Boundary value testing checks:', ['average inputs', 'edges of a range', 'only valid inputs', 'random inputs'], 1),
  ],
};
for (const [skillId, rows] of Object.entries(MORE_QUESTIONS)) {
  if (QUESTIONS[skillId]) QUESTIONS[skillId].push(...rows);
}

// Merge the large bank in, skipping a prompt that is already present.
for (const [skillId, rows] of Object.entries(BANK)) {
  if (!QUESTIONS[skillId]) QUESTIONS[skillId] = [];
  const seen = new Set(QUESTIONS[skillId].map((r) => r.q));
  for (const [q, options, answer] of rows) {
    if (!seen.has(q)) { QUESTIONS[skillId].push(Q(q, options, answer)); seen.add(q); }
  }
}

const DEFAULT_ASSESSMENT_SETTINGS = {
  id: 'default',
  bankSize: 5,
  passThreshold: 67,
  timeLimitMinutes: 10,
  cooldownMinutes: 60,
  maxAttempts: 3,
};

export function assessmentSettings() {
  if (!db.assessmentSettings.length) db.assessmentSettings.push({ ...DEFAULT_ASSESSMENT_SETTINGS });
  return db.assessmentSettings[0];
}

/** Fisher-Yates: an unbiased shuffle, unlike sorting with a random comparator. */
function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function issueAssessment(userId, skillId) {
  const bank = QUESTIONS[skillId];
  if (!bank) return null;
  const settings = assessmentSettings();
  // A cap on attempts keeps the aptitude gate honest; a pass ends the cap.
  const used = db.attempts.filter((a) => a.userId === userId && a.skillId === skillId);
  const cap = Number(settings.maxAttempts) || 0;
  if (cap > 0 && used.length >= cap && !used.some((a) => a.passed)) {
    return { blocked: `You have used all ${cap} attempts on this test. Ask the placement cell to reset it.`, attemptsUsed: used.length, maxAttempts: cap };
  }
  const size = Math.max(1, Math.min(Number(settings.bankSize) || 5, bank.length));
  // A fresh draw every attempt: the whole bank is shuffled, the previous paper for
  // this student is skipped when the bank is big enough, so a repeat paper is rare.
  const previous = db.lastPicks.get(`${userId}:${skillId}`) || [];
  const all = shuffled([...bank.keys()]);
  const fresh = all.filter((i) => !previous.includes(i));
  const picks = (fresh.length >= size ? fresh : all).slice(0, size);
  // Question order is the draw order; each question's options are shuffled too, and
  // the stored answer is remapped to the displayed position so grading stays server side.
  const issued = picks.map((bankIndex) => {
    const order = shuffled([...bank[bankIndex].options.keys()]);
    return {
      bankIndex,
      answer: order.indexOf(bank[bankIndex].answer),
      question: { q: bank[bankIndex].q, options: order.map((k) => bank[bankIndex].options[k]) },
    };
  });
  const token = `${userId}:${skillId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const startedAt = Date.now();
  const expiresAt = startedAt + Math.max(1, Number(settings.timeLimitMinutes) || 10) * 60 * 1000;
  db.lastPicks.set(`${userId}:${skillId}`, picks);
  db.assessments.set(token, { id: token, userId, skillId, startedAt, expiresAt, issued, bankSize: bank.length });
  return {
    token, skillId,
    questions: issued.map((row) => row.question),
    durationSeconds: Math.round((expiresAt - startedAt) / 1000),
    expiresAt: new Date(expiresAt).toISOString(), passThreshold: Number(settings.passThreshold) || 67,
    bankSize: bank.length,
  };
}

export function gradeAssessment(token, answers) {
  const issued = db.assessments.get(token);
  if (!issued) return null;
  const settings = assessmentSettings();
  const elapsed = Math.round((Date.now() - issued.startedAt) / 1000);
  const timedOut = Date.now() > issued.expiresAt;
  // Grading compares against the answer position in the paper this student saw.
  let correct = 0;
  issued.issued.forEach((row, i) => {
    if (!timedOut && answers[i] === row.answer) correct += 1;
  });
  const total = issued.issued.length;
  const score = Math.round((correct / Math.max(1, total)) * 100);
  const passed = !timedOut && score >= (Number(settings.passThreshold) || 67);
  db.assessments.delete(token);
  const attempt = {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId: issued.userId, skillId: issued.skillId,
    startedAt: new Date(issued.startedAt).toISOString(), submittedAt: new Date().toISOString(),
    expiresAt: new Date(issued.expiresAt).toISOString(), elapsedSeconds: elapsed,
    correct, total, score, passed, timedOut,
  };
  db.attempts.push(attempt);
  return attempt;
}
