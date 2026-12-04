import { useEffect, useState } from "react";
import { ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import {
  importQuestionImage,
  pickImageFile,
  resolveMediaUrl,
} from "../api/media";

export interface QuestionMediaUploadProps {
  imageFilename: string | null;
  imageAlt: string;
  onChangeImage: (filename: string | null) => void;
  onChangeAlt: (alt: string) => void;
}

export function QuestionMediaUpload({
  imageFilename,
  imageAlt,
  onChangeImage,
  onChangeAlt,
}: QuestionMediaUploadProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!imageFilename) {
      setPreviewUrl(null);
      setLoadingPreview(false);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);
    setError(null);

    resolveMediaUrl(imageFilename)
      .then((url) => {
        if (!cancelled) {
          setPreviewUrl(url);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreviewUrl(null);
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPreview(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [imageFilename]);

  const handlePickAndImport = async () => {
    setError(null);
    setImporting(true);
    try {
      const selectedPath = await pickImageFile();
      if (!selectedPath) {
        return;
      }
      const imported = await importQuestionImage(selectedPath);
      onChangeImage(imported.filename);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const handleRemove = () => {
    setError(null);
    onChangeImage(null);
    onChangeAlt("");
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="block text-sm font-medium text-slate-700">
          Diagram / Photo{" "}
          <span className="font-normal text-slate-400">(optional, stored privately)</span>
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {!imageFilename ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center">
          <ImagePlus className="h-6 w-6 text-slate-400" aria-hidden="true" />
          <p className="text-xs text-slate-500">
            PNG, JPG, WebP, or SVG up to 10 MB. Copied into private app storage.
          </p>
          <button
            type="button"
            onClick={handlePickAndImport}
            disabled={importing}
            className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-100 disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            {importing ? "Importing..." : "Attach Diagram / Photo"}
          </button>
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="flex h-28 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white sm:w-40">
              {loadingPreview ? (
                <span className="text-xs text-slate-400">Loading preview...</span>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt={imageAlt || "Question diagram preview"}
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">Preview unavailable</span>
              )}
            </div>

            <div className="flex flex-1 flex-col justify-between gap-2.5">
              <div>
                <p className="text-xs font-medium text-slate-500">Attached file</p>
                <p className="mt-0.5 truncate font-mono text-xs text-slate-700">
                  {imageFilename}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePickAndImport}
                  disabled={importing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {importing ? "Importing..." : "Replace"}
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  disabled={importing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="question-image-alt-input"
              className="block text-xs font-medium text-slate-700"
            >
              Image Alt Text <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="question-image-alt-input"
              type="text"
              value={imageAlt}
              onChange={(e) => onChangeAlt(e.target.value)}
              placeholder="Describe the diagram or photo for accessibility..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>
      )}
    </div>
  );
}
