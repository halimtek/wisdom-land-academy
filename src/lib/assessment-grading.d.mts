export type QuestionType = 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'FILL_BLANK' | 'WRITTEN';
export type Question = {
  id: string; type: QuestionType; prompt: string; points: number; explanation?: string;
  options?: string[]; correct?: number; answer?: boolean; accepted?: string[];
};
export type PublicQuestion = { id: string; type: QuestionType; prompt: string; points: number; options?: string[] };
export type AnswerValue = number | boolean | string;
export type Answers = Record<string, AnswerValue>;
export type Mark = { points: number; correct?: boolean; pending?: boolean; feedback?: string };
export type Marks = Record<string, Mark>;
export type Graded = { marks: Marks; score: number; maxScore: number; needsMarking: boolean };
export type ReviewItem = PublicQuestion & { response: AnswerValue | null; mark: Mark; correct?: number | boolean | string[]; explanation?: string };

export const QUESTION_TYPES: readonly QuestionType[];
export const LIMITS: { questions: number; prompt: number; explanation: number; options: number; option: number; accepted: number; acceptedLength: number; points: number; fillAnswer: number; writtenAnswer: number; timeLimitMinutes: number };
export function validateQuestions(input: unknown): { ok: true; value: Question[]; totalPoints: number } | { ok: false; error: string };
export function sameQuestions(a: unknown, b: unknown): boolean;
export function publicQuestions(questions: Question[]): PublicQuestion[];
export function normalizeText(value: unknown): string;
export function cleanAnswers(questions: Question[], answers: unknown): Answers;
export function markAnswer(question: Question, value: AnswerValue | undefined): Mark;
export function gradeAttempt(questions: Question[], answers: unknown): Graded;
export function applyTeacherMarks(questions: Question[], marks: Marks | null | undefined, teacherMarks: Record<string, { points: number; feedback?: string }>): Graded;
export function availability(assessment: { opensAt?: Date | string | null; closesAt?: Date | string | null }, now?: Date): 'upcoming' | 'open' | 'closed';
export function attemptDeadline(startedAt: Date | string, timeLimitMinutes: number | null | undefined, closesAt: Date | string | null | undefined): Date | null;
export function percent(score: number | null | undefined, maxScore: number): number;
export function studentReview(questions: Question[], answers: Answers | null | undefined, marks: Marks | null | undefined, options: { showAnswers: boolean }): ReviewItem[];
