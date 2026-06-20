/** A tiny id-keyed registry. Preserves registration order for `list()`. */
export class Registry<T extends { id: string }> {
  private items = new Map<string, T>();

  /** Registers an item by its id (re-registering replaces the previous one). */
  register(item: T): void {
    this.items.set(item.id, item);
  }

  /** Looks up a registered item. */
  get(id: string): T | undefined {
    return this.items.get(id);
  }

  /** All registered items, in registration order. */
  list(): T[] {
    return [...this.items.values()];
  }
}
