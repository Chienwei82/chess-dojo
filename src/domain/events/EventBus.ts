type Listener<T> = (event: T) => void;
export type Unsubscribe = () => void;

export class EventBus<Events extends object> {
  private listeners = new Map<keyof Events, Set<Listener<never>>>();

  subscribe<Key extends keyof Events>(event: Key, listener: Listener<Events[Key]>): Unsubscribe {
    const listeners = this.listeners.get(event) ?? new Set<Listener<never>>();
    listeners.add(listener);
    this.listeners.set(event, listeners);

    return () => {
      listeners.delete(listener);
    };
  }

  emit<Key extends keyof Events>(event: Key, payload: Events[Key]): void {
    this.listeners.get(event)?.forEach((listener) => {
      (listener as Listener<Events[Key]>)(payload);
    });
  }

  clear(): void {
    this.listeners.clear();
  }
}
