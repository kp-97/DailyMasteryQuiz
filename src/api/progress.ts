import { invoke } from "@tauri-apps/api/core";

export interface StudentProgressRow {
  studentId: string;
  studentName: string;
  masteredCount: number;
  totalQuestions: number;
  totalAttempts: number;
  totalCorrect: number;
  overallAccuracyPct: number;
  currentStreak: number;
  lastPracticedAt: string | null;
}

export interface MissedQuestionStat {
  questionId: string;
  promptText: string;
  totalAttempts: number;
  incorrectCount: number;
  accuracyPct: number;
}

export interface EducatorProgressOverview {
  quizId: string;
  quizTitle: string;
  totalQuestions: number;
  students: StudentProgressRow[];
  mostMissedQuestions: MissedQuestionStat[];
}

export async function getEducatorProgressOverview(
  quizId: string
): Promise<EducatorProgressOverview> {
  return invoke<EducatorProgressOverview>("get_educator_progress_overview", {
    quizId,
  });
}
