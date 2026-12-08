import { describe, expect, it, vi } from 'vitest';
import type { MoveAnimationPlan } from '../domain/animation';
import { AnimationQueue } from './AnimationQueue';

const plan = (id: string, durationMs = 500): MoveAnimationPlan =>
  ({ id, durationMs }) as MoveAnimationPlan;

describe('AnimationQueue', () => {
  it('serializa animaciones, avanza con el reloj y desbloquea al terminar', () => {
    const start = vi.fn();
    const finish = vi.fn();
    const activity = vi.fn();
    const queue = new AnimationQueue(start, finish, activity);
    queue.enqueue(plan('one'));
    queue.enqueue(plan('two', 700));

    expect(start).toHaveBeenCalledWith(expect.objectContaining({ id: 'one' }));
    queue.tick(100);
    queue.tick(350);
    expect(queue.progress).toBe(0.5);
    queue.tick(600);
    expect(finish).toHaveBeenCalledWith(expect.objectContaining({ id: 'one' }));
    expect(start).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'two' }));
    queue.tick(600);
    queue.tick(1_300);
    expect(queue.isAnimating).toBe(false);
    expect(activity.mock.calls).toEqual([[true], [false]]);
  });

  it('salta solo la animación actual y no acumula tiempo oculto', () => {
    const finish = vi.fn();
    const queue = new AnimationQueue(vi.fn(), finish, vi.fn());
    queue.enqueue(plan('one'));
    queue.enqueue(plan('two'));
    queue.skip();
    expect(finish).toHaveBeenCalledTimes(1);
    expect(queue.active?.plan.id).toBe('two');

    queue.tick(100);
    queue.setPaused(true);
    queue.tick(10_000);
    queue.setPaused(false);
    queue.tick(20_000);
    expect(queue.progress).toBe(0);
    queue.clear();
    expect(queue.isAnimating).toBe(false);
  });
});
