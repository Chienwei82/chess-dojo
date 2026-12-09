import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { TurnIssue } from '../application/TurnOrchestrator';
import { DEFAULT_AI_SETTINGS } from '../config/ai';
import type { AiSettings } from '../domain/llm';
import { LlmProviderError } from '../domain/ports/LlmProvider';
import { createLlmProvider } from '../infrastructure/llm/LlmProviderFactory';
import type { Translator } from '../i18n';
import { issueText } from '../i18n';

interface AiSettingsDialogProps {
  initialSettings: AiSettings;
  initialKey: string;
  initialRemembered: boolean;
  onSave: (settings: AiSettings, key: string, remembered: boolean) => void;
  onForget: () => void;
  onClose: () => void;
  t: Translator;
}

type TestState =
  | { status: 'idle' | 'testing' | 'success'; issue?: never }
  | { status: 'missing' | 'error'; issue?: TurnIssue };

export function AiSettingsDialog({
  initialSettings,
  initialKey,
  initialRemembered,
  onSave,
  onForget,
  onClose,
  t,
}: AiSettingsDialogProps) {
  const [draft, setDraft] = useState<AiSettings>({ ...initialSettings });
  const [apiKey, setApiKey] = useState(initialKey);
  const [remembered, setRemembered] = useState(initialRemembered);
  const [testState, setTestState] = useState<TestState>({ status: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const update = <Key extends keyof AiSettings>(key: Key, value: AiSettings[Key]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setTestState({ status: 'idle' });
  };

  const testConnection = async (): Promise<void> => {
    if (!draft.model.trim() || !apiKey) {
      setTestState({ status: 'missing' });
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setTestState({ status: 'testing' });
    const timer = window.setTimeout(() => controller.abort('timeout'), 20_000);
    try {
      await createLlmProvider(draft, apiKey).complete(
        {
          model: draft.model,
          systemPrompt: 'Return only this JSON object: {"ok":true}',
          userPrompt: 'Connection test. Do not add any other text.',
          maxTokens: 32,
        },
        { signal: controller.signal },
      );
      setTestState({ status: 'success' });
    } catch (error) {
      const kind = controller.signal.aborted
        ? 'timeout'
        : error instanceof LlmProviderError
          ? error.kind
          : 'network';
      setTestState({ status: 'error', issue: { kind } });
    } finally {
      window.clearTimeout(timer);
      abortRef.current = null;
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    onSave(
      { ...draft, model: draft.model.trim(), reviewModel: draft.reviewModel.trim() },
      apiKey.trim(),
      remembered,
    );
  };

  return (
    <div className="dialog-backdrop">
      <section className="ai-dialog" role="dialog" aria-modal="true" aria-labelledby="ai-title">
        <div className="section-heading">
          <h2 id="ai-title">{t('settingsTitle')}</h2>
          <button
            className="button-secondary"
            type="button"
            onClick={onClose}
            aria-label={t('cancel')}
          >
            ×
          </button>
        </div>
        <form onSubmit={save}>
          <div className="settings-grid">
            <label>
              {t('provider')}
              <select
                value={draft.provider}
                onChange={(event) =>
                  update('provider', event.target.value as AiSettings['provider'])
                }
              >
                <option value="openai-compatible">{t('openai')}</option>
                <option value="anthropic">{t('anthropic')}</option>
              </select>
            </label>
            {draft.provider === 'openai-compatible' && (
              <label className="wide-field">
                {t('baseUrl')}
                <input
                  type="url"
                  value={draft.baseUrl}
                  onChange={(event) => update('baseUrl', event.target.value)}
                  placeholder={DEFAULT_AI_SETTINGS.baseUrl}
                  required
                />
              </label>
            )}
            <label>
              {t('model')}
              <input
                list="model-presets"
                value={draft.model}
                onChange={(event) => update('model', event.target.value)}
                autoComplete="off"
              />
              <datalist id="model-presets">
                {draft.modelPresets.map((model) => (
                  <option key={model} value={model} />
                ))}
              </datalist>
              <small>{t('modelHelp')}</small>
            </label>
            <label>
              {t('presets')}
              <input
                value={draft.modelPresets.join(', ')}
                onChange={(event) =>
                  update(
                    'modelPresets',
                    event.target.value
                      .split(',')
                      .map((item) => item.trim())
                      .filter(Boolean),
                  )
                }
              />
              <small>{t('presetsHelp')}</small>
            </label>
            <label className="wide-field">
              {t('apiKey')}
              <input
                type="password"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  setTestState({ status: 'idle' });
                }}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="checkbox-field wide-field">
              <input
                type="checkbox"
                checked={remembered}
                onChange={(event) => setRemembered(event.target.checked)}
              />
              {t('remember')}
            </label>
            <div className="settings-actions wide-field">
              <button
                className="button-secondary"
                type="button"
                onClick={() => void testConnection()}
                disabled={testState.status === 'testing'}
              >
                {testState.status === 'testing' ? t('testing') : t('test')}
              </button>
              <button
                className="button-secondary danger-button"
                type="button"
                onClick={() => {
                  onForget();
                  setApiKey('');
                  setRemembered(false);
                  setTestState({ status: 'idle' });
                }}
              >
                {t('forget')}
              </button>
            </div>
            {testState.status === 'success' && (
              <p className="test-success wide-field">{t('testSuccess')}</p>
            )}
            {testState.status === 'missing' && (
              <p className="inline-warning wide-field">{t('missingConfig')}</p>
            )}
            {testState.status === 'error' && testState.issue && (
              <p className="inline-warning wide-field" role="alert">
                {issueText(t, testState.issue)}
              </p>
            )}
            <label className="wide-field">
              {t('reviewModel')}
              <input
                value={draft.reviewModel}
                onChange={(event) => update('reviewModel', event.target.value)}
                autoComplete="off"
              />
              <small>{t('reviewHelp')}</small>
            </label>
            <fieldset className="wide-field">
              <legend>{t('prices')}</legend>
              <div className="settings-grid">
                <label>
                  {t('inputPrice')}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={draft.inputPricePerMillion}
                    onChange={(event) =>
                      update('inputPricePerMillion', Math.max(0, Number(event.target.value)))
                    }
                  />
                </label>
                <label>
                  {t('outputPrice')}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={draft.outputPricePerMillion}
                    onChange={(event) =>
                      update('outputPricePerMillion', Math.max(0, Number(event.target.value)))
                    }
                  />
                </label>
              </div>
            </fieldset>
            <label>
              {t('coachFrequency')}
              <select
                value={draft.coachFrequency}
                onChange={(event) =>
                  update('coachFrequency', event.target.value as AiSettings['coachFrequency'])
                }
              >
                <option value="always">{t('freqAlways')}</option>
                <option value="mistakes">{t('freqMistakes')}</option>
                <option value="onDemand">{t('freqDemand')}</option>
              </select>
            </label>
            <label>
              {t('depth')}
              <select
                value={draft.explanationDepth}
                onChange={(event) =>
                  update('explanationDepth', event.target.value as AiSettings['explanationDepth'])
                }
              >
                <option value="beginner">{t('beginner')}</option>
                <option value="intermediate">{t('intermediate')}</option>
                <option value="advanced">{t('advanced')}</option>
              </select>
            </label>
            <label>
              {t('language')}
              <select
                value={draft.language}
                onChange={(event) =>
                  update('language', event.target.value as AiSettings['language'])
                }
              >
                <option value="es">{t('spanish')}</option>
                <option value="en">{t('english')}</option>
              </select>
            </label>
            <label>
              {t('notation')}
              <select
                value={draft.notation}
                onChange={(event) =>
                  update('notation', event.target.value as AiSettings['notation'])
                }
              >
                <option value="es">{t('spanish')} · C A T D R</option>
                <option value="en">{t('english')} · N B R Q K</option>
              </select>
            </label>
          </div>
          <div className="security-notes">
            <p>{t('security')}</p>
            <p>{t('corsHelp')}</p>
          </div>
          <div className="dialog-actions">
            <button className="button-secondary" type="button" onClick={onClose}>
              {t('cancel')}
            </button>
            <button className="button-primary" type="submit">
              {t('save')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
