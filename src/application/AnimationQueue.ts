import type { MoveAnimationPlan } from '../domain/animation';

interface ActiveAnimation {
  plan: MoveAnimationPlan;
  elapsedMs: number;
}

export class AnimationQueue {
  private current: ActiveAnimation | null = null;
  private readonly pending: MoveAnimationPlan[] = [];
  private previousTime: number | null = null;
  private paused = false;

  constructor(
    private readonly onStart: (plan: MoveAnimationPlan) => void,
    private readonly onFinish: (plan: MoveAnimationPlan) => void,
    private readonly onActivityChange: (active: boolean) => void,
  ) {}

  get active(): ActiveAnimation | null {
    return this.current;
  }

  get isAnimating(): boolean {
    return this.current !== null || this.pending.length > 0;
  }

  enqueue(plan: MoveAnimationPlan): void {
    const wasIdle = !this.isAnimating;
    this.pending.push(plan);
    if (!this.current) this.startNext();
    if (wasIdle) this.onActivityChange(true);
  }

  tick(now: number): void {
    if (this.paused || !this.current) {
      this.previousTime = null;
      return;
    }
    if (this.previousTime === null) {
      this.previousTime = now;
      return;
    }
    this.current.elapsedMs += Math.max(0, now - this.previousTime);
    this.previousTime = now;
    if (this.current.elapsedMs >= this.current.plan.durationMs) this.finishCurrent();
  }

  get progress(): number {
    if (!this.current) return 0;
    return Math.min(1, this.current.elapsedMs / this.current.plan.durationMs);
  }

  skip(): void {
    if (!this.current) return;
    this.current.elapsedMs = this.current.plan.durationMs;
    this.finishCurrent();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.previousTime = null;
  }

  clear(): void {
    const wasActive = this.isAnimating;
    this.current = null;
    this.pending.length = 0;
    this.previousTime = null;
    if (wasActive) this.onActivityChange(false);
  }

  private startNext(): void {
    const plan = this.pending.shift() ?? null;
    this.current = plan ? { plan, elapsedMs: 0 } : null;
    this.previousTime = null;
    if (this.current) this.onStart(this.current.plan);
  }

  private finishCurrent(): void {
    if (!this.current) return;
    const finished = this.current.plan;
    this.current = null;
    this.onFinish(finished);
    this.startNext();
    if (!this.current) this.onActivityChange(false);
  }
}
