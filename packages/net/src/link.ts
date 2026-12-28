export interface Listener {
  message(message: unknown): void;
  closed(): void;
}

/** One connection between two phones. Messages arrive in order or the link closes. */
export interface Link {
  send(message: unknown): void;
  close(): void;
  listen(on: Listener): void;
}

const BEAT = 3000;
const SILENCE = 11_000;

/**
 * Turns a raw connection into a Link: checks that the other side is still there, and reports a loss once.
 * `close` lets messages that were just sent go out first.
 */
export class Wire implements Link {
  private on: Listener | null = null;
  private early: unknown[] = [];
  private heard = Date.now();
  private over = false;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly raw: { send(message: unknown): void; close(): void };

  constructor(raw: { send(message: unknown): void; close(): void }) {
    this.raw = raw;
    this.timer = setInterval(() => {
      if (Date.now() - this.heard > SILENCE) {
        this.lost();
        this.raw.close();
      } else {
        this.raw.send({ beat: 1 });
      }
    }, BEAT);
  }

  listen(on: Listener) {
    this.on = on;
    for (const message of this.early.splice(0)) on.message(message);
  }

  send(message: unknown) {
    if (!this.over) this.raw.send(message);
  }

  close() {
    if (this.over) return;
    this.stop();
    setTimeout(() => this.raw.close(), 300);
  }

  /** Called with everything the raw connection delivers. */
  hear(message: unknown) {
    if (this.over) return;
    this.heard = Date.now();
    if (typeof message === 'object' && message !== null && 'beat' in message) return;
    if (this.on) this.on.message(message);
    else this.early.push(message);
  }

  /** Called when the raw connection is gone. */
  lost() {
    if (this.over) return;
    this.stop();
    this.on?.closed();
  }

  private stop() {
    this.over = true;
    clearInterval(this.timer);
  }
}
