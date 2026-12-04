import { invoke } from "@tauri-apps/api/core";
import type { QuizSummary } from "./quizzes";

export async function seedSampleQuiz(): Promise<QuizSummary> {
  return invoke<QuizSummary>("seed_sample_quiz");
}
