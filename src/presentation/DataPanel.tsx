import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { Translator } from '../i18n';

interface DataPanelProps {
  titleId?: string;
  memoryOnly: boolean;
  status: string | null;
  onExport: () => void;
  onImport: (file: File) => void;
  onDelete: () => void;
  t: Translator;
}

export function DataPanel({
  titleId,
  memoryOnly,
  status,
  onExport,
  onImport,
  onDelete,
  t,
}: DataPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [confirming, setConfirming] = useState(false);

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onImport(file);
  };

  return (
    <section className="panel-section data-section" aria-label={t('dataTitle')}>
      <div className="section-heading compact">
        <h2 id={titleId}>{t('dataTitle')}</h2>
      </div>
      <small>{t('dataHelp')}</small>
      {memoryOnly && <p className="inline-warning">{t('storageMemory')}</p>}
      <div className="action-grid">
        <button className="button-secondary" type="button" onClick={onExport}>
          {t('dataExport')}
        </button>
        <button
          className="button-secondary"
          type="button"
          onClick={() => inputRef.current?.click()}
        >
          {t('dataImport')}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="visually-hidden"
        aria-label={t('dataImport')}
        onChange={handleFile}
      />
      {confirming ? (
        <div className="confirm-box" role="group" aria-label={t('dataDeleteConfirm')}>
          <p>{t('dataDeleteConfirm')}</p>
          <div className="action-grid">
            <button
              className="button-secondary danger-button"
              type="button"
              onClick={() => {
                setConfirming(false);
                onDelete();
              }}
            >
              {t('dataDeleteYes')}
            </button>
            <button className="button-secondary" type="button" onClick={() => setConfirming(false)}>
              {t('dataDeleteNo')}
            </button>
          </div>
        </div>
      ) : (
        <button
          className="button-secondary danger-button"
          type="button"
          onClick={() => setConfirming(true)}
        >
          {t('dataDelete')}
        </button>
      )}
      {status && (
        <p className="notice" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
