import { useState } from 'react';
import type { Translator } from '../i18n';

interface FenImportPanelProps {
  onLoad: (fen: string) => boolean;
  t: Translator;
}

export function FenImportPanel({ onLoad, t }: FenImportPanelProps) {
  const [fen, setFen] = useState('');
  const [error, setError] = useState(false);

  return (
    <form
      className="fen-import"
      onSubmit={(event) => {
        event.preventDefault();
        const loaded = onLoad(fen);
        setError(!loaded);
        if (loaded) setFen('');
      }}
    >
      <label htmlFor="fen-import">
        {t('importFen')}
        <input
          id="fen-import"
          value={fen}
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          placeholder="8/8/8/8/8/8/8/8 w - - 0 1"
          onChange={(event) => {
            setFen(event.target.value);
            setError(false);
          }}
        />
      </label>
      <button className="button-secondary" type="submit" disabled={!fen.trim()}>
        {t('loadFen')}
      </button>
      <small>{t('importFenHelp')}</small>
      {error && (
        <p className="inline-warning" role="status">
          {t('invalidFen')}
        </p>
      )}
    </form>
  );
}
