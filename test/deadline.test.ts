import { describe, expect, it } from "vitest";
import { answerWithin, NoAnswerError } from "../src/deadline.js";

const never = () => new Promise<never>(() => undefined);

describe("answerWithin", () => {
  it("names the service and the limit when no answer comes", async () => {
    const asked = answerWithin({ service: "Stripe", ms: 20 }, never);
    await expect(asked).rejects.toThrow(NoAnswerError);
    await expect(
      answerWithin({ service: "Stripe", ms: 20 }, never),
    ).rejects.toThrow("Stripe did not answer in 1 second. Try again.");
  });

  it("ends at once when the caller stops, even if the call ignores it", async () => {
    const caller = new AbortController();
    const asked = answerWithin(
      { service: "Search", ms: 600_000, signal: caller.signal },
      never,
    );
    caller.abort(new Error("stopped by the person"));
    await expect(asked).rejects.toThrow("stopped by the person");
  });

  it("does not ask when the caller already stopped", async () => {
    let asked = false;
    await expect(
      answerWithin(
        { service: "Search", ms: 10, signal: AbortSignal.abort() },
        () => {
          asked = true;
          return Promise.resolve();
        },
      ),
    ).rejects.toThrow();
    expect(asked).toBe(false);
  });

  it("does not cut what is read after the answer", async () => {
    let held: AbortSignal | undefined;
    await answerWithin({ service: "Search", ms: 10 }, (signal) => {
      held = signal;
      return Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(held?.aborted).toBe(false);
  });
});
