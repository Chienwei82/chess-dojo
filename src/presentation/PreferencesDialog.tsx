import type { RenderQuality } from '../domain/ports/StoragePort';
import type { Translator } from '../i18n';
import { ModalDialog } from './ModalDialog';

interface PreferencesDialogProps {
  quality: RenderQuality;
  studyMode: boolean;
  reducedMotion: boolean;
  systemReducedMotion: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number;
  onQuality: (quality: RenderQuality) => void;
  onStudyMode: (enabled: boolean) => void;
  onReducedMotion: (enabled: boolean) => void;
  onMusic: (enabled: boolean) => void;
  onSfx: (enabled: boolean) => void;
  onVolume: (volume: number) => void;
  onClose: () => void;
  t: Translator;
}

export function PreferencesDialog({
  quality,
  studyMode,
  reducedMotion,
  systemReducedMotion,
  musicEnabled,
  sfxEnabled,
  musicVolume,
  onQuality,
  onStudyMode,
  onReducedMotion,
  onMusic,
  onSfx,
  onVolume,
  onClose,
  t,
}: PreferencesDialogProps) {
  return (
    <ModalDialog
      titleId="preferences-title"
      className="ai-dialog preferences-dialog"
      initialFocus="#preferences-quality"
      onClose={onClose}
    >
      <div className="section-heading">
        <h2 id="preferences-title">{t('preferencesTitle')}</h2>
        <button
          className="button-secondary"
          type="button"
          onClick={onClose}
          aria-label={t('close')}
        >
          ×
        </button>
      </div>

      <div className="settings-grid">
        <label className="wide-field">
          {t('graphicQuality')}
          <select
            id="preferences-quality"
            value={quality}
            onChange={(event) => onQuality(event.target.value as RenderQuality)}
          >
            <option value="low">{t('qualityLow')}</option>
            <option value="medium">{t('qualityMedium')}</option>
            <option value="high">{t('qualityHigh')}</option>
          </select>
          <small>{t('qualityHelp')}</small>
        </label>

        <label className="checkbox-field wide-field">
          <input
            type="checkbox"
            checked={studyMode}
            onChange={(event) => onStudyMode(event.target.checked)}
          />
          {t('studyMode')}
        </label>
        <p className="wide-field dialog-help">{t('studyHelp')}</p>

        <label className="checkbox-field wide-field">
          <input
            type="checkbox"
            checked={reducedMotion}
            onChange={(event) => onReducedMotion(event.target.checked)}
          />
          {t('reduceMotion')}
        </label>
        {systemReducedMotion && (
          <p className="wide-field dialog-help">{t('systemReducedMotion')}</p>
        )}

        <div className="wide-field dialog-divider" />

        <button
          className={`audio-toggle wide-field${musicEnabled ? ' active' : ''}`}
          type="button"
          aria-pressed={musicEnabled}
          onClick={() => onMusic(!musicEnabled)}
        >
          {musicEnabled ? t('musicOn') : t('musicOff')}
        </button>
        <label className="checkbox-field wide-field">
          <input
            type="checkbox"
            checked={sfxEnabled}
            onChange={(event) => onSfx(event.target.checked)}
          />
          {t('sfxToggle')}
        </label>
        <label className="wide-field" htmlFor="preferences-volume">
          {t('musicVolume')}
          <input
            id="preferences-volume"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={musicVolume}
            onChange={(event) => onVolume(Number(event.target.value))}
          />
        </label>
        <p className="wide-field dialog-help">{t('audioHelp')}</p>
      </div>

      <div className="dialog-actions">
        <button className="button-primary" type="button" onClick={onClose}>
          {t('done')}
        </button>
      </div>
    </ModalDialog>
  );
}
