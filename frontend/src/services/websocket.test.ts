import { beforeEach, describe, expect, it, vi } from 'vitest';

// A fake STOMP client that records its config and lets the test drive connects.
const instances: any[] = [];
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    connectHeaders: Record<string, string> = {};
    subscribe = vi.fn((topic: string) => ({ topic, unsubscribe: vi.fn() }));
    activate = vi.fn();
    deactivate = vi.fn();
    config: any;
    constructor(config: any) {
      this.config = config;
      instances.push(this);
    }
  },
}));
vi.mock('sockjs-client', () => ({ default: class {} }));

const ensureFreshAccessToken = vi.fn();
vi.mock('./session', () => ({ ensureFreshAccessToken: () => ensureFreshAccessToken() }));

const { WebSocketService } = await import('./websocket');

beforeEach(() => {
  instances.length = 0;
  ensureFreshAccessToken.mockReset();
});

describe('WebSocketService reconnects', () => {
  it('fetches a fresh access token before every connect attempt', async () => {
    const ws = new WebSocketService();
    ws.connect();
    const client = instances[0];

    ensureFreshAccessToken.mockResolvedValueOnce('first');
    await client.config.beforeConnect();
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer first' });

    ensureFreshAccessToken.mockResolvedValueOnce('renewed');
    await client.config.beforeConnect(); // what stompjs calls on its automatic reconnect
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer renewed' });
  });

  it('re-subscribes every topic after a reconnect', () => {
    const ws = new WebSocketService();
    ws.connect();
    const client = instances[0];
    client.config.onConnect();
    ws.subscribeToRoom('r1', () => {});
    ws.subscribeToUserNotices(() => {});
    expect(client.subscribe).toHaveBeenCalledTimes(2);

    client.config.onWebSocketClose();
    client.config.onConnect(); // new STOMP session: the broker has forgotten the old subscriptions
    const topics = client.subscribe.mock.calls.map((c: any[]) => c[0]);
    expect(topics).toEqual(['/topic/room/r1', '/user/queue/errors', '/topic/room/r1', '/user/queue/errors']);
  });

  it('does not resubscribe a room that was left', () => {
    const ws = new WebSocketService();
    ws.connect();
    const client = instances[0];
    client.config.onConnect();
    ws.subscribeToRoom('r1', () => {});
    ws.unsubscribeRoom('r1');

    client.config.onConnect();
    expect(client.subscribe).toHaveBeenCalledTimes(1);
  });
});
