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

type Waiter = {
  resolve: (release: () => void) => void;
  reject: (error: AiModelBusyError) => void;
  timeout: ReturnType<typeof setTimeout>;
};

/** In-process implementation; the interface can be replaced by a shared gate. */
export class InMemoryAiModelConcurrencyGate implements AiModelConcurrencyGate {
  private active = 0;
  private readonly queue: Waiter[] = [];

  constructor(
    private readonly maxConcurrent: () => number,
    private readonly maxQueued = 4,
    private readonly maxQueueWaitMs = configuredModelQueueMaxWaitMs(),
  ) {}

  acquire(): Promise<() => void> {
    if (this.active < this.maxConcurrent()) {
      this.active += 1;
      return Promise.resolve(this.createRelease());
    }

    if (this.queue.length >= this.maxQueued) {
      return Promise.reject(new AiModelBusyError());
    }

    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        reject,
        timeout: setTimeout(() => {
          const queueIndex = this.queue.indexOf(waiter);
          if (queueIndex === -1) return;
          this.queue.splice(queueIndex, 1);
          reject(new AiModelBusyError());
        }, this.maxQueueWaitMs),
      };
      this.queue.push(waiter);
    });
  }

  private createRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.queue.shift();
      if (next) {
        clearTimeout(next.timeout);
        next.resolve(this.createRelease());
      } else {
        this.active = Math.max(0, this.active - 1);
      }
    };
  }
}

function configuredModelQueueMaxWaitMs(): number {
  const parsed = Number.parseInt(process.env.AI_MODEL_QUEUE_MAX_WAIT_MS ?? "", 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 15_000;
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
