'use client';

import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { Button } from '../Button';

const sizeLabel = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * Pick a file (click or drop). Shared so no app needs a raw <input type="file">.
 * Controlled by the parent: it receives the chosen File through `onFile` and decides what to do with it.
 *
 * - accept: input accept string, e.g. "image/*,video/mp4"
 * - maxBytes: larger files are refused here with `error`-style text via onReject
 * - value: the chosen File (or { name, size }) to show, null for none
 */
export function FileField({ label, hint, accept, maxBytes, value = null, onFile, onClear, onReject, busy = false, disabled = false, error = '' }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);

  const take = (file) => {
    if (!file) return;
    if (maxBytes && file.size > maxBytes) {
      onReject?.(`That file is ${sizeLabel(file.size)}. The limit is ${sizeLabel(maxBytes)}.`);
      return;
    }
    onFile?.(file);
  };

  return (
    <div className="space-y-1.5">
      {label ? <p className="text-xs font-medium text-ink-2">{label}</p> : null}
      <div
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files?.[0]); }}
        className={`flex flex-wrap items-center gap-3 rounded-ctl bg-canvas px-4 py-4 transition-colors ${over ? 'ring-2 ring-accent/25' : ''} ${error ? 'ring-1 ring-rose-ink/40' : ''}`}
      >
        <input
          ref={ref}
          type="file"
          accept={accept}
          className="hidden"
          disabled={disabled || busy}
          onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }}
          data-testid="file-field-input"
        />
        <Button type="button" variant="secondary" rounded="pill" size="sm" disabled={disabled || busy} onClick={() => ref.current?.click()}>
          <Upload className="mr-2 h-4 w-4" />
          {value ? 'Choose another file' : 'Choose a file'}
        </Button>
        <div className="min-w-0 flex-1 text-sm">
          {value ? (
            <span className="inline-flex max-w-full items-center gap-2 text-ink">
              <span className="truncate">{value.name}</span>
              {value.size ? <span className="shrink-0 text-xs text-ink-2">{sizeLabel(value.size)}</span> : null}
              {onClear && !busy ? (
                <button type="button" onClick={onClear} aria-label="Remove file" className="shrink-0 rounded-full p-0.5 text-ink-2 hover:bg-white hover:text-ink">
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </span>
          ) : (
            <span className="text-ink-2">{hint || 'or drop it here'}</span>
          )}
        </div>
        {busy ? <span className="text-xs text-ink-2">Uploading…</span> : null}
      </div>
      {error ? <p className="text-xs text-rose-ink">{error}</p> : null}
    </div>
  );
}

export default FileField;
