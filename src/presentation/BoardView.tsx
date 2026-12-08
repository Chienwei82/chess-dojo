import { useEffect, useRef, useState } from 'react';
import type { MoveAnimationPlan } from '../domain/animation';
import type { GameSnapshot, Square } from '../domain/chess';
import type { Mood } from '../domain/llm';
import type { RenderQuality } from '../domain/ports/StoragePort';
import { SceneController } from '../rendering/SceneController';

interface BoardViewProps {
  game: GameSnapshot;
  selectedSquare: Square | null;
  onSquareSelect: (square: Square) => void;
  onMoveAnimation: (plan: MoveAnimationPlan) => void;
  quality: RenderQuality;
  view: 'orbit' | 'top';
  studyMode: boolean;
  reducedMotion: boolean;
  mood: Mood;
  skipLabel: string;
}

export function BoardView({
  game,
  selectedSquare,
  onSquareSelect,
  onMoveAnimation,
  quality,
  view,
  studyMode,
  reducedMotion,
  mood,
  skipLabel,
}: BoardViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const initialQuality = useRef(quality);
  const animationHandler = useRef(onMoveAnimation);
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    animationHandler.current = onMoveAnimation;
  }, [onMoveAnimation]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const controller = new SceneController(
      container,
      onSquareSelect,
      initialQuality.current,
      setIsAnimating,
      (plan) => animationHandler.current(plan),
    );
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [onSquareSelect]);

  useEffect(() => {
    controllerRef.current?.update({
      game,
      selectedSquare,
      legalMoves: selectedSquare
        ? game.legalMoves.filter((move) => move.from === selectedSquare)
        : [],
    });
  }, [game, selectedSquare]);

  useEffect(() => {
    controllerRef.current?.setQuality(quality);
  }, [quality]);
  useEffect(() => {
    controllerRef.current?.setPreferences({ studyMode, reducedMotion });
  }, [studyMode, reducedMotion]);
  useEffect(() => {
    controllerRef.current?.setMood(mood);
  }, [mood]);
  useEffect(() => {
    controllerRef.current?.setView(view);
  }, [view]);

  return (
    <div className="board-canvas" ref={containerRef}>
      {isAnimating && (
        <button
          className="skip-animation"
          type="button"
          onClick={() => controllerRef.current?.skipAnimation()}
        >
          {skipLabel}
        </button>
      )}
    </div>
  );
}
