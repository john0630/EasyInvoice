import { useRef, useState, type RefObject } from "react";
import { NavIcon } from "@/components/nav/NavIcon";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

export function VaultDropzone({
  disabled,
  uploading,
  onFiles,
  inputRef,
  inputId = "vault-upload-input",
  accept = ACCEPT,
  prompt = "Drag receipts here",
  hint = "PDF, JPG, PNG, or WEBP up to 10 MB each",
  busyLabel = "Uploading",
}: {
  disabled: boolean;
  uploading: { done: number; total: number } | null;
  onFiles: (files: File[]) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  inputId?: string;
  accept?: string;
  prompt?: string;
  hint?: string;
  busyLabel?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const blocked = disabled || uploading != null;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={accept}
        disabled={blocked}
        className="sr-only"
        id={inputId}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      <div
        onDragEnter={(event) => {
          event.preventDefault();
          if (blocked) return;
          depth.current += 1;
          setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!blocked) event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={() => {
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          depth.current = 0;
          setDragging(false);
          if (blocked) return;
          const files = Array.from(event.dataTransfer.files);
          if (files.length > 0) onFiles(files);
        }}
        className={`relative hidden rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors sm:block ${
          dragging
            ? "border-brand bg-blue-50"
            : blocked
              ? "border-slate-200 bg-slate-50"
              : "border-slate-300 bg-white hover:border-brand/60"
        }`}
      >
        <span
          className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${
            dragging ? "bg-brand text-white" : "bg-blue-50 text-brand"
          }`}
        >
          <NavIcon name="upload" className={`h-5 w-5 ${uploading ? "animate-bounce" : ""}`} />
        </span>
        {uploading ? (
          <p className="mt-3 text-sm font-medium text-slate-800">
            {busyLabel} {Math.min(uploading.done + 1, uploading.total)} of {uploading.total}…
          </p>
        ) : (
          <p className="mt-3 text-sm text-slate-700">
            <span className="font-medium">
              {dragging ? "Drop to upload" : prompt}
            </span>
            {dragging ? null : (
              <>
                {" "}
                or{" "}
                <label
                  htmlFor={inputId}
                  className={`font-semibold ${
                    blocked ? "text-slate-400" : "cursor-pointer text-brand hover:underline"
                  }`}
                >
                  browse
                </label>
              </>
            )}
          </p>
        )}
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      </div>
    </>
  );
}
