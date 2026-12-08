import { AudioDirector } from './application/AudioDirector';
import { GameSession } from './application/GameSession';
import {
  DEFAULT_AUDIO_SETTINGS,
  MUSIC_PLAN,
  TENSION_CONFIG,
  TENSION_SMOOTHING,
} from './config/audio';
import { LEVELS } from './config/levels';
import { WebAudioEngine } from './infrastructure/audio/WebAudioEngine';
import { detectDefaultQuality } from './infrastructure/browser/quality';
import { StockfishEngine } from './infrastructure/engine/StockfishEngine';
import { createLlmProvider } from './infrastructure/llm/LlmProviderFactory';
import { MathRandom } from './infrastructure/random/MathRandom';
import { SeededRandom } from './infrastructure/random/SeededRandom';
import { ChessJsRules } from './infrastructure/rules/ChessJsRules';
import { BrowserKeyStorage } from './infrastructure/storage/BrowserKeyStorage';
import { LocalAiSettings } from './infrastructure/storage/LocalAiSettings';
import { LocalStorageSettings } from './infrastructure/storage/LocalStorageSettings';

export function createCompositionRoot() {
  const storage = new LocalStorageSettings(window.localStorage);
  const aiStorage = new LocalAiSettings(window.localStorage);
  const keyStorage = new BrowserKeyStorage(window.sessionStorage, window.localStorage);
  const settings = storage.loadSettings({
    level: 10,
    quality: detectDefaultQuality(),
    studyMode: false,
    reducedMotion: false,
    ...DEFAULT_AUDIO_SETTINGS,
  });
  const aiSettings = aiStorage.load();
  const storedKey = keyStorage.load();
  const engine = new StockfishEngine();
  const session = new GameSession({
    rules: new ChessJsRules(),
    engine,
    levels: LEVELS,
    initialLevel: settings.level,
    random: new MathRandom(),
    providerFactory: createLlmProvider,
  });
  session.configureAi(aiSettings, storedKey.key);

  const audioDirector = new AudioDirector({
    audio: new WebAudioEngine({ plan: MUSIC_PLAN, random: new SeededRandom(Date.now()) }),
    session,
    tension: TENSION_CONFIG,
    smoothing: TENSION_SMOOTHING,
    settings: {
      musicEnabled: settings.musicEnabled,
      musicVolume: settings.musicVolume,
      sfxEnabled: settings.sfxEnabled,
    },
  });

  return {
    session,
    storage,
    settings,
    aiStorage,
    aiSettings,
    keyStorage,
    storedKey,
    audioDirector,
  };
}
