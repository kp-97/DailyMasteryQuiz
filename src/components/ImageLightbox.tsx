import { useEffect } from "react";
import { X } from "lucide-react";

export interface ImageLightboxProps {
  isOpen: boolean;
  src: string;
  alt: string;
  onClose: () => void;
}

export function ImageLightbox({
  isOpen,
  src,
  alt,
  onClose,
}: ImageLightboxProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const trimmedAlt = alt.trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={trimmedAlt || "Diagram preview"}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm sm:p-6"
    >
      <button
        type="button"
        aria-label="Close diagram preview"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        className="fixed right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-white ring-1 ring-white/20 transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
      >
        <X className="h-5 w-5" />
      </button>

      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] max-w-[92vw] flex-col items-center gap-3"
      >
        <img
          src={src}
          alt={trimmedAlt || "Diagram preview"}
          className="max-h-[80vh] max-w-[90vw] rounded-xl bg-white object-contain shadow-2xl ring-1 ring-white/15"
        />
        {trimmedAlt && (
          <p className="max-w-2xl text-center text-sm text-slate-200">
            {trimmedAlt}
          </p>
        )}
        <p className="text-xs text-slate-400">
          Press Esc or click outside to close
        </p>
      </div>
    </div>
  );
}
