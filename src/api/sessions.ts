import { invoke } from "@tauri-apps/api/core";
import type { QuestionType } from "./questions";

export type SessionMode = "daily" | "practice" | "review_mastered";

export type MasteryStatus = "active" | "mastered";

export interface StudentQuizCard {
  quizId: string;
  title: string;
  description: string;
  totalQuestions: number;
  masteredCount: number;
  activeCount: number;
  dailyQuestionCount: number;
  masteryRequiredCorrect: number;
  masteryWindowSize: number;
  doneToday: boolean;
  currentStreak: number;
}

export interface SessionOption {
  id: string;
  label: string;
}

export interface SessionQuestion {
  id: string;
  questionType: QuestionType;
  promptText: string;
  imageFilename: string | null;
  imageAlt: string;
  options: SessionOption[];
  masteryStatus: MasteryStatus;
  windowCorrect: number;
  requiredCorrect: number;
  windowSize: number;
}

export interface ActiveSession {
  sessionId: string;
  quizId: string;
  quizTitle: string;
  mode: SessionMode;
  questions: SessionQuestion[];
}

export interface AnswerFeedback {
  isCorrect: boolean;
  correctOptionIds: string[];
  explanation: string;
  windowCorrect: number;
  requiredCorrect: number;
  windowSize: number;
  newlyMastered: boolean;
  status: MasteryStatus;
}

export interface SessionSummary {
  sessionId: string;
  quizId: string;
  quizTitle: string;
  mode: SessionMode;
  totalQuestions: number;
  correctCount: number;
  newlyMasteredCount: number;
  masteredCount: number;
  poolTotal: number;
  remainingActiveCount: number;
  currentStreak: number;
}

export async function getStudentDashboard(
  studentId: string
): Promise<StudentQuizCard[]> {
  return invoke<StudentQuizCard[]>("get_student_dashboard", { studentId });
}

export async function startQuizSession(
  studentId: string,
  quizId: string,
  mode: SessionMode
): Promise<ActiveSession> {
  return invoke<ActiveSession>("start_quiz_session", {
    studentId,
    quizId,
    mode,
  });
}

export async function submitAnswer(
  sessionId: string,
  questionId: string,
  selectedOptionIds: string[]
): Promise<AnswerFeedback> {
  return invoke<AnswerFeedback>("submit_answer", {
    sessionId,
    questionId,
    selectedOptionIds,
  });
}

export async function completeSession(
  sessionId: string
): Promise<SessionSummary> {
  return invoke<SessionSummary>("complete_session", { sessionId });
}

export async function resetQuizMastery(
  studentId: string,
  quizId: string
): Promise<void> {
  return invoke<void>("reset_quiz_mastery", { studentId, quizId });
}
