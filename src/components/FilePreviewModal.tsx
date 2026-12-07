import { useEffect, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Loader2, X } from 'lucide-react';
import { apiFetchFileBlob } from '../lib/apiClient';

export interface PreviewFileTarget {
  fileId?: string;
  fileName: string;
  title: string;
  subtitle?: string;
}

interface FilePreviewModalProps {
  target: PreviewFileTarget | null;
  authToken: string | null;
  onClose: () => void;
}

export function FilePreviewModal({ target, authToken, onClose }: FilePreviewModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');

  useEffect(() => {
    if (!target || !target.fileId || !authToken) {
      setObjectUrl(null);
      setMimeType('');
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let activeUrl: string | null = null;
    setLoading(true);
    setError(null);
    setObjectUrl(null);

    apiFetchFileBlob(authToken, target.fileId)
      .then(({ blob, mimeType: fetchedMime }) => {
        if (cancelled) return;
        activeUrl = URL.createObjectURL(blob);
        setObjectUrl(activeUrl);
        setMimeType(fetchedMime);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : 'Impossible de charger la pièce justificative.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [target, authToken]);

  if (!target) return null;

  const isPdf = mimeType === 'application/pdf' || target.fileName.toLowerCase().endsWith('.pdf');
  const isImage = mimeType.startsWith('image/');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Aperçu de ${target.fileName}`}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#C6D6CA] bg-[#EEF4EF] text-[#152819] shadow-2xl dark:border-[#224129] dark:bg-[#0F2114] dark:text-[#ECF5EE]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#C6D6CA] bg-[#E2ECE4] px-5 py-4 dark:border-[#224129] dark:bg-[#0A180D]">
          <div className="min-w-0">
            <h3 className="truncate font-display text-base font-bold">{target.title}</h3>
            <p className="truncate font-mono text-xs text-[#4B604F] dark:text-[#A8C2AE]">
              {target.fileName}
              {target.subtitle ? ` · ${target.subtitle}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {objectUrl && (
              <a
                href={objectUrl}
                download={target.fileName}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C6D6CA] bg-[#EEF4EF] px-3.5 py-1.5 text-xs font-semibold text-[#173F1E] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#132919] dark:text-[#8CE9A8] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Télécharger</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l’aperçu"
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-[#C6D6CA] bg-[#EEF4EF] text-[#152819] hover:bg-[#DFE9E1] dark:border-[#224129] dark:bg-[#132919] dark:text-[#ECF5EE] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-5">
          {!target.fileId ? (
            <div className="rounded-2xl border border-[#C6D6CA] bg-[#E2ECE4] p-6 text-center dark:border-[#224129] dark:bg-[#0A180D]">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF4EF] text-[#173F1E] dark:bg-[#132919] dark:text-[#8CE9A8]">
                {isPdf ? <FileText className="h-6 w-6" /> : <ImageIcon className="h-6 w-6" />}
              </div>
              <p className="mt-3 font-display text-sm font-bold text-[#152819] dark:text-[#ECF5EE]">
                Spécimen de dossier pré-rempli
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#4B604F] dark:text-[#A8C2AE]">
                Le fichier <span className="font-mono font-semibold">{target.fileName}</span>{' '}
                provient des données de démonstration initiales. Téléversez une pièce réelle (JPG,
                PNG ou PDF) lors de la création de compte, depuis Profil &amp; KYC ou lors d’une
                déclaration de paiement pour afficher le document original ici.
              </p>
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-xs text-[#4B604F] dark:text-[#A8C2AE]">
              <Loader2 className="h-6 w-6 animate-spin text-[#173F1E] dark:text-[#8CE9A8]" />
              <span>Chargement sécurisé du document...</span>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-[#B91C1C]/30 bg-[#FEF2F2] p-5 text-center text-xs font-semibold text-[#B91C1C] dark:border-[#F87171]/30 dark:bg-[#2B1215] dark:text-[#FCA5A5]">
              {error}
            </div>
          ) : objectUrl && isImage ? (
            <div className="flex items-center justify-center rounded-2xl border border-[#C6D6CA] bg-[#DFE9E1] p-3 dark:border-[#224129] dark:bg-[#071109]">
              <img
                src={objectUrl}
                alt={target.fileName}
                className="max-h-[65vh] w-auto rounded-xl object-contain"
              />
            </div>
          ) : objectUrl && isPdf ? (
            <iframe
              src={objectUrl}
              title={target.fileName}
              className="h-[65vh] w-full rounded-2xl border border-[#C6D6CA] bg-white dark:border-[#224129]"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
