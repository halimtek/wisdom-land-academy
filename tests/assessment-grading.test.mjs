import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTeacherMarks, attemptDeadline, sameQuestions, availability, cleanAnswers, gradeAttempt, normalizeText, percent, publicQuestions, studentReview, validateQuestions,
} from '../src/lib/assessment-grading.mjs';

const sample = [
  { id: 'q-choice01', type: 'MULTIPLE_CHOICE', prompt: '2 + 2 = ?', points: 2, options: ['3', '4', '5'], correct: 1, explanation: 'Two pairs.' },
  { id: 'q-truefls1', type: 'TRUE_FALSE', prompt: 'The sun is a star.', points: 1, answer: true },
  { id: 'q-fillbln1', type: 'FILL_BLANK', prompt: 'Capital of Ethiopia', points: 1, accepted: ['Addis Ababa', 'Finfinne', 'አዲስ አበባ'] },
  { id: 'q-written1', type: 'WRITTEN', prompt: 'Describe your school.', points: 5 },
];

test('validateQuestions accepts all four types and totals the points', () => {
  const r = validateQuestions(sample);
  assert.equal(r.ok, true);
  assert.equal(r.totalPoints, 9);
  assert.deepEqual(r.value.map((q) => q.id), sample.map((q) => q.id), 'valid ids are kept, so answers stay linked');
});

test('validateQuestions gives a numbered, translatable reason for the first problem', () => {
  const bad = (q) => validateQuestions([sample[0], q]).error;
  assert.equal(validateQuestions([]).error, 'Add at least one question.');
  assert.equal(bad({ ...sample[0], prompt: '  ' }), 'Question 2: add the question text.');
  assert.equal(bad({ ...sample[0], options: ['only one'] }), 'Question 2: give 2 to 6 answer choices, none empty.');
  assert.equal(bad({ ...sample[0], options: ['Yes', ' yes '] }), 'Question 2: two answer choices are the same.');
  assert.equal(bad({ ...sample[0], correct: 3 }), 'Question 2: choose the correct answer.');
  assert.equal(bad({ ...sample[1], answer: 'true' }), 'Question 2: choose True or False as the correct answer.');
  assert.equal(bad({ ...sample[2], accepted: [' ', ''] }), 'Question 2: add 1 to 10 accepted answers.');
  assert.equal(bad({ ...sample[3], points: 0 }), 'Question 2: points must be a whole number from 1 to 100.');
  assert.equal(bad({ type: 'ESSAY', prompt: 'x' }), 'Question 2 is not valid.');
  assert.equal(validateQuestions(Array.from({ length: 101 }, () => sample[1])).error, 'A worksheet or test can have at most 100 questions.');
});

test('duplicate or malformed question ids get fresh ids', () => {
  const r = validateQuestions([sample[1], { ...sample[1] }, { ...sample[1], id: 'x' }]);
  assert.equal(new Set(r.value.map((q) => q.id)).size, 3);
});

test('students never receive the answer key', () => {
  const pub = JSON.stringify(publicQuestions(sample));
  for (const secret of ['correct', 'answer', 'accepted', 'explanation', 'Two pairs', 'Finfinne']) assert.equal(pub.includes(secret), false, secret);
  assert.deepEqual(publicQuestions(sample)[0].options, ['3', '4', '5']);
});

test('typed answers ignore case, spacing, accents form and end punctuation', () => {
  assert.equal(normalizeText('  Addis   ABABA. '), 'addis ababa');
  assert.equal(normalizeText('አዲስ አበባ።'), 'አዲስ አበባ');
  assert.equal(normalizeText('Café'), normalizeText('Café'));
});

test('cleanAnswers drops unknown questions and wrong value types', () => {
  assert.deepEqual(cleanAnswers(sample, { 'q-choice01': 7, 'q-truefls1': 'yes', 'q-fillbln1': '  ', 'nope': 1, 'q-written1': 'Big.' }), { 'q-written1': 'Big.' });
  assert.deepEqual(cleanAnswers(sample, null), {});
  assert.deepEqual(cleanAnswers(sample, [1, 2]), {});
});

test('gradeAttempt marks automatically and waits for the teacher on written answers', () => {
  const r = gradeAttempt(sample, { 'q-choice01': 1, 'q-truefls1': false, 'q-fillbln1': 'finfinne', 'q-written1': 'A good school.' });
  assert.equal(r.score, 3);
  assert.equal(r.maxScore, 9);
  assert.equal(r.needsMarking, true);
  assert.deepEqual(r.marks['q-truefls1'], { points: 0, correct: false });
  assert.deepEqual(r.marks['q-written1'], { points: 0, pending: true });
  const blank = gradeAttempt(sample, {});
  assert.equal(blank.score, 0);
  assert.equal(blank.needsMarking, false, 'an empty written answer needs no marking');
});

test('teacher marks are clamped to the question points and complete the score', () => {
  const auto = gradeAttempt(sample, { 'q-choice01': 1, 'q-written1': 'Text' });
  const r = applyTeacherMarks(sample, auto.marks, { 'q-written1': { points: 99, feedback: ' Well done ' }, 'q-choice01': { points: 0 } });
  assert.equal(r.marks['q-written1'].points, 5);
  assert.equal(r.marks['q-written1'].feedback, 'Well done');
  assert.equal(r.marks['q-choice01'].points, 2, 'automatic marks cannot be overridden');
  assert.equal(r.score, 7);
  assert.equal(r.needsMarking, false);
  assert.equal(applyTeacherMarks(sample, auto.marks, { 'q-written1': { points: -3 } }).marks['q-written1'].points, 0);
});

test('availability, deadlines and percentages', () => {
  const now = new Date('2026-11-21T09:00:00Z');
  assert.equal(availability({ opensAt: '2026-11-22T00:00:00Z' }, now), 'upcoming');
  assert.equal(availability({ closesAt: '2026-11-21T09:00:00Z' }, now), 'closed');
  assert.equal(availability({}, now), 'open');
  assert.equal(attemptDeadline(now, 30, null).toISOString(), '2026-11-21T09:30:00.000Z');
  assert.equal(attemptDeadline(now, 30, '2026-11-21T09:10:00Z').toISOString(), '2026-11-21T09:10:00.000Z', 'closing time wins');
  assert.equal(attemptDeadline(now, null, null), null);
  assert.equal(percent(7, 9), 78);
  assert.equal(percent(0, 0), 0);
});

test('review shows correct answers only when allowed', () => {
  const graded = gradeAttempt(sample, { 'q-choice01': 0 });
  const hidden = studentReview(sample, { 'q-choice01': 0 }, graded.marks, { showAnswers: false });
  assert.equal(hidden[0].correct, undefined);
  assert.equal(hidden[0].explanation, undefined);
  assert.equal(hidden[0].mark.correct, false);
  const shown = studentReview(sample, { 'q-choice01': 0 }, graded.marks, { showAnswers: true });
  assert.equal(shown[0].correct, 1);
  assert.equal(shown[0].explanation, 'Two pairs.');
  assert.deepEqual(shown[2].correct, ['Addis Ababa', 'Finfinne', 'አዲስ አበባ']);
});

test('sameQuestions ignores key order (the database reorders JSON keys)', () => {
  const stored = JSON.parse(JSON.stringify(sample.map((q) => Object.fromEntries(Object.entries(q).reverse()))));
  assert.equal(sameQuestions(stored, sample), true);
  assert.equal(sameQuestions(sample, [...sample.slice(0, 3), { ...sample[3], points: 6 }]), false);
  assert.equal(sameQuestions(sample, sample.slice(0, 3)), false);
});
