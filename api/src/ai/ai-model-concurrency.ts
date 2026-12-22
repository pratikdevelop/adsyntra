export interface AiModelConcurrencyGate {
  acquire(): Promise<() => void>;
}

export class AiModelBusyError extends Error {
  readonly statusCode = 503;
  readonly retryAfterSeconds = 2;
  readonly code = "AI_MODEL_BUSY";

  constructor() {
    super("AI generation is busy. Please retry shortly.");
    this.name = "AiModelBusyError";
  }
}

type Waiter = (release: () => void) => void;

/** In-process implementation; the interface can be replaced by a shared gate. */
export class InMemoryAiModelConcurrencyGate implements AiModelConcurrencyGate {
  private active = 0;
  private readonly queue: Waiter[] = [];

  constructor(
    private readonly maxConcurrent: () => number,
    private readonly maxQueued = 4,
  ) {}

  acquire(): Promise<() => void> {
    if (this.active < this.maxConcurrent()) {
      this.active += 1;
      return Promise.resolve(this.createRelease());
    }

    if (this.queue.length >= this.maxQueued) {
      return Promise.reject(new AiModelBusyError());
    }

    return new Promise((resolve) => this.queue.push(resolve));
  }

  private createRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.queue.shift();
      if (next) {
        next(this.createRelease());
      } else {
        this.active = Math.max(0, this.active - 1);
      }
    };
  }
}

function configuredModelConcurrency(): number {
  const parsed = Number.parseInt(process.env.AI_MAX_CONCURRENT_MODEL_CALLS ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 32) : 2;
}

let concurrencyGate: AiModelConcurrencyGate = new InMemoryAiModelConcurrencyGate(
  configuredModelConcurrency,
);

export function setAiModelConcurrencyGate(gate: AiModelConcurrencyGate): void {
  concurrencyGate = gate;
}

export function getAiModelConcurrencyGate(): AiModelConcurrencyGate {
  return concurrencyGate;
}
