import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { TrainingMode } from '../domain/ladder';
import type { RenderQuality, SimpleSettings, StoragePort } from '../domain/ports/StoragePort';

const SAVE_DELAY_MS = 200;

export interface PreferencesControls {
  quality: RenderQuality;
  studyMode: boolean;
  reducedMotion: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number;
  setQuality: Dispatch<SetStateAction<RenderQuality>>;
  setStudyMode: Dispatch<SetStateAction<boolean>>;
  setReducedMotion: Dispatch<SetStateAction<boolean>>;
  setMusicEnabled: Dispatch<SetStateAction<boolean>>;
  setSfxEnabled: Dispatch<SetStateAction<boolean>>;
  setMusicVolume: Dispatch<SetStateAction<number>>;
}

/**
 * Ajustes simples en estado de React con escritura diferida en `StoragePort`. El retraso evita
 * una escritura en localStorage por cada evento del slider de volumen o de calidad.
 */
export function usePreferences(
  storage: StoragePort,
  initial: SimpleSettings,
  level: number,
  mode: TrainingMode,
): PreferencesControls {
  const [quality, setQuality] = useState(initial.quality);
  const [studyMode, setStudyMode] = useState(initial.studyMode);
  const [reducedMotion, setReducedMotion] = useState(initial.reducedMotion);
  const [musicEnabled, setMusicEnabled] = useState(initial.musicEnabled);
  const [sfxEnabled, setSfxEnabled] = useState(initial.sfxEnabled);
  const [musicVolume, setMusicVolume] = useState(initial.musicVolume);
  const snapshot = useMemo<SimpleSettings>(
    () => ({
      level,
      mode,
      quality,
      studyMode,
      reducedMotion,
      musicEnabled,
      musicVolume,
      sfxEnabled,
    }),
    [level, mode, quality, studyMode, reducedMotion, musicEnabled, musicVolume, sfxEnabled],
  );
  const latest = useRef<SimpleSettings>(snapshot);

  useEffect(() => {
    latest.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    const timer = window.setTimeout(() => storage.saveSettings(snapshot), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [storage, snapshot]);

  // Al desmontar se vuelca el último estado pendiente para no perder el cambio más reciente.
  useEffect(() => () => storage.saveSettings(latest.current), [storage]);

  return {
    quality,
    studyMode,
    reducedMotion,
    musicEnabled,
    sfxEnabled,
    musicVolume,
    setQuality,
    setStudyMode,
    setReducedMotion,
    setMusicEnabled,
    setSfxEnabled,
    setMusicVolume,
  };
}
