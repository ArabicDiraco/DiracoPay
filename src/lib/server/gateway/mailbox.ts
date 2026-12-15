/**
 * A small in-memory event queue with long-polling: the phone and the browser each read their own
 * mailbox with GET …/events?after=<cursor>, which waits up to 25 seconds for something new.
 */
export interface MailItem {
  seq: number;
  type: string;
  data: Record<string, unknown>;
  at: number;
}

const KEEP = 64;

export class Mailbox {
  private items: MailItem[] = [];
  private next = 1;
  private waiters = new Set<() => void>();

  push(type: string, data: Record<string, unknown> = {}) {
    this.items.push({ seq: this.next++, type, data, at: Date.now() });
    if (this.items.length > KEEP) this.items.splice(0, this.items.length - KEEP);
    this.wakeAll();
  }

  since(after: number): MailItem[] {
    return this.items.filter((i) => i.seq > after);
  }

  get cursor(): number {
    return this.next - 1;
  }

  wakeAll() {
    const waiters = this.waiters;
    this.waiters = new Set();
    for (const w of waiters) w();
  }

  /** Resolves with new items, or an empty list after `timeoutMs` or when the request is aborted. */
  wait(after: number, timeoutMs: number, signal?: AbortSignal): Promise<MailItem[]> {
    const ready = this.since(after);
    if (ready.length) return Promise.resolve(ready);
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.waiters.delete(finish);
        signal?.removeEventListener('abort', finish);
        resolve(this.since(after));
      };
      const timer = setTimeout(finish, timeoutMs);
      this.waiters.add(finish);
      signal?.addEventListener('abort', finish, { once: true });
    });
  }
}
