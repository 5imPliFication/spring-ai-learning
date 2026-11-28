import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReadReporter } from './readReporter';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createReadReporter', () => {
  it('sends the first report at once, then at most every interval with the newest position', () => {
    const send = vi.fn();
    const r = createReadReporter(send, 2000);
    r.report(5);
    expect(send).toHaveBeenCalledWith(5);

    r.report(6);
    r.report(8);
    r.report(7); // older than pending: ignored
    expect(send).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2000);
    expect(send).toHaveBeenLastCalledWith(8);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('never re-sends or goes backwards, and ignores temporary ids', () => {
    const send = vi.fn();
    const r = createReadReporter(send, 2000);
    r.report(5);
    vi.advanceTimersByTime(5000);
    r.report(5);
    r.report(3);
    r.report(-1);
    vi.advanceTimersByTime(5000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('starts over after reset and sends nothing after dispose', () => {
    const send = vi.fn();
    const r = createReadReporter(send, 2000);
    r.report(5);
    r.reset();
    r.report(2);
    expect(send).toHaveBeenLastCalledWith(2);
    r.report(9);
    r.dispose();
    vi.advanceTimersByTime(5000);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
