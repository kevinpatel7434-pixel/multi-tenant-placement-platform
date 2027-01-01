// Aptitude test and coding practice: paper delivery, grading, scorecard and leaderboard.
// Mounted on the v1 router in routes.js so it shares the session middleware.
import { db, nextId, findStudentByUser, findTenant } from './store.js';
import { APTITUDE_SECTIONS, APTITUDE_BANK, SECTION_MINUTES, findAptitudeQuestion } from './aptitude-bank.js';
import { CODING_PROBLEMS, CODING_LANGUAGES, LANGUAGE_LABELS, publicProblem, findProblem } from './coding-bank.js';

const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const round1 = (n) => Math.round(n * 10) / 10;

/** The paper as the browser sees it: no answers, no expected outputs. */
function paperFor() {
  return {
    sections: APTITUDE_SECTIONS.map((section) => ({
      name: section,
      minutes: SECTION_MINUTES[section],
      questions: APTITUDE_BANK[section].map((row, index) => ({
        id: `${section}-${index + 1}`,
        section,
        topic: row[0],
        prompt: row[1],
        options: row[2],
      })),
    })),
    totalQuestions: APTITUDE_SECTIONS.reduce((sum, s) => sum + APTITUDE_BANK[s].length, 0),
    totalMinutes: APTITUDE_SECTIONS.reduce((sum, s) => sum + SECTION_MINUTES[s], 0),
  };
}

/** Rank among every student of the same college who has taken the test. */
function leaderboardFor(tenantId, studentId) {
  const best = new Map(); // studentId -> best accuracy
  for (const attempt of db.aptitudeAttempts) {
    if (attempt.tenantId !== tenantId) continue;
    const current = best.get(attempt.studentId);
    if (current == null || attempt.accuracy > current) best.set(attempt.studentId, attempt.accuracy);
  }
  const mine = best.get(studentId);
  const ranked = best.size;
  if (mine == null) return { rank: null, totalRanked: ranked };
  let ahead = 0;
  for (const [id, score] of best) if (id !== studentId && score > mine) ahead += 1;
  return { rank: ahead + 1, totalRanked: ranked };
}

function scorecardOf(attempt) {
  const perSection = APTITUDE_SECTIONS.map((section) => {
    const rows = attempt.questions.filter((q) => q.section === section);
    const correct = rows.filter((q) => q.correct).length;
    return {
      section,
      total: rows.length,
      attempted: rows.filter((q) => q.choice != null).length,
      correct,
      accuracy: pct(correct, rows.length),
    };
  });
  const topics = new Map();
  for (const q of attempt.questions) {
    const key = `${q.section}:${q.topic}`;
    const row = topics.get(key) || { section: q.section, topic: q.topic, total: 0, correct: 0, wrong: 0 };
    row.total += 1;
    if (q.correct) row.correct += 1;
    else row.wrong += 1;
    topics.set(key, row);
  }
  const weakTopics = [...topics.values()]
    .filter((t) => t.wrong > 0)
    .map((t) => ({ ...t, accuracy: pct(t.correct, t.total) }))
    .sort((a, b) => b.wrong - a.wrong || a.topic.localeCompare(b.topic))
    .slice(0, 6);
  const board = leaderboardFor(attempt.tenantId, attempt.studentId);
  const college = findTenant(attempt.tenantId);
  return {
    attemptId: attempt.id,
    submittedAt: attempt.submittedAt,
    startedAt: attempt.startedAt,
    endedAt: attempt.endedAt,
    durationSeconds: attempt.durationSeconds,
    overall: {
      total: attempt.total,
      attempted: attempt.attempted,
      correct: attempt.correct,
      wrong: attempt.attempted - attempt.correct,
      accuracy: attempt.accuracy,
    },
    perSection,
    weakTopics,
    rank: board.rank,
    totalRanked: board.totalRanked,
    collegeName: college ? college.name : '',
    questions: attempt.questions.map((q) => ({
      id: q.id, section: q.section, topic: q.topic, choice: q.choice, correct: q.correct, seconds: q.seconds,
    })),
  };
}

export function aptitudeRoutes(api, { authenticate, requireRole, requireActivePlan }) {
  // ---------------------------------------------------------------- aptitude paper
  api.get('/aptitude/paper', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
    const student = findStudentByUser(req.user.id);
    if (!student) return res.status(404).json({ error: 'Unknown student' });
    const last = [...db.aptitudeAttempts].reverse().find((a) => a.studentId === student.id);
    res.json({
      paper: paperFor(),
      lastAttempt: last ? { attemptId: last.id, submittedAt: last.submittedAt, accuracy: last.accuracy } : null,
    });
  });

  // ---------------------------------------------------------------- submit a test
  // Correctness is decided here from the bank; the browser only sends what the
  // student picked, so a hand-edited payload cannot award marks.
  api.post('/aptitude/attempts', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
    const student = findStudentByUser(req.user.id);
    if (!student) return res.status(404).json({ error: 'Unknown student' });
    const body = req.body || {};
    const answers = Array.isArray(body.answers) ? body.answers : [];
    if (!answers.length) return res.status(400).json({ error: 'No answers were submitted.' });

    const questions = [];
    for (const answer of answers) {
      const question = findAptitudeQuestion(String(answer.id || ''));
      if (!question) continue;
      const choice = answer.choice == null || answer.choice === '' ? null : Number(answer.choice);
      const picked = Number.isInteger(choice) && choice >= 0 && choice < question.options.length ? choice : null;
      questions.push({
        id: question.id,
        section: question.section,
        topic: question.topic,
        choice: picked,
        correct: picked != null && picked === question.answer,
        seconds: Math.max(0, Math.min(3600, Number(answer.seconds) || 0)),
      });
    }
    if (!questions.length) return res.status(400).json({ error: 'None of the submitted questions were recognised.' });

    const total = questions.length;
    const attempted = questions.filter((q) => q.choice != null).length;
    const correct = questions.filter((q) => q.correct).length;
    const startedAt = body.startedAt ? new Date(body.startedAt).toISOString() : null;
    const endedAt = body.endedAt ? new Date(body.endedAt).toISOString() : new Date().toISOString();
    const attempt = {
      id: nextId('apt'),
      tenantId: student.tenantId,
      studentId: student.id,
      userId: req.user.id,
      startedAt,
      endedAt,
      submittedAt: new Date().toISOString(),
      durationSeconds: startedAt ? Math.max(0, Math.round((new Date(endedAt) - new Date(startedAt)) / 1000)) : null,
      total,
      attempted,
      correct,
      accuracy: pct(correct, total),
      questions,
    };
    db.aptitudeAttempts.push(attempt);

    // The profile's general aptitude block is fed from the same numbers the
    // scorecard shows, so the two screens can never disagree.
    const card = scorecardOf(attempt);
    const sectionScore = (name) => card.perSection.find((s) => s.section === name)?.accuracy ?? null;
    student.generalAptitude = {
      score: attempt.accuracy,
      quantitative: sectionScore('Quant'),
      logical: sectionScore('Logical'),
      verbal: sectionScore('Verbal'),
      takenAt: attempt.submittedAt,
    };
    res.status(201).json({ scorecard: card });
  });

  api.get('/aptitude/scorecard/:attemptId', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
    const student = findStudentByUser(req.user.id);
    if (!student) return res.status(404).json({ error: 'Unknown student' });
    const attempt = db.aptitudeAttempts.find((a) => a.id === req.params.attemptId && a.studentId === student.id);
    if (!attempt) return res.status(404).json({ error: 'No scorecard for that attempt' });
    res.json({ scorecard: scorecardOf(attempt) });
  });

  api.get('/aptitude/history', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
    const student = findStudentByUser(req.user.id);
    if (!student) return res.status(404).json({ error: 'Unknown student' });
    const rows = db.aptitudeAttempts
      .filter((a) => a.studentId === student.id)
      .slice(-10)
      .reverse()
      .map((a) => ({ attemptId: a.id, submittedAt: a.submittedAt, accuracy: a.accuracy, correct: a.correct, total: a.total }));
    res.json({ attempts: rows });
  });

  // ---------------------------------------------------------------- coding practice
  api.get('/coding/problems', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
    res.json({
      problems: CODING_PROBLEMS.map(publicProblem),
      languages: CODING_LANGUAGES.map((id) => ({ id, label: LANGUAGE_LABELS[id], executes: id === 'javascript' })),
      // Stated once here so the page and the API agree on what runs for real.
      execution: {
        javascript: 'Runs for real in a sandboxed web worker with a time limit.',
        cpp: 'Simulated in this build: C++ cannot run in this app, so the result is a comparison against the expected output, not an execution.',
        java: 'Simulated in this build: Java cannot run in this app, so the result is a comparison against the expected output, not an execution.',
        python: 'Simulated in this build: Python cannot run in this app, so the result is a comparison against the expected output, not an execution.',
      },
    });
  });

  api.post('/coding/attempts', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
    const student = findStudentByUser(req.user.id);
    if (!student) return res.status(404).json({ error: 'Unknown student' });
    const body = req.body || {};
    const problem = findProblem(String(body.problemId || ''));
    if (!problem) return res.status(404).json({ error: 'Unknown problem' });
    const language = String(body.language || '');
    if (!CODING_LANGUAGES.includes(language)) return res.status(400).json({ error: 'Unknown language' });
    const executed = language === 'javascript';
    const verdict = ['passed', 'failed', 'simulated'].includes(body.verdict) ? body.verdict : 'failed';
    const attempt = {
      id: nextId('code'),
      tenantId: student.tenantId,
      studentId: student.id,
      userId: req.user.id,
      problemId: problem.id,
      problemTitle: problem.title,
      language,
      verdict: executed ? verdict : 'simulated',
      executed,
      simulated: !executed,
      output: typeof body.output === 'string' ? body.output.slice(0, 4000) : '',
      code: typeof body.code === 'string' ? body.code.slice(0, 20000) : '',
      submittedAt: new Date().toISOString(),
    };
    db.codingAttempts.push(attempt);
    res.status(201).json({
      attempt: {
        id: attempt.id, problemId: attempt.problemId, problemTitle: attempt.problemTitle,
        language: attempt.language, verdict: attempt.verdict, executed: attempt.executed,
        simulated: attempt.simulated, submittedAt: attempt.submittedAt,
      },
    });
  });

  api.get('/coding/attempts', authenticate, requireRole('student'), requireActivePlan, (req, res) => {
    const student = findStudentByUser(req.user.id);
    if (!student) return res.status(404).json({ error: 'Unknown student' });
    const rows = db.codingAttempts
      .filter((a) => a.studentId === student.id)
      .slice(-10)
      .reverse()
      .map((a) => ({
        id: a.id, problemId: a.problemId, problemTitle: a.problemTitle, language: a.language,
        verdict: a.verdict, executed: a.executed, submittedAt: a.submittedAt,
      }));
    res.json({ attempts: rows });
  });
}
