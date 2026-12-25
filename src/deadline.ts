/** A service we called did not answer inside our own time limit. */
export class NoAnswerError extends Error {
  /** The error's kind, for logs. */
  override readonly name = "NoAnswerError";

  constructor(
    /** Who did not answer. */
    readonly service: string,
    /** How long we waited. */
    readonly limitMs: number,
    note: string,
  ) {
    super(`${service} did not answer in ${duration(limitMs)}. ${note}`);
  }
}

function duration(ms: number): string {
  if (ms >= 120_000) return `${String(Math.round(ms / 60_000))} minutes`;
  const seconds = Math.max(1, Math.round(ms / 1_000));
  return seconds === 1 ? "1 second" : `${String(seconds)} seconds`;
}

/** The limit on one call to something outside this process. */
export type AnswerLimit = Readonly<{
  /** Who is asked, as a person reads it: "Stripe", "The search service". */
  service: string;
  /** The longest wait for the answer. */
  ms: number;
  /** The caller's own stop. It ends the wait at once. */
  signal?: AbortSignal | null | undefined;
  /** What the person reads after the cause. */
  note?: string;
}>;

/**
 * Wait for `call` for at most `limit.ms`. The wait ends on time, or when the
 * caller stops it, also when the call ignores the signal it is given. The limit
 * ends with the answer: a streamed body read afterwards is not cut by time,
 * though the caller's own signal still stops it.
 */
export async function answerWithin<T>(
  limit: AnswerLimit,
  call: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  limit.signal?.throwIfAborted();
  const late = new AbortController();
  const signal = limit.signal
    ? AbortSignal.any([limit.signal, late.signal])
    : late.signal;
  let stop = (): void => undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = () => {
      reject(
        signal.reason instanceof Error ? signal.reason : new Error("Stopped"),
      );
    };
    signal.addEventListener("abort", stop, { once: true });
  });
  const timer = setTimeout(() => {
    late.abort(
      new NoAnswerError(limit.service, limit.ms, limit.note ?? "Try again."),
    );
  }, limit.ms);
  try {
    return await Promise.race([call(signal), stopped]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
