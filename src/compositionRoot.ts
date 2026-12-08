import { AudioDirector } from './application/AudioDirector';
import { CoachChat } from './application/CoachChat';
import { GameReviewer } from './application/GameReviewer';
import { GameSession } from './application/GameSession';
import { CLASSIFICATION_CONFIG } from './config/classification';
import {
  DEFAULT_AUDIO_SETTINGS,
  MUSIC_PLAN,
  TENSION_CONFIG,
  TENSION_SMOOTHING,
} from './config/audio';
import { LEVELS } from './config/levels';
import { REVIEW_CONFIG } from './config/review';
import type { AiSettings } from './domain/llm';
import { WebAudioEngine } from './infrastructure/audio/WebAudioEngine';
import { detectDefaultQuality } from './infrastructure/browser/quality';
import { StockfishEngine } from './infrastructure/engine/StockfishEngine';
import { createLlmProvider } from './infrastructure/llm/LlmProviderFactory';
import { MathRandom } from './infrastructure/random/MathRandom';
import { SeededRandom } from './infrastructure/random/SeededRandom';
import { ChessJsRules } from './infrastructure/rules/ChessJsRules';
import { BrowserKeyStorage } from './infrastructure/storage/BrowserKeyStorage';
import { createArchive } from './infrastructure/storage/createArchive';
import { MemoryArchive } from './infrastructure/storage/MemoryArchive';
import { LocalAiSettings } from './infrastructure/storage/LocalAiSettings';
import { LocalStorageSettings } from './infrastructure/storage/LocalStorageSettings';

export function createCompositionRoot() {
  const storage = new LocalStorageSettings(window.localStorage);
  const aiStorage = new LocalAiSettings(window.localStorage);
  const keyStorage = new BrowserKeyStorage(window.sessionStorage, window.localStorage);
  const archive = createArchive();
  const settings = storage.loadSettings({
    level: 10,
    mode: 'manual',
    quality: detectDefaultQuality(),
    studyMode: false,
    reducedMotion: false,
    ...DEFAULT_AUDIO_SETTINGS,
  });
  const aiSettings = aiStorage.load();
  const storedKey = keyStorage.load();

  // Configuración compartida por rival, coach y revisión: una sola clave en memoria.
  const assistant: { settings: AiSettings; apiKey: string } = {
    settings: aiSettings,
    apiKey: storedKey.key,
  };
  const providerFactory = () =>
    assistant.apiKey && assistant.settings.model
      ? createLlmProvider(assistant.settings, assistant.apiKey)
      : null;

  const engine = new StockfishEngine();
  const session = new GameSession({
    rules: new ChessJsRules(),
    engine,
    levels: LEVELS,
    initialLevel: settings.level,
    initialMode: settings.mode,
    random: new MathRandom(),
    providerFactory: createLlmProvider,
    archive,
  });
  session.configureAi(aiSettings, storedKey.key);

  // Motor separado para ayuda, chat y revisión: cancelar una consulta no interrumpe el turno.
  const reviewer = new GameReviewer({
    engine: new StockfishEngine(),
    rules: new ChessJsRules(),
    providerFactory,
    classification: CLASSIFICATION_CONFIG,
    config: REVIEW_CONFIG,
    archive,
  });
  const chat = new CoachChat({
    engine: new StockfishEngine(),
    rules: new ChessJsRules(),
    providerFactory,
    classification: CLASSIFICATION_CONFIG,
  });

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

  const setAi = (next: AiSettings, apiKey: string): void => {
    assistant.settings = next;
    assistant.apiKey = apiKey;
    session.configureAi(next, apiKey);
  };

  return {
    session,
    storage,
    memoryOnly: archive instanceof MemoryArchive,
    settings,
    aiStorage,
    aiSettings,
    keyStorage,
    storedKey,
    audioDirector,
    archive,
    reviewer,
    chat,
    setAi,
    dataTransfer: { archive, settings: storage, aiSettings: aiStorage, keys: keyStorage },
  };
}
