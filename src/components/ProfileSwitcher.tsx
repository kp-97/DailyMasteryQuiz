import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, ChevronDown, Plus, Trash2, UserCircle2 } from "lucide-react";
import { useStudentProfile } from "../context/StudentProfileContext";

export function ProfileSwitcher() {
  const {
    profiles,
    activeProfile,
    loading,
    error,
    selectProfile,
    addProfile,
    removeProfile,
  } = useStudentProfile();

  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setConfirmDeleteId(null);
        setActionError(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setConfirmDeleteId(null);
        setActionError(null);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleAddProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setActionError("Please enter a student name.");
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      await addProfile(trimmed);
      setNewName("");
      setConfirmDeleteId(null);
      setOpen(false);
    } catch (err: unknown) {
      setActionError(
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Failed to add student profile."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete(profileId: string) {
    setDeletingId(profileId);
    setActionError(null);
    try {
      await removeProfile(profileId);
      setConfirmDeleteId(null);
    } catch (err: unknown) {
      setActionError(
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Failed to delete student profile."
      );
    } finally {
      setDeletingId(null);
    }
  }

  const displayName = loading
    ? "Loading..."
    : (activeProfile?.name ?? "Demo Student");
  const canDelete = profiles.length > 1;
  const visibleError = actionError ?? error;

  return (
    <div
      ref={containerRef}
      data-testid="profile-selector-slot"
      className="relative min-w-0"
    >
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setConfirmDeleteId(null);
          setActionError(null);
        }}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Switch student profile"
        className="flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
      >
        <UserCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />
        <span className="min-w-0 max-w-[140px] truncate">{displayName}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Student profiles"
          className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-lg ring-1 ring-slate-900/5"
        >
          <div className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Student Profiles
          </div>

          {visibleError && (
            <div
              role="alert"
              className="mx-1 mb-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700"
            >
              {visibleError}
            </div>
          )}

          <ul className="max-h-56 space-y-0.5 overflow-y-auto">
            {profiles.map((profile) => {
              const isActive = activeProfile?.id === profile.id;
              const isConfirming = confirmDeleteId === profile.id;
              const isDeleting = deletingId === profile.id;

              return (
                <li
                  key={profile.id}
                  className="flex items-center justify-between gap-1 rounded-lg px-1 py-0.5 hover:bg-slate-50"
                >
                  <button
                    type="button"
                    onClick={() => {
                      selectProfile(profile.id);
                      setConfirmDeleteId(null);
                      setOpen(false);
                    }}
                    className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition ${
                      isActive
                        ? "font-semibold text-indigo-700"
                        : "text-slate-700 hover:text-slate-900"
                    }`}
                  >
                    <Check
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-indigo-600 opacity-100" : "opacity-0"
                      }`}
                    />
                    <span className="truncate">{profile.name}</span>
                  </button>

                  {isConfirming ? (
                    <div className="flex shrink-0 items-center gap-1 pr-1">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleConfirmDelete(profile.id)}
                        aria-label={`Confirm delete ${profile.name}`}
                        className="rounded bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {isDeleting ? "..." : "Delete"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canDelete}
                      onClick={() => {
                        setActionError(null);
                        setConfirmDeleteId(profile.id);
                      }}
                      aria-label={`Delete ${profile.name}`}
                      title={
                        canDelete
                          ? `Delete ${profile.name}`
                          : "At least one student profile is required"
                      }
                      className="rounded p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-2 border-t border-slate-100 pt-2">
            <form
              onSubmit={handleAddProfile}
              className="flex items-center gap-1.5 px-1"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (actionError) {
                    setActionError(null);
                  }
                }}
                placeholder="New student name"
                aria-label="New student name"
                disabled={submitting}
                className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={submitting || !newName.trim()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
