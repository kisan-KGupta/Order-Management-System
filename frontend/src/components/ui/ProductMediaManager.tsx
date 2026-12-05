import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { ImagePlus, Star, Trash2, UploadCloud } from 'lucide-react';
import type { ProductImageRecord } from '../../types/api.ts';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 5;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface ProductMediaManagerProps {
  existingImages?: ProductImageRecord[];
  pendingFiles?: File[];
  pendingCoverIndex?: number;
  busy?: boolean;
  onAddFiles: (files: File[]) => void | Promise<void>;
  onRemovePending?: (index: number) => void;
  onSelectPendingCover?: (index: number) => void;
  onSetExistingCover?: (imageId: string) => void | Promise<void>;
  onDeleteExisting?: (imageId: string) => void | Promise<void>;
}

export function ProductMediaManager({
  existingImages = [],
  pendingFiles = [],
  pendingCoverIndex = 0,
  busy = false,
  onAddFiles,
  onRemovePending,
  onSelectPendingCover,
  onSetExistingCover,
  onDeleteExisting,
}: ProductMediaManagerProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const totalCount = existingImages.length + pendingFiles.length;
  const remainingSlots = Math.max(0, MAX_IMAGES - totalCount);

  const previews = useMemo(
    () => pendingFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [pendingFiles],
  );

  useEffect(() => {
    return () => {
      for (const p of previews) {
        URL.revokeObjectURL(p.url);
      }
    };
  }, [previews]);

  function handleCandidateFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setLocalError(null);

    const files = Array.from(list);
    if (files.length > remainingSlots) {
      setLocalError(
        remainingSlots === 0
          ? `Maximum of ${MAX_IMAGES} images reached. Remove one before uploading.`
          : `You can add at most ${remainingSlots} more image${remainingSlots === 1 ? '' : 's'}.`,
      );
      return;
    }

    for (const file of files) {
      if (!ALLOWED_MIME.has(file.type)) {
        setLocalError(`"${file.name}" is not a supported format. Use JPEG, PNG, or WebP.`);
        return;
      }
      if (file.size === 0 || file.size > MAX_BYTES) {
        setLocalError(`"${file.name}" exceeds the 5 MB limit.`);
        return;
      }
    }

    void onAddFiles(files);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (busy || remainingSlots === 0) return;
    handleCandidateFiles(e.dataTransfer.files);
  }

  return (
    <div className="media-manager">
      <div
        className={'media-dropzone' + (dragging ? ' dragging' : '')}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy && remainingSlots > 0) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only-input"
          disabled={busy || remainingSlots === 0}
          onChange={(e) => {
            handleCandidateFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <UploadCloud className="media-drop-icon" aria-hidden="true" />
        <div className="media-drop-copy">
          <strong>Drop product images here</strong>
          <span>JPEG, PNG, or WebP · Max 5 MB each · {totalCount}/5 used</span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy || remainingSlots === 0}
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus size={15} aria-hidden="true" />
          Browse files
        </button>
      </div>

      {localError && (
        <p className="media-error" role="alert">
          {localError}
        </p>
      )}

      {busy && (
        <p className="muted" role="status">
          Uploading and processing images…
        </p>
      )}

      {(existingImages.length > 0 || previews.length > 0) && (
        <div className="media-grid">
          {existingImages.map((img) => (
            <div key={img.id} className={'media-thumb' + (img.isCover ? ' is-cover' : '')}>
              <img src={img.url} alt="Uploaded product" />
              <div className="media-thumb-actions">
                {img.isCover ? (
                  <span className="media-cover-tag">Cover</span>
                ) : (
                  <button
                    type="button"
                    className="icon-button"
                    title="Set as cover image"
                    aria-label="Set as cover image"
                    disabled={busy}
                    onClick={() => void onSetExistingCover?.(img.id)}
                  >
                    <Star />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-button btn-danger"
                  title="Remove image"
                  aria-label="Remove image"
                  disabled={busy}
                  onClick={() => void onDeleteExisting?.(img.id)}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}

          {previews.map((item, idx) => {
            const isCover = existingImages.length === 0 && idx === pendingCoverIndex;
            return (
              <div key={item.file.name + '-' + idx} className={'media-thumb' + (isCover ? ' is-cover' : '')}>
                <img src={item.url} alt={item.file.name} />
                <div className="media-thumb-actions">
                  {isCover ? (
                    <span className="media-cover-tag">Cover</span>
                  ) : (
                    <button
                      type="button"
                      className="icon-button"
                      title="Set as cover image"
                      aria-label="Set as cover image"
                      disabled={busy}
                      onClick={() => onSelectPendingCover?.(idx)}
                    >
                      <Star />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-button btn-danger"
                    title="Remove image"
                    aria-label="Remove image"
                    disabled={busy}
                    onClick={() => onRemovePending?.(idx)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
