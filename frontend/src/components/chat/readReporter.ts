/**
 * Throttles "I've read up to message N" reports: the first report goes out at once, later ones at most every
 * {@code intervalMs} (the newest wins), and nothing is sent unless the position moved forward.
 */
export interface ReadReporter {
  report: (messageId: number) => void;
  /** Forget the last position, e.g. when switching rooms. */
  reset: () => void;
  dispose: () => void;
}

export function createReadReporter(send: (messageId: number) => void, intervalMs = 2000): ReadReporter {
  let lastSent = 0;
  let lastSentAt = -Infinity;
  let pending: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    timer = null;
    if (pending != null && pending > lastSent) {
      lastSent = pending;
      lastSentAt = Date.now();
      send(pending);
    }
    pending = null;
  };

  return {
    report(messageId) {
      if (messageId <= 0 || messageId <= lastSent || (pending != null && messageId <= pending)) return;
      pending = messageId;
      if (timer) return;
      const wait = Math.max(0, lastSentAt + intervalMs - Date.now());
      if (wait === 0) flush();
      else timer = setTimeout(flush, wait);
    },
    reset() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
      lastSent = 0;
      lastSentAt = -Infinity;
    },
    dispose() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
