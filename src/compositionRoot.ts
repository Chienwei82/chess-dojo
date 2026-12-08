import { GameSession } from './application/GameSession';
import { LEVELS } from './config/levels';
import { detectDefaultQuality } from './infrastructure/browser/quality';
import { StockfishEngine } from './infrastructure/engine/StockfishEngine';
import { createLlmProvider } from './infrastructure/llm/LlmProviderFactory';
import { MathRandom } from './infrastructure/random/MathRandom';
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

  return { session, storage, settings, aiStorage, aiSettings, keyStorage, storedKey };
}
