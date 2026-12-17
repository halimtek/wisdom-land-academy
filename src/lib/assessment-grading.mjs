// Online worksheets and tests: question validation, automatic marking, and the
// student-safe view of questions. Plain JS (no Next.js/Prisma) so it is unit tested.
//
// Question shape (stored in Assessment.questions, JSON):
//   { id, type, prompt, points, explanation?,
//     options?: string[], correct?: number      // MULTIPLE_CHOICE
//     answer?: boolean                           // TRUE_FALSE
//     accepted?: string[]                        // FILL_BLANK
//   }                                            // WRITTEN: marked by a teacher
// Student answers (AssessmentAttempt.answers): { [questionId]: number | boolean | string }

export const QUESTION_TYPES = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'FILL_BLANK', 'WRITTEN'];
export const LIMITS = {
  questions: 100, prompt: 2000, explanation: 1000, options: 6, option: 300,
  accepted: 10, acceptedLength: 200, points: 100, fillAnswer: 200, writtenAnswer: 5000,
  timeLimitMinutes: 300,
};

const ID = /^[A-Za-z0-9_-]{6,40}$/;
const newId = () => globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const fail = (error, n) => ({ ok: false, error: n ? error.replace('{n}', String(n)) : error });

/**
 * Checks and normalises the questions an author saved. Returns the clean list (with a
 * stable id for every question) and the total points, or the first problem found.
 * Error texts are English templates translated by the server (see i18n en.server).
 */
export function validateQuestions(input) {
  if (!Array.isArray(input) || input.length === 0) return fail('Add at least one question.');
  if (input.length > LIMITS.questions) return fail(`A worksheet or test can have at most ${LIMITS.questions} questions.`);
  const seen = new Set();
  const out = [];
  for (const [index, raw] of input.entries()) {
    const n = index + 1;
    if (!raw || typeof raw !== 'object') return fail('Question {n} is not valid.', n);
    const type = raw.type;
    if (!QUESTION_TYPES.includes(type)) return fail('Question {n} is not valid.', n);
    const prompt = text(raw.prompt, LIMITS.prompt);
    if (!prompt) return fail('Question {n}: add the question text.', n);
    const points = Number(raw.points ?? 1);
    if (!Number.isInteger(points) || points < 1 || points > LIMITS.points) return fail('Question {n}: points must be a whole number from 1 to 100.', n);
    let id = typeof raw.id === 'string' && ID.test(raw.id) && !seen.has(raw.id) ? raw.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    const question = { id, type, prompt, points };
    const explanation = text(raw.explanation, LIMITS.explanation);
    if (explanation) question.explanation = explanation;

    if (type === 'MULTIPLE_CHOICE') {
      const options = Array.isArray(raw.options) ? raw.options.map((o) => text(o, LIMITS.option)) : [];
      if (options.length < 2 || options.length > LIMITS.options || options.some((o) => !o)) return fail('Question {n}: give 2 to 6 answer choices, none empty.', n);
      if (new Set(options.map(normalizeText)).size !== options.length) return fail('Question {n}: two answer choices are the same.', n);
      const correct = Number(raw.correct);
      if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) return fail('Question {n}: choose the correct answer.', n);
      Object.assign(question, { options, correct });
    } else if (type === 'TRUE_FALSE') {
      if (typeof raw.answer !== 'boolean') return fail('Question {n}: choose True or False as the correct answer.', n);
      question.answer = raw.answer;
    } else if (type === 'FILL_BLANK') {
      const accepted = [...new Set((Array.isArray(raw.accepted) ? raw.accepted : []).map((a) => text(a, LIMITS.acceptedLength)).filter(Boolean))];
      if (accepted.length === 0 || accepted.length > LIMITS.accepted) return fail('Question {n}: add 1 to 10 accepted answers.', n);
      question.accepted = accepted;
    }
    out.push(question);
  }
  return { ok: true, value: out, totalPoints: out.reduce((sum, q) => sum + q.points, 0) };
}

/**
 * True when two question lists are the same, ignoring key order inside each question
 * (the database's JSONB storage reorders keys).
 */
export function sameQuestions(a, b) {
  const canonical = (value) => JSON.stringify(value, (_key, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v));
  return canonical(a) === canonical(b);
}

/** Questions as students see them: never the correct answers or explanations. */
export function publicQuestions(questions) {
  return questions.map(({ id, type, prompt, points, options }) => (options ? { id, type, prompt, points, options } : { id, type, prompt, points }));
}

/**
 * Normalises a typed answer for comparison: Unicode NFC, case, spacing and
 * trailing punctuation do not matter ("  Addis  Ababa. " = "addis ababa").
 */
export function normalizeText(value) {
  return String(value ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.!?።፧؟]+$/u, '').trim();
}

/** Keeps only well-formed answers to known questions (anything else is dropped). */
export function cleanAnswers(questions, answers) {
  const out = {};
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return out;
  for (const q of questions) {
    const value = answers[q.id];
    if (value === undefined || value === null || value === '') continue;
    if (q.type === 'MULTIPLE_CHOICE' && Number.isInteger(value) && value >= 0 && value < q.options.length) out[q.id] = value;
    else if (q.type === 'TRUE_FALSE' && typeof value === 'boolean') out[q.id] = value;
    else if (q.type === 'FILL_BLANK' && typeof value === 'string' && value.trim()) out[q.id] = value.slice(0, LIMITS.fillAnswer);
    else if (q.type === 'WRITTEN' && typeof value === 'string' && value.trim()) out[q.id] = value.slice(0, LIMITS.writtenAnswer);
  }
  return out;
}

/** Marks one answer. Written answers wait for the teacher (`pending`). */
export function markAnswer(question, value) {
  if (question.type === 'WRITTEN') return value === undefined ? { points: 0, correct: false } : { points: 0, pending: true };
  let correct = false;
  if (question.type === 'MULTIPLE_CHOICE') correct = value === question.correct;
  else if (question.type === 'TRUE_FALSE') correct = value === question.answer;
  else if (question.type === 'FILL_BLANK') correct = typeof value === 'string' && question.accepted.some((a) => normalizeText(a) === normalizeText(value));
  return { points: correct ? question.points : 0, correct };
}

/** Marks a submitted attempt. An empty written answer scores 0 and needs no marking. */
export function gradeAttempt(questions, answers) {
  const clean = cleanAnswers(questions, answers);
  const marks = {};
  for (const q of questions) marks[q.id] = markAnswer(q, clean[q.id]);
  return summarize(questions, marks);
}

/**
 * Applies a teacher's marks for written answers: { [questionId]: { points, feedback? } }.
 * Points are clamped to 0…question points. Other questions keep their automatic marks.
 */
export function applyTeacherMarks(questions, marks, teacherMarks) {
  const next = { ...(marks ?? {}) };
  for (const q of questions) {
    if (q.type !== 'WRITTEN') continue;
    const given = teacherMarks?.[q.id];
    if (!given) continue;
    const points = Number(given.points);
    if (!Number.isFinite(points)) continue;
    const clamped = Math.min(q.points, Math.max(0, Math.round(points * 2) / 2));
    const feedback = text(given.feedback, LIMITS.explanation);
    next[q.id] = { points: clamped, correct: clamped === q.points, ...(feedback ? { feedback } : {}) };
  }
  return summarize(questions, next);
}

function summarize(questions, marks) {
  let score = 0;
  let needsMarking = false;
  for (const q of questions) {
    const mark = marks[q.id] ?? { points: 0, correct: false };
    marks[q.id] = mark;
    if (mark.pending) needsMarking = true;
    score += mark.points || 0;
  }
  return { marks, score, maxScore: questions.reduce((sum, q) => sum + q.points, 0), needsMarking };
}

/** 'upcoming' before opensAt, 'closed' after closesAt, otherwise 'open'. */
export function availability(assessment, now = new Date()) {
  if (assessment.opensAt && now < new Date(assessment.opensAt)) return 'upcoming';
  if (assessment.closesAt && now >= new Date(assessment.closesAt)) return 'closed';
  return 'open';
}

/** When a timed test must be handed in: the time limit or the closing time, whichever is first. */
export function attemptDeadline(startedAt, timeLimitMinutes, closesAt) {
  const limits = [];
  if (timeLimitMinutes) limits.push(new Date(startedAt).getTime() + timeLimitMinutes * 60_000);
  if (closesAt) limits.push(new Date(closesAt).getTime());
  return limits.length ? new Date(Math.min(...limits)) : null;
}

/** Score as a whole-number percentage (0 when there are no points). */
export function percent(score, maxScore) {
  return maxScore > 0 ? Math.round(((score ?? 0) / maxScore) * 100) : 0;
}

/**
 * What a student may see after submitting. Worksheets always show the correct
 * answers and explanations; tests show them only once the test has closed.
 */
export function studentReview(questions, answers, marks, { showAnswers }) {
  return questions.map((q) => {
    const mark = marks?.[q.id] ?? { points: 0 };
    const item = { ...publicQuestions([q])[0], response: answers?.[q.id] ?? null, mark };
    if (showAnswers) {
      if (q.type === 'MULTIPLE_CHOICE') item.correct = q.correct;
      if (q.type === 'TRUE_FALSE') item.correct = q.answer;
      if (q.type === 'FILL_BLANK') item.correct = q.accepted;
      if (q.explanation) item.explanation = q.explanation;
    }
    return item;
  });
}
