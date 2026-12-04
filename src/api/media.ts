import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

export const ALLOWED_IMAGE_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "svg",
] as const;

export interface ImportedMedia {
  filename: string;
  fullPath: string;
}

export async function importQuestionImage(
  sourcePath: string
): Promise<ImportedMedia> {
  return invoke<ImportedMedia>("import_question_image", { sourcePath });
}

export async function resolveMediaPath(filename: string): Promise<string> {
  return invoke<string>("resolve_media_path", { filename });
}

export async function resolveMediaUrl(filename: string): Promise<string> {
  const fullPath = await resolveMediaPath(filename);
  return convertFileSrc(fullPath);
}

export async function pickImageFile(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [
      {
        name: "Images",
        extensions: [...ALLOWED_IMAGE_EXTENSIONS],
      },
    ],
  });

  if (typeof selected === "string") {
    return selected;
  }
  if (Array.isArray(selected)) {
    return selected[0] ?? null;
  }
  return null;
}
