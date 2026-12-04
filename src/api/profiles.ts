import { invoke } from "@tauri-apps/api/core";

export type ProfileRole = "student" | "educator";

export interface Profile {
  id: string;
  name: string;
  role: ProfileRole;
  createdAt: string;
}

export async function listProfiles(): Promise<Profile[]> {
  return invoke<Profile[]>("list_profiles");
}

export async function createProfile(
  name: string,
  role?: ProfileRole
): Promise<Profile> {
  return invoke<Profile>("create_profile", {
    name,
    role: role ?? null,
  });
}

export async function deleteProfile(profileId: string): Promise<void> {
  return invoke<void>("delete_profile", { profileId });
}
