import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createProfile,
  deleteProfile,
  listProfiles,
  type Profile,
} from "../api/profiles";

export const ACTIVE_STUDENT_STORAGE_KEY = "quizmaker.activeStudentId";

export interface StudentProfileContextValue {
  profiles: Profile[];
  activeProfile: Profile | null;
  loading: boolean;
  error: string | null;
  selectProfile: (profileId: string) => void;
  addProfile: (name: string) => Promise<Profile>;
  removeProfile: (profileId: string) => Promise<void>;
  refreshProfiles: () => Promise<void>;
}

const StudentProfileContext = createContext<StudentProfileContextValue | null>(
  null
);

function readStoredProfileId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_STUDENT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredProfileId(profileId: string | null): void {
  try {
    if (profileId) {
      window.localStorage.setItem(ACTIVE_STUDENT_STORAGE_KEY, profileId);
    } else {
      window.localStorage.removeItem(ACTIVE_STUDENT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

function resolveActiveId(
  profiles: Profile[],
  preferredId: string | null
): string | null {
  if (profiles.length === 0) {
    return null;
  }
  if (preferredId && profiles.some((p) => p.id === preferredId)) {
    return preferredId;
  }
  const storedId = readStoredProfileId();
  if (storedId && profiles.some((p) => p.id === storedId)) {
    return storedId;
  }
  return profiles[0].id;
}

function formatError(err: unknown): string {
  if (typeof err === "string") {
    return err;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "An unexpected error occurred.";
}

export function StudentProfileProvider({ children }: { children: ReactNode }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(() =>
    readStoredProfileId()
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refreshProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const fetched = await listProfiles();
      setProfiles(fetched);
      setActiveProfileId((prevId) => {
        const nextId = resolveActiveId(fetched, prevId);
        writeStoredProfileId(nextId);
        return nextId;
      });
      setError(null);
    } catch (err: unknown) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    listProfiles()
      .then((fetched) => {
        if (!active) {
          return;
        }
        setProfiles(fetched);
        setActiveProfileId((prevId) => {
          const nextId = resolveActiveId(fetched, prevId);
          writeStoredProfileId(nextId);
          return nextId;
        });
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }
        setError(formatError(err));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const selectProfile = useCallback((profileId: string) => {
    setActiveProfileId(profileId);
    writeStoredProfileId(profileId);
  }, []);

  const addProfile = useCallback(async (name: string): Promise<Profile> => {
    const created = await createProfile(name, "student");
    setProfiles((prev) => [...prev, created]);
    setActiveProfileId(created.id);
    writeStoredProfileId(created.id);
    setError(null);
    return created;
  }, []);

  const removeProfile = useCallback(
    async (profileId: string): Promise<void> => {
      await deleteProfile(profileId);
      const updated = await listProfiles();
      setProfiles(updated);
      setActiveProfileId((prevId) => {
        const preferred = prevId === profileId ? null : prevId;
        const nextId = resolveActiveId(updated, preferred);
        writeStoredProfileId(nextId);
        return nextId;
      });
      setError(null);
    },
    []
  );

  const activeProfile = useMemo(() => {
    if (profiles.length === 0) {
      return null;
    }
    return profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  }, [profiles, activeProfileId]);

  const value = useMemo<StudentProfileContextValue>(
    () => ({
      profiles,
      activeProfile,
      loading,
      error,
      selectProfile,
      addProfile,
      removeProfile,
      refreshProfiles,
    }),
    [
      profiles,
      activeProfile,
      loading,
      error,
      selectProfile,
      addProfile,
      removeProfile,
      refreshProfiles,
    ]
  );

  return (
    <StudentProfileContext.Provider value={value}>
      {children}
    </StudentProfileContext.Provider>
  );
}

export function useStudentProfile(): StudentProfileContextValue {
  const context = useContext(StudentProfileContext);
  if (!context) {
    throw new Error(
      "useStudentProfile must be used within a StudentProfileProvider"
    );
  }
  return context;
}
