import { invoke } from "@tauri-apps/api/core";

export interface HealthStatus {
  status: string;
  version: string;
}

export async function healthCheck(): Promise<HealthStatus> {
  return invoke<HealthStatus>("health_check");
}

export * from "./media";
export * from "./profiles";
export * from "./progress";
export * from "./questions";
export * from "./quizzes";
export * from "./seed";
export * from "./sessions";
export * from "./updater";
