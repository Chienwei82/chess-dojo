import type { Translator } from '../i18n';
import { DataPanel } from './DataPanel';
import { ModalDialog } from './ModalDialog';

interface DataDialogProps {
  memoryOnly: boolean;
  status: string | null;
  onExport: () => void;
  onImport: (file: File) => void;
  onDelete: () => void;
  onClose: () => void;
  t: Translator;
}

export function DataDialog({
  memoryOnly,
  status,
  onExport,
  onImport,
  onDelete,
  onClose,
  t,
}: DataDialogProps) {
  return (
    <ModalDialog
      titleId="data-title"
      className="data-dialog"
      initialFocus="button"
      onClose={onClose}
    >
      <button
        className="button-secondary dialog-close"
        type="button"
        onClick={onClose}
        aria-label={t('close')}
      >
        ×
      </button>
      <DataPanel
        titleId="data-title"
        memoryOnly={memoryOnly}
        status={status}
        onExport={onExport}
        onImport={onImport}
        onDelete={onDelete}
        t={t}
      />
    </ModalDialog>
  );
}
