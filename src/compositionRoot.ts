import { GameSession } from './application/GameSession';
import { LEVELS } from './config/levels';
import { detectDefaultQuality } from './infrastructure/browser/quality';
import { StockfishEngine } from './infrastructure/engine/StockfishEngine';
import { MathRandom } from './infrastructure/random/MathRandom';
import { ChessJsRules } from './infrastructure/rules/ChessJsRules';
import { LocalStorageSettings } from './infrastructure/storage/LocalStorageSettings';

export function createCompositionRoot() {
  const storage = new LocalStorageSettings(window.localStorage);
  const settings = storage.loadSettings({ level: 10, quality: detectDefaultQuality() });
  const engine = new StockfishEngine();
  const session = new GameSession({
    rules: new ChessJsRules(),
    engine,
    levels: LEVELS,
    initialLevel: settings.level,
    random: new MathRandom(),
  });

  return { session, storage, settings };
}
