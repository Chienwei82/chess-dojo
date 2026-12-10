import type { KeyboardEvent } from 'react';
import type { MessageKey, Translator } from '../i18n';

export type PanelTab = 'play' | 'train' | 'settings';

const TABS: { id: PanelTab; label: MessageKey }[] = [
  { id: 'play', label: 'tabPlay' },
  { id: 'train', label: 'tabTrain' },
  { id: 'settings', label: 'tabSettings' },
];

interface PanelTabsProps {
  active: PanelTab;
  onChange: (tab: PanelTab) => void;
  t: Translator;
}

export function PanelTabs({ active, onChange, t }: PanelTabsProps) {
  const select = (index: number) => {
    const tab = TABS[index];
    if (!tab) return;
    onChange(tab.id);
    document.getElementById(`tab-${tab.id}`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'Home') {
      event.preventDefault();
      select(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      select(TABS.length - 1);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      select((index + 1) % TABS.length);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      select((index - 1 + TABS.length) % TABS.length);
    }
  };

  return (
    <div className="panel-tabs" role="tablist" aria-label={t('panelSections')}>
      {TABS.map((tab, index) => (
        <button
          key={tab.id}
          id={`tab-${tab.id}`}
          className={active === tab.id ? 'active' : ''}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          aria-controls={`panel-${tab.id}`}
          tabIndex={active === tab.id ? 0 : -1}
          onClick={() => onChange(tab.id)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {t(tab.label)}
        </button>
      ))}
    </div>
  );
}
