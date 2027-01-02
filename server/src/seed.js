// Demo seed data: three live colleges, one suspended, four roles, and enough
// rows in every table for each page to show real work.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, nextId, hashPassword, audit } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_ROOT = path.resolve(__dirname, '../uploads');

/** A small, valid one-page PDF, used for the seeded demo resume. */
function demoResumePdf(lines) {
  const text = lines
    .map((line, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 72 ${720 - i * 22} Td (${String(line).replace(/[()\\]/g, '')}) Tj ET`)
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const now = Date.now();
const iso = (offsetDays = 0, hour = 10) => {
  const d = new Date(now + offsetDays * 86400000);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

export const DEMO_PASSWORD = 'demo123';

const TENANTS = [
  {
    id: 't-tapi', name: 'Tapi Institute of Technology', domain: 'tapi.platform.edu', status: 'active', city: 'Surat',
    settings: { maxOffersPerStudent: 1, allowDreamOfferUpgrade: true, defaultMinCgpa: 6.0, maxActiveBacklogs: 2, offerCtcFloor: 6, branding: { logoText: 'TIT', accent: '#4f46e5', tagline: 'Placement Cell, Surat' } },
  },
  {
    id: 't-narmada', name: 'Narmada College of Engineering', domain: 'narmada.platform.edu', status: 'active', city: 'Bharuch',
    settings: { maxOffersPerStudent: 1, allowDreamOfferUpgrade: false, defaultMinCgpa: 6.5, maxActiveBacklogs: 1, offerCtcFloor: 6, branding: { logoText: 'NCE', accent: '#0d9488', tagline: 'Training & Placement' } },
  },
  {
    id: 't-dumas', name: 'Dumas Institute of Design', domain: 'dumas.platform.edu', status: 'active', city: 'Surat',
    settings: { maxOffersPerStudent: 2, allowDreamOfferUpgrade: true, defaultMinCgpa: 5.5, maxActiveBacklogs: 3, offerCtcFloor: 6, branding: { logoText: 'DID', accent: '#b45309', tagline: 'Career Development Cell' } },
  },
  {
    id: 't-surat', name: 'Surat Institute of Commerce', domain: 'surat.platform.edu', status: 'active', city: 'Surat',
    settings: { maxOffersPerStudent: 1, allowDreamOfferUpgrade: false, defaultMinCgpa: 6.0, maxActiveBacklogs: 2, offerCtcFloor: 6, branding: { logoText: 'SIC', accent: '#7c3aed', tagline: 'Career Guidance Cell' } },
  },
  {
    id: 't-rander', name: 'Rander Polytechnic', domain: 'rander.platform.edu', status: 'suspended', city: 'Surat',
    settings: { maxOffersPerStudent: 1, allowDreamOfferUpgrade: false, defaultMinCgpa: 6.0, maxActiveBacklogs: 2, offerCtcFloor: 6, branding: { logoText: 'RPT', accent: '#64748b', tagline: 'Placement Office' } },
  },
];

const SKILLS = [
  ['sk-js', 'JavaScript', 'Frontend'], ['sk-py', 'Python', 'Backend'], ['sk-sql', 'SQL', 'Data'],
  ['sk-react', 'React', 'Frontend'], ['sk-node', 'Node.js', 'Backend'], ['sk-java', 'Java', 'Backend'],
  ['sk-dsa', 'Data Structures', 'Core CS'], ['sk-ml', 'Machine Learning', 'Data'],
  ['sk-figma', 'Figma', 'Design'], ['sk-testing', 'Software Testing', 'Quality'],
];

const COMPANIES = [
  ['c-zeta', 'Zeta Systems', 'Product Engineering', 'zeta.example.com'],
  ['c-nexa', 'Nexa Analytics', 'Data & Analytics', 'nexa.example.com'],
  ['c-bluewave', 'Bluewave Labs', 'Product Engineering', 'bluewave.example.com'],
  ['c-corevia', 'Corevia', 'Enterprise Software', 'corevia.example.com'],
  ['c-quantel', 'Quantel', 'Fintech', 'quantel.example.com'],
  ['c-lumen', 'Lumen Health', 'Healthcare Tech', 'lumen.example.com'],
];

// Tiers exactly as the specification's comparison table (section 11.2).
const PLANS = [
  {
    id: 'plan-free', name: 'Free Trial', priceYearly: 0, maxStudents: 100, maxDrives: 5, maxAdminUsers: 1,
    targetAudience: 'Small / trial colleges', skillVerification: 'Manual upload only', branding: 'Platform logo',
    reports: 'Basic CSV', billingCycle: '30 days free',
    features: ['Manual skill upload', 'Basic CSV reports', 'Platform logo'],
  },
  {
    id: 'plan-standard', name: 'Standard', priceYearly: 24000, maxStudents: 500, maxDrives: 25, maxAdminUsers: 3,
    targetAudience: 'Mid-size / single department', skillVerification: 'Basic MCQ quizzes', branding: 'College logo',
    reports: 'CSV + PDF', billingCycle: 'Monthly / Yearly',
    features: ['MCQ assessments', 'CSV + PDF reports', 'College logo'],
  },
  {
    id: 'plan-pro', name: 'Pro', priceYearly: 60000, maxStudents: 2500, maxDrives: 9999, maxAdminUsers: 10,
    targetAudience: 'Degree & engineering colleges', skillVerification: 'MCQ + Coding / SQL', branding: 'Colours + logo',
    reports: 'Advanced analytics', billingCycle: 'Yearly',
    features: ['Coding + SQL assessments', 'Advanced analytics', 'Custom colours + logo'],
  },
  {
    id: 'plan-enterprise', name: 'Enterprise', priceYearly: 150000, maxStudents: 99999, maxDrives: 9999, maxAdminUsers: 9999,
    targetAudience: 'Multi-campus universities', skillVerification: 'Custom tests + API', branding: 'Custom domain',
    reports: 'Automated audits', billingCycle: 'Custom annual',
    features: ['Custom tests + API', 'Automated audits', 'Custom domain'],
  },
];

// [name, branch, gradYear, cgpa, backlogs, tenantId]
const STUDENTS = [
  ['Aarav Mehta', 'CSE', 2027, 8.4, 0, 't-tapi'],
  ['Diya Shah', 'IT', 2027, 7.9, 0, 't-tapi'],
  ['Rohan Desai', 'ECE', 2027, 6.8, 1, 't-tapi'],
  ['Ishita Patel', 'CSE', 2027, 9.1, 0, 't-tapi'],
  ['Kunal Joshi', 'IT', 2027, 6.2, 2, 't-tapi'],
  ['Meera Trivedi', 'CSE', 2027, 7.2, 0, 't-tapi'],
  ['Aditya Rana', 'MECH', 2027, 7.6, 0, 't-tapi'],
  ['Sara Qureshi', 'ECE', 2027, 8.0, 0, 't-tapi'],
  ['Vivaan Bhatt', 'CSE', 2027, 7.4, 0, 't-narmada'],
  ['Ananya Iyer', 'IT', 2027, 8.8, 0, 't-narmada'],
  ['Dev Chauhan', 'ECE', 2027, 6.6, 1, 't-narmada'],
  ['Nisha Rathod', 'CSE', 2027, 6.1, 2, 't-narmada'],
  ['Arjun Solanki', 'MECH', 2027, 7.0, 0, 't-narmada'],
  ['Kiara Fernandes', 'DESIGN', 2027, 8.2, 0, 't-dumas'],
  ['Rehan Vora', 'DESIGN', 2027, 7.1, 0, 't-dumas'],
  ['Tara Menon', 'DESIGN', 2027, 8.9, 0, 't-dumas'],
  ['Nidhi Kapadia', 'BCOM', 2027, 7.3, 0, 't-surat'],
  ['Yash Dobariya', 'BCOM', 2027, 6.4, 1, 't-surat'],
  ['Parth Desai', 'CSE', 2027, 8.1, 0, 't-tapi'],
  ['Riya Mehta', 'IT', 2027, 7.7, 0, 't-tapi'],
  ['Harsh Chauhan', 'CSE', 2027, 6.9, 1, 't-tapi'],
  ['Sneha Bhalala', 'ECE', 2027, 8.6, 0, 't-tapi'],
  ['Manav Rana', 'MECH', 2027, 6.5, 2, 't-tapi'],
  ['Jiya Kothari', 'IT', 2027, 9.0, 0, 't-tapi'],
  ['Dhruv Pandya', 'CSE', 2027, 7.3, 0, 't-tapi'],
  ['Anjali Solanki', 'ECE', 2027, 8.3, 0, 't-tapi'],
  ['Karan Modi', 'CSE', 2027, 7.1, 1, 't-narmada'],
  ['Pooja Vasava', 'IT', 2027, 8.5, 0, 't-narmada'],
  ['Rahul Chaudhary', 'ECE', 2027, 6.7, 1, 't-narmada'],
  ['Zoya Sheikh', 'DESIGN', 2027, 8.7, 0, 't-dumas'],
  ['Aman Patel', 'DESIGN', 2027, 7.4, 0, 't-dumas'],
  ['Isha Trivedi', 'DESIGN', 2027, 8.0, 0, 't-dumas'],
];

const emailFor = (name, tenantId) => {
  const domain = { 't-tapi': 'tapi.edu', 't-narmada': 'narmada.edu', 't-dumas': 'dumas.edu', 't-surat': 'surat.edu', 't-rander': 'rander.edu' }[tenantId];
  return `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@${domain}`;
};

const rollFor = (tenantId, i) => {
  const code = { 't-tapi': 'TIT', 't-narmada': 'NCE', 't-dumas': 'DID', 't-surat': 'SIC', 't-rander': 'RPT' }[tenantId];
  return `${code}${2027}${String(i + 1).padStart(3, '0')}`;
};

// Seeded colleges ship a logo in server/seed-assets/logos. Rander Polytechnic is
// left without one on purpose: it is the fallback case, where the initials
// monogram stands in for the uploaded mark.
const SEED_LOGOS = { 't-tapi': 'tit.png', 't-narmada': 'nce.png', 't-dumas': 'did.png', 't-surat': 'sic.png' };

export function seed() {
  db.tenants = TENANTS.map((t) => {
    const file = SEED_LOGOS[t.id];
    const branding = { ...t.settings.branding };
    if (file) {
      branding.logo = { provider: 'seed', file, filename: file, mime: 'image/png', bytes: 0, uploadedAt: iso(-120) };
    }
    return { ...t, createdAt: iso(-120), settings: { ...t.settings, branding } };
  });
  db.skills = SKILLS.map(([id, name, category]) => ({ id, name, category }));
  db.companies = COMPANIES.map(([id, name, industry, website], i) => ({ id, name, industry, website, verifiedStatus: i < 4 ? 'verified' : 'pending' }));
  db.plans = PLANS.map((p) => ({ ...p, status: 'active' }));
  db.subscriptions = [
    { id: nextId('sub'), tenantId: 't-tapi', planId: 'plan-pro', startDate: iso(-60), endDate: iso(305), status: 'active' },
    { id: nextId('sub'), tenantId: 't-narmada', planId: 'plan-standard', startDate: iso(-40), endDate: iso(325), status: 'active' },
    { id: nextId('sub'), tenantId: 't-dumas', planId: 'plan-free', startDate: iso(-25), endDate: iso(5), status: 'trial' },
    { id: nextId('sub'), tenantId: 't-surat', planId: 'plan-free', startDate: iso(-400), endDate: iso(-30), status: 'expired' },
    { id: nextId('sub'), tenantId: 't-rander', planId: 'plan-standard', startDate: iso(-400), endDate: iso(-35), status: 'expired' },
  ];

  const pw = hashPassword(DEMO_PASSWORD);
  db.users.push({ id: 'u-admin', tenantId: null, role: 'super_admin', email: 'admin@platform.edu', name: 'Priya Nair', passwordHash: pw, status: 'active', createdAt: iso(-120) });

  const tpoNames = { 't-tapi': 'Rakesh Mehta', 't-narmada': 'Sneha Kulkarni', 't-dumas': 'Farhan Sheikh', 't-surat': 'Manish Bhagat', 't-rander': 'Jaya Desai' };
  for (const t of TENANTS) {
    db.users.push({ id: `u-tpo-${t.id}`, tenantId: t.id, role: 'tpo', email: `tpo@${t.domain.split('.')[0]}.edu`, name: tpoNames[t.id], passwordHash: pw, status: 'active', createdAt: iso(-118) });
  }
  // Mentors: the fifth role. Sessions are paid, but the escrow is simulated.
  const MENTORS = [
    ['u-ment-1', 'Sneha Iyer', 'sneha.iyer@mentors.edu', ['System design', 'Backend', 'Node.js'], 900, 'Backend lead, 9 years. Interviews and system design.'],
    ['u-ment-2', 'Vikram Bhatt', 'vikram.bhatt@mentors.edu', ['Data science', 'SQL', 'Python'], 750, 'Analytics manager. Portfolio and SQL interview prep.'],
  ];
  for (const [uid, name, email, expertise, rate, bio] of MENTORS) {
    db.users.push({ id: uid, tenantId: null, role: 'mentor', email, name, passwordHash: pw, status: 'active', createdAt: iso(-60) });
    db.mentors.push({
      id: `men-${uid.split('-').pop()}`, userId: uid, name, email, expertise, ratePerSession: rate, bio,
      // What the student's card shows next to the name: the mentor's rating and how
      // many sessions they have taken.
      rating: uid.endsWith('1') ? 4.8 : 4.6,
      sessions: uid.endsWith('1') ? 26 : 41,
      payoutBalance: 0, status: 'active', createdAt: iso(-60),
      slots: [
        { id: `${uid}-s1`, startsAt: iso(2, 11), minutes: 45 },
        { id: `${uid}-s2`, startsAt: iso(2, 16), minutes: 45 },
        { id: `${uid}-s3`, startsAt: iso(3, 11), minutes: 45 },
      ],
    });
  }

  // A mentor who signed up and is still waiting on the platform admin: this is
  // what the mentor approval queue looks like on a fresh install.
  db.users.push({ id: 'u-ment-3', tenantId: null, role: 'mentor', email: 'ananya.rao@mentors.edu', name: 'Ananya Rao', passwordHash: pw, status: 'active', createdAt: iso(-2) });
  db.mentors.push({
    id: 'men-3', userId: 'u-ment-3', name: 'Ananya Rao', email: 'ananya.rao@mentors.edu',
    expertise: ['Aptitude', 'Quantitative reasoning', 'Problem solving'], ratePerSession: 600,
    bio: 'Aptitude trainer for campus drives: shortcuts, timed sets and the pattern behind the paper.',
    payoutBalance: 0, status: 'pending', reason: '', createdAt: iso(-2), decidedAt: null, decidedBy: null, slots: [],
  });

  db.users.push({ id: 'u-rec-nexa', tenantId: null, role: 'recruiter', email: 'hr@nexa.example.com', name: 'Nikhil Rao', passwordHash: pw, status: 'active', companyId: 'c-nexa', createdAt: iso(-90) });
  db.users.push({ id: 'u-rec-zeta', tenantId: null, role: 'recruiter', email: 'talent@zeta.example.com', name: 'Anita Shah', passwordHash: pw, status: 'active', companyId: 'c-zeta', createdAt: iso(-88) });
  // A recruiter who signed up and is still waiting on one college: this is what the
  // TPO approval queue looks like on a fresh install.
  db.companies.push({ id: 'c-brightline', name: 'Brightline Retail', industry: 'Retail Tech', website: 'brightline.example.com', verifiedStatus: 'pending' });
  db.users.push({ id: 'u-rec-brightline', tenantId: null, role: 'recruiter', email: 'hiring@brightline.example.com', name: 'Kabir Sheth', passwordHash: pw, status: 'active', companyId: 'c-brightline', createdAt: iso(-4) });
  db.recruiterLinks.push(
    { id: nextId('rl'), userId: 'u-rec-nexa', tenantId: 't-tapi', status: 'approved', reason: '', requestedAt: iso(-90), decidedAt: iso(-89), decidedBy: 'Rakesh Mehta' },
    { id: nextId('rl'), userId: 'u-rec-nexa', tenantId: 't-narmada', status: 'approved', reason: '', requestedAt: iso(-90), decidedAt: iso(-89), decidedBy: 'Sneha Kulkarni' },
    { id: nextId('rl'), userId: 'u-rec-zeta', tenantId: 't-tapi', status: 'approved', reason: '', requestedAt: iso(-88), decidedAt: iso(-87), decidedBy: 'Rakesh Mehta' },
    { id: nextId('rl'), userId: 'u-rec-brightline', tenantId: 't-tapi', status: 'pending', reason: '', requestedAt: iso(-4), decidedAt: null, decidedBy: null },
    { id: nextId('rl'), userId: 'u-rec-brightline', tenantId: 't-dumas', status: 'pending', reason: '', requestedAt: iso(-4), decidedAt: null, decidedBy: null },
  );

  // Drive credits: posting a drive is free; a shortlist unlock costs 1 credit and
  // an offer costs 2. Every rupee here is simulated.
  const CREDITS = { 'c-zeta': 9, 'c-nexa': 6, 'c-bluewave': 4, 'c-corevia': 5, 'c-quantel': 3, 'c-lumen': 4, 'c-brightline': 5 };
  for (const company of db.companies) company.credits = CREDITS[company.id] ?? 5;

  const counters = {};
  STUDENTS.forEach(([name, branch, gradYear, cgpa, backlogs, tenantId], idx) => {
    counters[tenantId] = (counters[tenantId] || 0) + 1;
    const uid = `u-stu-${idx + 1}`;
    const sid = `s-${idx + 1}`;
    const email = emailFor(name, tenantId);
    db.users.push({ id: uid, tenantId, role: 'student', email, name, passwordHash: pw, status: 'active', createdAt: iso(-110 + idx) });
    db.students.push({
      id: sid, tenantId, userId: uid, rollNo: rollFor(tenantId, counters[tenantId] - 1),
      branch, gradYear, cgpa, backlogs,
      // Most demo students are already verified; two per college wait in the queue.
      cgpaStatus: idx % 7 === 3 ? 'pending' : 'approved',
      cgpaSubmittedAt: iso(-30 + idx),
      cgpaVerifiedBy: idx % 7 === 3 ? null : 'u-tpo-t-tapi',
      cgpaVerifiedAt: idx % 7 === 3 ? null : iso(-25 + idx),
      cgpaNote: null,
      phone: `+91 98${String(20000000 + idx * 137).slice(0, 8)}`,
      resumeUrl: `/t/${tenantId}/resumes/${sid}.pdf`,
      headline: idx % 3 === 0 ? 'Backend and data engineering intern' : idx % 3 === 1 ? 'Frontend developer, React and TypeScript' : 'Analyst, SQL and dashboards',
      profileVerified: idx % 4 !== 3,
      // One standard aptitude score per student: Quant, Logical, Verbal, sat once.
      generalAptitude: (() => {
        const scores = [78, 71, 64, 86, 55, 69, 74, 66, 72, 83, 58, 61, 76, 81, 63, 88, 59, 67];
        const score = scores[idx % scores.length];
        const clamp = (n) => Math.max(32, Math.min(99, n));
        return { score, quantitative: clamp(score + 4), logical: clamp(score - 3), verbal: clamp(score + 1), takenAt: iso(-45 + (idx % 9)) };
      })(),
      portfolioUrl: branch === 'DESIGN' ? `https://dribbble.com/${name.toLowerCase().split(' ')[0]}` : `https://github.com/${name.toLowerCase().split(' ')[0]}`,
      createdAt: iso(-109 + idx),
    });
  });

  // Demo profile photos: three students and one mentor, so the photo path is visible
  // on a fresh install before anyone uploads. The images ship in
  // server/seed-assets/photos and are a few KB each; a seeded photo is exempt from
  // the upload sweep like a seeded logo or resume.
  const SEED_PHOTOS = { 'u-stu-1': 'aarav.png', 'u-stu-2': 'diya.png', 'u-stu-4': 'ishita.png', 'u-ment-1': 'sneha.png' };
  for (const [uid, file] of Object.entries(SEED_PHOTOS)) {
    const user = db.users.find((u) => u.id === uid);
    if (!user) continue;
    user.photo = { provider: 'seed', file, filename: file, mime: 'image/png', bytes: 0, uploadedAt: iso(-40), seeded: true };
  }

  // One demo applicant holds a real resume: the PDF is written under server/uploads
  // at the asset's public id, exactly where an upload would leave it, so the
  // recruiter resume bundle can be exercised end to end.
  const demoStudent = db.students.find((s) => s.id === 's-1');
  if (demoStudent) {
    const name = db.users.find((u) => u.id === demoStudent.userId)?.name || 'Demo Student';
    const publicId = `${demoStudent.tenantId}/resumes/demo-${demoStudent.id}`;
    const bytes = demoResumePdf([
      name,
      `${demoStudent.branch} - graduating ${demoStudent.gradYear} - CGPA ${demoStudent.cgpa}`,
      'Demo resume seeded with the placement platform, not a real candidate file.',
      'Skills: JavaScript, SQL, data structures.',
      'Projects: placement analytics dashboard; eligibility checker used by 900 students.',
    ]);
    const file = path.join(UPLOAD_ROOT, `${publicId}.pdf`);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
      demoStudent.resume = {
        publicId,
        filename: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-resume.pdf`,
        provider: 'local',
        bytes: bytes.length,
        uploadedAt: iso(-14),
        seeded: true,
      };
      demoStudent.resumeUrl = `/api/v1/resumes/${demoStudent.id}`;
    } catch {
      // A read-only disk must not stop the seed; the bundle just has one fewer file.
    }
  }

  // Skill badges: verified, pending and self-claimed rows for every tenant.
  const claim = (sid, tenantId, skillId, status, score, evidence, verifier) => {
    db.studentSkills.push({
      id: nextId('ss'), tenantId, studentId: sid, skillId,
      score: score ?? null, evidenceUrl: evidence || null, badgeStatus: status,
      verifiedBy: verifier || null, verifiedAt: verifier ? iso(-20) : null,
      note: status === 'rejected' ? 'Certificate could not be validated against the issuer.' : null,
      updatedAt: iso(-20),
    });
  };
  const tapis = ['s-1', 's-2', 's-3', 's-4', 's-5', 's-6', 's-7', 's-8'];
  claim('s-1', 't-tapi', 'sk-py', 'verified', 92, null, 'system');
  claim('s-1', 't-tapi', 'sk-sql', 'verified', 88, null, 'system');
  claim('s-1', 't-tapi', 'sk-dsa', 'verified', 80, null, 'u-tpo-t-tapi');
  claim('s-1', 't-tapi', 'sk-react', 'self_claimed', null, null);
  claim('s-2', 't-tapi', 'sk-sql', 'verified', 90, null, 'system');
  claim('s-2', 't-tapi', 'sk-js', 'verified', 84, null, 'system');
  claim('s-2', 't-tapi', 'sk-figma', 'pending', null, '/t-tapi/certificates/diya-figma.pdf');
  claim('s-3', 't-tapi', 'sk-testing', 'pending', null, '/t-tapi/certificates/rohan-testing.pdf');
  claim('s-3', 't-tapi', 'sk-js', 'self_claimed', null, null);
  claim('s-4', 't-tapi', 'sk-py', 'verified', 96, null, 'system');
  claim('s-4', 't-tapi', 'sk-dsa', 'verified', 94, null, 'system');
  claim('s-4', 't-tapi', 'sk-ml', 'verified', 78, null, 'u-tpo-t-tapi');
  claim('s-4', 't-tapi', 'sk-node', 'pending', null, 'https://github.com/ishita/placement-api');
  claim('s-5', 't-tapi', 'sk-js', 'verified', 72, null, 'system');
  claim('s-5', 't-tapi', 'sk-react', 'self_claimed', null, null);
  claim('s-5', 't-tapi', 'sk-node', 'rejected', null, 'https://portfolio.example.com/kunal');
  claim('s-6', 't-tapi', 'sk-sql', 'verified', 86, null, 'system');
  claim('s-6', 't-tapi', 'sk-java', 'self_claimed', null, null);
  claim('s-7', 't-tapi', 'sk-testing', 'verified', 75, null, 'u-tpo-t-tapi');
  claim('s-8', 't-tapi', 'sk-sql', 'verified', 81, null, 'system');
  claim('s-8', 't-tapi', 'sk-py', 'pending', null, '/t-tapi/certificates/sara-python.pdf');
  claim('s-9', 't-narmada', 'sk-py', 'verified', 85, null, 'system');
  claim('s-10', 't-narmada', 'sk-sql', 'verified', 91, null, 'system');
  claim('s-10', 't-narmada', 'sk-ml', 'pending', null, '/t-narmada/certificates/ananya-ml.pdf');
  claim('s-11', 't-narmada', 'sk-js', 'self_claimed', null, null);
  claim('s-13', 't-narmada', 'sk-testing', 'verified', 70, null, 'u-tpo-t-narmada');
  claim('s-14', 't-dumas', 'sk-figma', 'verified', 93, null, 'system');
  claim('s-14', 't-dumas', 'sk-js', 'verified', 76, null, 'system');
  claim('s-15', 't-dumas', 'sk-figma', 'pending', null, '/t-dumas/certificates/rehan-figma.pdf');
  claim('s-16', 't-dumas', 'sk-figma', 'verified', 88, null, 'u-tpo-t-dumas');

  // Drives: one record per tenant, even when a recruiter targets several colleges.
  // Aptitude is compulsory in these five categories; the other four leave it to the recruiter.
  const COMPULSORY = ['IT', 'Software', 'Core Engineering', 'Finance', 'Sales / Operations'];
  const drive = (id, tenantId, companyId, roleTitle, ctc, minCgpa, maxBacklogs, branches, requiredSkills, status, deadline, createdBy, seats, category = 'Software', minAptitude = null) => {
    db.drives.push({
      id, tenantId, companyId, roleTitle, ctc, minCgpa, maxBacklogs, category, minAptitude,
      allowedBranches: branches, gradYear: 2027, requiredSkills, seats: seats || 2,
      deadline, status, createdBy, createdAt: iso(-30), groupId: id.split('-')[0],
      // drv-8 is a Design drive, so it is the one that skips the aptitude stage.
      requiresAptitude: COMPULSORY.includes(category) ? true : id !== 'drv-8',
    });
  };
  drive('drv-1', 't-tapi', 'c-zeta', 'Backend Engineer', 12, 7.0, 1, ['CSE', 'IT'], [{ skillId: 'sk-py', minScore: 70 }], 'open', iso(26), 'u-rec-zeta', 3, 'Software', 70);
  drive('drv-2', 't-tapi', 'c-nexa', 'Data Analyst', 8.5, 6.5, 2, ['CSE', 'IT', 'ECE'], [{ skillId: 'sk-sql', minScore: 70 }], 'open', iso(18), 'u-rec-nexa', 2, 'IT', 60);
  drive('drv-3', 't-tapi', 'c-bluewave', 'Frontend Developer', 9, 6.0, 2, ['CSE', 'IT'], [{ skillId: 'sk-js', minScore: 65 }, { skillId: 'sk-react', minScore: 65 }], 'open', iso(21), 'u-rec-nexa', 2, 'Software', 65);
  drive('drv-4', 't-tapi', 'c-corevia', 'Software Engineer', 14, 8.0, 0, ['CSE'], [{ skillId: 'sk-py', minScore: 75 }, { skillId: 'sk-dsa', minScore: 70 }], 'open', iso(30), 'u-rec-zeta', 2, 'Software', 85);
  drive('drv-5', 't-tapi', 'c-quantel', 'QA Engineer', 7.5, 6.0, 2, ['CSE', 'IT', 'ECE'], [{ skillId: 'sk-testing', minScore: 60 }], 'closed', iso(-4), 'u-rec-nexa', 2, 'Core Engineering');
  drive('drv-9', 't-tapi', 'c-quantel', 'Data Engineer', 10, 6.5, 2, ['CSE', 'IT', 'ECE'], [{ skillId: 'sk-sql', minScore: 70 }], 'open', iso(28), 'u-rec-nexa', 2, 'IT', 90);
  // One drive below the college's 6 LPA offer floor, so the policy rule has
  // something to refuse for a student who already holds a better offer.
  drive('drv-10', 't-tapi', 'c-bluewave', 'Support Engineer', 4.5, 6.0, 2, ['CSE', 'IT', 'ECE'], [], 'open', iso(24), 'u-rec-nexa', 2, 'IT');
  drive('drv-6', 't-narmada', 'c-nexa', 'Data Analyst', 8, 6.5, 1, ['CSE', 'IT'], [{ skillId: 'sk-sql', minScore: 70 }], 'open', iso(20), 'u-rec-nexa', 2, 'IT', 60);
  drive('drv-7', 't-narmada', 'c-lumen', 'Backend Engineer', 10, 7.0, 1, ['CSE', 'IT'], [{ skillId: 'sk-py', minScore: 70 }], 'open', iso(24), 'u-rec-nexa', 2, 'Software', 65);
  drive('drv-8', 't-dumas', 'c-lumen', 'Product Designer', 9.5, 6.0, 2, ['DESIGN'], [{ skillId: 'sk-figma', minScore: 75 }], 'open', iso(22), 'u-rec-nexa', 2, 'Design');

  // Two shortlists are already unlocked, so the recruiter screens show both a
  // working list and a locked one. The ledger carries the history behind them.
  db.creditUnlocks.push(
    { id: nextId('cu'), companyId: 'c-zeta', driveId: 'drv-1', userId: 'u-rec-zeta', at: iso(-6) },
    { id: nextId('cu'), companyId: 'c-nexa', driveId: 'drv-6', userId: 'u-rec-nexa', at: iso(-5) },
  );
  db.creditLedger.push(
    { id: nextId('cl'), companyId: 'c-zeta', userId: 'u-rec-zeta', delta: 12, balanceAfter: 12, kind: 'topup', note: 'Top-up: 15 credits pack (simulated)', at: iso(-30), simulated: true },
    { id: nextId('cl'), companyId: 'c-zeta', userId: 'u-rec-zeta', delta: -1, balanceAfter: 11, kind: 'shortlist_unlock', note: 'Shortlist unlocked: Backend Engineer', at: iso(-6), simulated: true },
    { id: nextId('cl'), companyId: 'c-zeta', userId: 'u-rec-zeta', delta: -2, balanceAfter: 9, kind: 'offer', note: 'Offer extended: Software Engineer', at: iso(-3), simulated: true },
    { id: nextId('cl'), companyId: 'c-nexa', userId: 'u-rec-nexa', delta: 8, balanceAfter: 8, kind: 'topup', note: 'Top-up: starter credits (simulated)', at: iso(-28), simulated: true },
    { id: nextId('cl'), companyId: 'c-nexa', userId: 'u-rec-nexa', delta: -1, balanceAfter: 7, kind: 'shortlist_unlock', note: 'Shortlist unlocked: Data Analyst', at: iso(-5), simulated: true },
    { id: nextId('cl'), companyId: 'c-nexa', userId: 'u-rec-nexa', delta: -1, balanceAfter: 6, kind: 'shortlist_unlock', note: 'Shortlist unlocked: Data Analyst, Narmada', at: iso(-4), simulated: true },
  );

  const apply = (id, tenantId, driveId, studentId, stage, daysAgo, extra = {}) => {
    db.applications.push({
      id, tenantId, driveId, studentId, currentStage: stage,
      status: stage === 'rejected' ? 'rejected' : stage === 'offer_accepted' ? 'accepted' : 'active',
      appliedAt: iso(-daysAgo), updatedAt: iso(-Math.max(1, daysAgo - 6)),
      offer: extra.offer || null,
      stageHistory: extra.history || [{ from: null, to: 'applied', at: iso(-daysAgo), by: 'student' }],
    });
  };
  const hist = (entries) => entries.map(([from, to, daysAgo, by]) => ({ from, to, at: iso(-daysAgo), by }));

  apply('app-1', 't-tapi', 'drv-1', 's-1', 'technical', 12, { history: hist([[null, 'applied', 12, 'Aarav Mehta'], ['applied', 'shortlisted', 9, 'Rakesh Mehta'], ['shortlisted', 'aptitude', 7, 'Rakesh Mehta'], ['aptitude', 'technical', 4, 'Rakesh Mehta']]) });
  apply('app-2', 't-tapi', 'drv-1', 's-4', 'shortlisted', 10, { history: hist([[null, 'applied', 10, 'Ishita Patel'], ['applied', 'shortlisted', 6, 'Rakesh Mehta']]) });
  apply('app-3', 't-tapi', 'drv-2', 's-2', 'offer_extended', 14, { offer: { ctc: 8.5, extendedAt: iso(-3), respondedAt: null, accepted: null }, history: hist([[null, 'applied', 14, 'Diya Shah'], ['applied', 'shortlisted', 11, 'Rakesh Mehta'], ['shortlisted', 'aptitude', 9, 'Rakesh Mehta'], ['aptitude', 'technical', 6, 'Rakesh Mehta'], ['technical', 'hr', 4, 'Rakesh Mehta'], ['hr', 'offer_extended', 3, 'Rakesh Mehta']]) });
  apply('app-4', 't-tapi', 'drv-2', 's-6', 'offer_accepted', 20, { offer: { ctc: 8.5, extendedAt: iso(-8), respondedAt: iso(-6), accepted: true }, history: hist([[null, 'applied', 20, 'Meera Trivedi'], ['applied', 'shortlisted', 17, 'Rakesh Mehta'], ['shortlisted', 'technical', 12, 'Rakesh Mehta'], ['technical', 'hr', 9, 'Rakesh Mehta'], ['hr', 'offer_extended', 8, 'Rakesh Mehta'], ['offer_extended', 'offer_accepted', 6, 'Meera Trivedi']]) });
  apply('app-5', 't-tapi', 'drv-3', 's-5', 'rejected', 16, { history: hist([[null, 'applied', 16, 'Kunal Joshi'], ['applied', 'shortlisted', 13, 'Rakesh Mehta'], ['shortlisted', 'rejected', 11, 'Rakesh Mehta']]) });
  apply('app-6', 't-tapi', 'drv-3', 's-3', 'aptitude', 8, { history: hist([[null, 'applied', 8, 'Rohan Desai'], ['applied', 'shortlisted', 5, 'Rakesh Mehta'], ['shortlisted', 'aptitude', 2, 'Rakesh Mehta']]) });
  apply('app-7', 't-tapi', 'drv-4', 's-4', 'hr', 15, { history: hist([[null, 'applied', 15, 'Ishita Patel'], ['applied', 'shortlisted', 12, 'Rakesh Mehta'], ['shortlisted', 'technical', 8, 'Rakesh Mehta'], ['technical', 'hr', 3, 'Rakesh Mehta']]) });
  apply('app-8', 't-tapi', 'drv-4', 's-1', 'applied', 5, {});
  apply('app-9', 't-tapi', 'drv-2', 's-3', 'shortlisted', 7, { history: hist([[null, 'applied', 7, 'Rohan Desai'], ['applied', 'shortlisted', 3, 'Rakesh Mehta']]) });
  apply('app-10', 't-tapi', 'drv-5', 's-8', 'offer_accepted', 25, { offer: { ctc: 7.5, extendedAt: iso(-10), respondedAt: iso(-8), accepted: true }, history: hist([[null, 'applied', 25, 'Sara Qureshi'], ['applied', 'shortlisted', 22, 'Rakesh Mehta'], ['shortlisted', 'technical', 18, 'Rakesh Mehta'], ['technical', 'hr', 14, 'Rakesh Mehta'], ['hr', 'offer_extended', 10, 'Rakesh Mehta'], ['offer_extended', 'offer_accepted', 8, 'Sara Qureshi']]) });
  apply('app-11', 't-narmada', 'drv-6', 's-10', 'shortlisted', 9, { history: hist([[null, 'applied', 9, 'Ananya Iyer'], ['applied', 'shortlisted', 5, 'Sneha Kulkarni']]) });
  apply('app-12', 't-narmada', 'drv-7', 's-9', 'applied', 6, {});
  apply('app-13', 't-dumas', 'drv-8', 's-14', 'technical', 11, { history: hist([[null, 'applied', 11, 'Kiara Fernandes'], ['applied', 'shortlisted', 8, 'Farhan Sheikh'], ['shortlisted', 'technical', 3, 'Farhan Sheikh']]) });
  apply('app-14', 't-dumas', 'drv-8', 's-16', 'applied', 4, {});

  // A fuller college: more drives open and closed, and applications spread across
  // every stage so the pipeline, the lists and the assistant all have real volume.
  drive('drv-11', 't-tapi', 'c-lumen', 'Full Stack Developer', 11, 7.0, 1, ['CSE', 'IT'], [{ skillId: 'sk-js', minScore: 65 }], 'open', iso(32), 'u-rec-nexa', 3, 'Software', 65);
  drive('drv-12', 't-tapi', 'c-corevia', 'Data Scientist', 16, 8.0, 0, ['CSE'], [{ skillId: 'sk-py', minScore: 80 }], 'open', iso(35), 'u-rec-zeta', 2, 'IT', 80);
  drive('drv-13', 't-tapi', 'c-brightline', 'Business Analyst', 9.5, 6.5, 2, ['CSE', 'IT', 'ECE', 'MECH'], [], 'open', iso(19), 'u-rec-nexa', 2, 'Finance');
  drive('drv-14', 't-tapi', 'c-quantel', 'DevOps Engineer', 12.5, 7.0, 1, ['CSE', 'IT'], [{ skillId: 'sk-testing', minScore: 60 }], 'closed', iso(-12), 'u-rec-nexa', 2, 'Core Engineering');
  drive('drv-15', 't-narmada', 'c-zeta', 'QA Analyst', 7, 6.0, 2, ['CSE', 'IT', 'ECE'], [], 'open', iso(23), 'u-rec-zeta', 2, 'Core Engineering');

  apply('app-15', 't-tapi', 'drv-11', 's-19', 'technical', 9, { history: hist([[null, 'applied', 9, 'Parth Desai'], ['applied', 'shortlisted', 6, 'Rakesh Mehta'], ['shortlisted', 'technical', 2, 'Rakesh Mehta']]) });
  apply('app-16', 't-tapi', 'drv-11', 's-20', 'shortlisted', 7, { history: hist([[null, 'applied', 7, 'Riya Mehta'], ['applied', 'shortlisted', 3, 'Rakesh Mehta']]) });
  apply('app-17', 't-tapi', 'drv-11', 's-24', 'applied', 3, {});
  apply('app-18', 't-tapi', 'drv-12', 's-24', 'hr', 13, { history: hist([[null, 'applied', 13, 'Jiya Kothari'], ['applied', 'shortlisted', 10, 'Rakesh Mehta'], ['shortlisted', 'technical', 6, 'Rakesh Mehta'], ['technical', 'hr', 2, 'Rakesh Mehta']]) });
  apply('app-19', 't-tapi', 'drv-12', 's-4', 'offer_extended', 11, { offer: { ctc: 16, extendedAt: iso(-2), respondedAt: null, accepted: null }, history: hist([[null, 'applied', 11, 'Ishita Patel'], ['applied', 'shortlisted', 9, 'Rakesh Mehta'], ['shortlisted', 'technical', 5, 'Rakesh Mehta'], ['technical', 'hr', 3, 'Rakesh Mehta'], ['hr', 'offer_extended', 2, 'Rakesh Mehta']]) });
  apply('app-20', 't-tapi', 'drv-12', 's-23', 'shortlisted', 8, { history: hist([[null, 'applied', 8, 'Sneha Bhalala'], ['applied', 'shortlisted', 4, 'Rakesh Mehta']]) });
  apply('app-21', 't-tapi', 'drv-13', 's-21', 'offer_accepted', 18, { offer: { ctc: 9.5, extendedAt: iso(-9), respondedAt: iso(-7), accepted: true }, history: hist([[null, 'applied', 18, 'Harsh Chauhan'], ['applied', 'shortlisted', 15, 'Rakesh Mehta'], ['shortlisted', 'technical', 11, 'Rakesh Mehta'], ['technical', 'hr', 9, 'Rakesh Mehta'], ['hr', 'offer_extended', 8, 'Rakesh Mehta'], ['offer_extended', 'offer_accepted', 7, 'Harsh Chauhan']]) });
  apply('app-22', 't-tapi', 'drv-13', 's-25', 'rejected', 15, { history: hist([[null, 'applied', 15, 'Manav Rana'], ['applied', 'shortlisted', 12, 'Rakesh Mehta'], ['shortlisted', 'rejected', 10, 'Rakesh Mehta']]) });
  apply('app-23', 't-tapi', 'drv-13', 's-26', 'applied', 5, {});
  apply('app-24', 't-tapi', 'drv-14', 's-1', 'offer_accepted', 22, { offer: { ctc: 12.5, extendedAt: iso(-14), respondedAt: iso(-13), accepted: true }, history: hist([[null, 'applied', 22, 'Aarav Mehta'], ['applied', 'shortlisted', 19, 'Rakesh Mehta'], ['shortlisted', 'technical', 16, 'Rakesh Mehta'], ['technical', 'hr', 15, 'Rakesh Mehta'], ['hr', 'offer_extended', 14, 'Rakesh Mehta'], ['offer_extended', 'offer_accepted', 13, 'Aarav Mehta']]) });
  apply('app-25', 't-tapi', 'drv-14', 's-27', 'rejected', 20, { history: hist([[null, 'applied', 20, 'Dhruv Pandya'], ['applied', 'rejected', 17, 'Rakesh Mehta']]) });
  apply('app-26', 't-tapi', 'drv-3', 's-28', 'shortlisted', 6, { history: hist([[null, 'applied', 6, 'Anjali Solanki'], ['applied', 'shortlisted', 2, 'Rakesh Mehta']]) });
  apply('app-27', 't-tapi', 'drv-9', 's-2', 'technical', 10, { history: hist([[null, 'applied', 10, 'Diya Shah'], ['applied', 'shortlisted', 7, 'Rakesh Mehta'], ['shortlisted', 'technical', 3, 'Rakesh Mehta']]) });
  apply('app-28', 't-tapi', 'drv-9', 's-6', 'applied', 2, {});
  apply('app-29', 't-tapi', 'drv-10', 's-7', 'applied', 4, {});
  apply('app-30', 't-narmada', 'drv-15', 's-29', 'shortlisted', 8, { history: hist([[null, 'applied', 8, 'Karan Modi'], ['applied', 'shortlisted', 4, 'Sneha Kulkarni']]) });
  apply('app-31', 't-narmada', 'drv-15', 's-30', 'applied', 6, {});
  apply('app-32', 't-dumas', 'drv-8', 's-32', 'shortlisted', 9, { history: hist([[null, 'applied', 9, 'Zoya Sheikh'], ['applied', 'shortlisted', 5, 'Farhan Sheikh']]) });

  db.rounds = [
    { id: nextId('rnd'), tenantId: 't-tapi', applicationId: 'app-1', stageName: 'technical', scheduledAt: iso(2, 11), interviewerName: 'Vikram Joshi', score: null, feedback: '', result: 'pending', mode: 'video', slots: [iso(2, 11), iso(2, 15), iso(3, 10)] },
    { id: nextId('rnd'), tenantId: 't-tapi', applicationId: 'app-7', stageName: 'hr', scheduledAt: iso(1, 16), interviewerName: 'Nikhil Rao', score: null, feedback: '', result: 'pending', mode: 'video', slots: [iso(1, 16), iso(2, 12)] },
    { id: nextId('rnd'), tenantId: 't-tapi', applicationId: 'app-4', stageName: 'technical', scheduledAt: iso(-12, 11), interviewerName: 'Vikram Joshi', score: 82, feedback: 'Strong SQL joins, clear on indexing trade-offs.', result: 'pass', mode: 'onsite', slots: [] },
    { id: nextId('rnd'), tenantId: 't-tapi', applicationId: 'app-3', stageName: 'technical', scheduledAt: iso(-6, 11), interviewerName: 'Vikram Joshi', score: 76, feedback: 'Good analytics reasoning, weak on window functions.', result: 'pass', mode: 'video', slots: [] },
    { id: nextId('rnd'), tenantId: 't-dumas', applicationId: 'app-13', stageName: 'technical', scheduledAt: iso(3, 14), interviewerName: 'Nikhil Rao', score: null, feedback: '', result: 'pending', mode: 'portfolio review', slots: [iso(3, 14), iso(4, 11)] },
  ];

  // Support and complaint tickets: one college request worked by the cell and the
  // platform together, one complaint that only the platform may see, one closed.
  const seedNotify = (userId, n) => db.notifications.push({ id: nextId('ntf'), userId, tenantId: n.tenantId || null, title: n.title, body: n.body || '', kind: 'info', link: n.link || '', createdAt: new Date().toISOString(), readAt: null });
  const ticket = (over) => {
    const base = {
      id: nextId('tkt'), tenantId: null, raisedByUserId: null, raisedByName: '', raisedByRole: 'student',
      category: 'other', audience: 'admin', subject: '', detail: '',
      aboutType: 'none', aboutId: null, aboutLabel: '', targetUserId: null,
      status: 'open', messages: [], events: [], createdAt: iso(-3, 11), updatedAt: iso(-3, 11),
      resolvedAt: null, resolvedBy: null,
    };
    const t = { ...base, ...over };
    t.messages = t.messages.map((m) => ({ id: nextId('tmsg'), kind: m.kind || 'reply', ...m }));
    t.events = t.events.map((e) => ({ id: nextId('tev'), ...e }));
    return t;
  };

  const tktCgpa = ticket({
    tenantId: 't-tapi', raisedByUserId: 'u-stu-1', raisedByName: 'Aarav Mehta', raisedByRole: 'student',
    category: 'eligibility', audience: 'college',
    subject: 'Marksheet approved but CGPA still shows pending',
    detail: 'My marksheet was approved last week but the profile still says CGPA pending, and I cannot apply to two drives because of it. Roll number TIT2027001.',
    aboutType: 'college', aboutId: 't-tapi', aboutLabel: 'Tapi Institute of Technology',
    status: 'in_progress', createdAt: iso(-3, 11), updatedAt: iso(-1, 15),
    messages: [
      { authorUserId: 'u-stu-1', authorName: 'Aarav Mehta', authorRole: 'student', kind: 'detail', body: 'My marksheet was approved last week but the profile still says CGPA pending, and I cannot apply to two drives because of it. Roll number TIT2027001.', createdAt: iso(-3, 11) },
      { authorUserId: 'u-tpo-t-tapi', authorName: 'Rakesh Mehta', authorRole: 'tpo', body: 'Checking this with the verification queue today. Your marksheet is in the approved list, so it should clear by evening.', createdAt: iso(-1, 15) },
    ],
    events: [
      { at: iso(-3, 11), actorUserId: 'u-stu-1', actorName: 'Aarav Mehta', actorRole: 'student', action: 'created', note: 'Raised as "Eligibility or verification"' },
      { at: iso(-1, 15), actorUserId: 'u-tpo-t-tapi', actorName: 'Rakesh Mehta', actorRole: 'tpo', action: 'replied', note: '' },
    ],
  });

  const tktRecruiter = ticket({
    tenantId: 't-tapi', raisedByUserId: 'u-stu-2', raisedByName: 'Diya Shah', raisedByRole: 'student',
    category: 'recruiter_money', audience: 'admin', priority: 'high',
    subject: 'Recruiter asked for a payment before the interview',
    detail: 'The recruiter for the Nexa Analytics drive asked me on a call to pay 2,000 rupees for "profile processing" before the technical round. I have the chat screenshot if you need it.',
    aboutType: 'recruiter', aboutId: 'u-rec-nexa', aboutLabel: 'Nikhil Rao · Nexa Analytics',
    targetUserId: 'u-rec-nexa',
    status: 'open', createdAt: iso(-2, 9), updatedAt: iso(-2, 9),
    messages: [
      { authorUserId: 'u-stu-2', authorName: 'Diya Shah', authorRole: 'student', kind: 'detail', body: 'The recruiter for the Nexa Analytics drive asked me on a call to pay 2,000 rupees for "profile processing" before the technical round. I have the chat screenshot if you need it.', createdAt: iso(-2, 9) },
    ],
    events: [{ at: iso(-2, 9), actorUserId: 'u-stu-2', actorName: 'Diya Shah', actorRole: 'student', action: 'created', note: 'Raised as "Complaint about a recruiter"' }],
  });

  const tktFees = ticket({
    tenantId: 't-tapi', raisedByUserId: 'u-stu-4', raisedByName: 'Ishita Patel', raisedByRole: 'student',
    category: 'fees', audience: 'college',
    subject: 'Receipt for the placement fee is missing',
    detail: 'I paid the placement fee on the 12th and the receipt is not showing in my payments page.',
    aboutType: 'college', aboutId: 't-tapi', aboutLabel: 'Tapi Institute of Technology',
    status: 'resolved', createdAt: iso(-9, 12), updatedAt: iso(-7, 10), resolvedAt: iso(-7, 10), resolvedBy: 'Rakesh Mehta',
    messages: [
      { authorUserId: 'u-stu-4', authorName: 'Ishita Patel', authorRole: 'student', kind: 'detail', body: 'I paid the placement fee on the 12th and the receipt is not showing in my payments page.', createdAt: iso(-9, 12) },
      { authorUserId: 'u-tpo-t-tapi', authorName: 'Rakesh Mehta', authorRole: 'tpo', body: 'The payment came through on the 12th; the receipt is now in your payments page. Marking this resolved.', createdAt: iso(-7, 10) },
    ],
    events: [
      { at: iso(-9, 12), actorUserId: 'u-stu-4', actorName: 'Ishita Patel', actorRole: 'student', action: 'created', note: 'Raised as "College fees or plan billing"' },
      { at: iso(-7, 10), actorUserId: 'u-tpo-t-tapi', actorName: 'Rakesh Mehta', actorRole: 'tpo', action: 'replied', note: '' },
      { at: iso(-7, 10), actorUserId: 'u-tpo-t-tapi', actorName: 'Rakesh Mehta', actorRole: 'tpo', action: 'status', note: 'Marked resolved' },
    ],
  });
  const tktMentor = ticket({
    tenantId: null, raisedByUserId: 'u-stu-2', raisedByName: 'Diya Shah', raisedByRole: 'student',
    category: 'mentor_reschedule', audience: 'admin', priority: 'high',
    subject: 'Mentor moved my session three times',
    detail: 'I booked and paid for a session with Sneha Iyer and it has been moved three times, twice on the same day. I have not had the session yet.',
    aboutType: 'mentor', aboutId: 'u-ment-1', aboutLabel: 'Sneha Iyer',
    targetUserId: 'u-ment-1',
    status: 'open', createdAt: iso(-1, 18), updatedAt: iso(-1, 18),
    messages: [
      { authorUserId: 'u-stu-2', authorName: 'Diya Shah', authorRole: 'student', kind: 'detail', body: 'I booked and paid for a session with Sneha Iyer and it has been moved three times, twice on the same day. I have not had the session yet.', createdAt: iso(-1, 18) },
    ],
    events: [{ at: iso(-1, 18), actorUserId: 'u-stu-2', actorName: 'Diya Shah', actorRole: 'student', action: 'created', note: 'Raised as "Mentor keeps rescheduling sessions"' }],
  });
  db.tickets.push(tktCgpa, tktRecruiter, tktFees, tktMentor);

  // Mentor sessions, so the platform's activity panel counts real bookings. One mentor
  // has moved a session three times in the last month, which flags the account.
  const booking = (id, mentorId, studentUserId, startsAt, status, reschedules = [], extra = {}) => ({
    id, tenantId: null, mentorId, studentUserId, slotId: `${mentorId}-${id}`,
    startsAt, minutes: 45, amount: 900, currency: 'INR', status,
    paymentRef: `SIM-PAY-${id}`, note: '', createdAt: startsAt,
    studentJoinedAt: status === 'RELEASED' ? startsAt : null,
    mentorJoinedAt: status === 'RELEASED' ? startsAt : null,
    settledAt: status === 'RELEASED' ? startsAt : null, reason: extra.reason || null,
    reschedules, ...extra,
  });
  db.bookings.push(
    booking('bkg-seed-1', 'men-1', 'u-stu-2', iso(-10, 11), 'RELEASED', [
      { at: iso(-14, 9), from: iso(-12, 11), to: iso(-10, 11), reason: 'Interview clash', by: 'Sneha Iyer' },
      { at: iso(-11, 16), from: iso(-9, 11), to: iso(-10, 11), reason: 'Travel', by: 'Sneha Iyer' },
      { at: iso(-6, 10), from: iso(-4, 15), to: iso(-3, 15), reason: 'Moved again', by: 'Sneha Iyer' },
    ]),
    booking('bkg-seed-2', 'men-1', 'u-stu-4', iso(-2, 16), 'CANCELLED', [], { reason: 'Student cancelled' }),
    booking('bkg-seed-3', 'men-2', 'u-stu-1', iso(-8, 12), 'RELEASED', []),
    booking('bkg-seed-4', 'men-2', 'u-stu-3', iso(3, 11), 'HELD', []),
  );
  seedNotify('u-tpo-t-tapi', { title: `New college request: ${tktCgpa.subject}`, body: 'Aarav Mehta raised "Eligibility or verification".', kind: 'info', link: `/support?ticket=${tktCgpa.id}`, tenantId: 't-tapi' });
  seedNotify('u-admin', { title: `New college request: ${tktCgpa.subject}`, body: 'Aarav Mehta raised "Eligibility or verification".', kind: 'info', link: `/support?ticket=${tktCgpa.id}`, tenantId: 't-tapi' });
  seedNotify('u-admin', { title: `New platform request: ${tktRecruiter.subject}`, body: 'Diya Shah raised "Recruiter asked for money after the offer".', kind: 'info', link: `/support?ticket=${tktRecruiter.id}`, tenantId: 't-tapi' });
  seedNotify('u-admin', { title: `New platform request: ${tktMentor.subject}`, body: 'Diya Shah raised "Mentor keeps rescheduling sessions".', kind: 'info', link: `/support?ticket=${tktMentor.id}`, tenantId: null });

  audit({ tenantId: 't-tapi', actorUserId: 'u-tpo-t-tapi', action: 'drive.posted', entityType: 'drive', entityId: 'drv-1', metadata: { company: 'Zeta Systems', role: 'Backend Engineer' } });
  audit({ tenantId: 't-tapi', actorUserId: 'u-tpo-t-tapi', action: 'skill.verified', entityType: 'student_skill', entityId: 's-1', metadata: { skill: 'Python', student: 'Aarav Mehta' } });
  audit({ tenantId: 't-tapi', actorUserId: 'u-tpo-t-tapi', action: 'application.stage_changed', entityType: 'application', entityId: 'app-4', metadata: { from: 'offer_extended', to: 'offer_accepted', student: 'Meera Trivedi' } });
  audit({ tenantId: 't-tapi', actorUserId: 'u-admin', action: 'tenant.provisioned', entityType: 'tenant', entityId: 't-tapi', metadata: { plan: 'Pro' } });
  return db;
}
