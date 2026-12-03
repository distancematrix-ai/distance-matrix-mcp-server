/** Requests in progress, in total and per API key. */
export class InFlight {
  private total = 0;
  private readonly perKey = new Map<string, number>();
  private idleWaiters: Array<() => void> = [];

  constructor(
    private readonly maxTotal: number,
    private readonly maxPerKey: number,
  ) {}

  /** Reserves a slot; returns which limit is reached when it cannot. */
  acquire(keyHash: string | undefined): "server" | "key" | undefined {
    if (this.total >= this.maxTotal) return "server";
    const ofKey = keyHash ? (this.perKey.get(keyHash) ?? 0) : 0;
    if (keyHash && ofKey >= this.maxPerKey) return "key";
    this.total++;
    if (keyHash) this.perKey.set(keyHash, ofKey + 1);
    return undefined;
  }

  release(keyHash: string | undefined): void {
    this.total--;
    if (keyHash) {
      const left = (this.perKey.get(keyHash) ?? 1) - 1;
      if (left > 0) this.perKey.set(keyHash, left);
      else this.perKey.delete(keyHash);
    }
    if (this.total === 0) for (const resolve of this.idleWaiters.splice(0)) resolve();
  }

  /** Resolves once no request is in progress. */
  idle(): Promise<void> {
    return this.total === 0 ? Promise.resolve() : new Promise((resolve) => this.idleWaiters.push(resolve));
  }
}
