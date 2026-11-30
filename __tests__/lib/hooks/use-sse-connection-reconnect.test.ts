import { act, renderHook } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reconnectDelay, useSSEConnection } from "@/lib/hooks/use-sse-connection";
import { EntityApiError } from "@/types/entity-api-error";

const store = {
  setConnecting: vi.fn(),
  setConnected: vi.fn(),
  setReconnecting: vi.fn(),
  setError: vi.fn(),
  setDisconnected: vi.fn(),
};
vi.mock("@/lib/contexts/sse-connection-context", () => ({
  useSSEConnectionStore: (selector: (s: typeof store) => unknown) => selector(store),
}));

const getUser = vi.fn();
vi.mock("@/lib/api/users", () => ({ UserApi: { get: (id: string) => getUser(id) } }));

type MockSource = EventSource & { emitOpen(): void; emitError(e: Event): void };

// What UserApi.get really rejects with: EntityApi wraps the axios error.
const unauthorized = () =>
  new EntityApiError(
    "get",
    "/users/u-1",
    new AxiosError("Unauthorized", "ERR_BAD_REQUEST", undefined, undefined, {
      status: 401,
      statusText: "Unauthorized",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {},
    })
  );

// An HTTP error: the browser closes the stream. Flushes the login check.
async function failHttp(source: EventSource | null) {
  await act(async () => {
    Object.assign(source!, { readyState: 2 });
    (source as MockSource).emitError(new Event("error"));
  });
}

function dropNetwork(source: EventSource | null) {
  act(() => {
    Object.assign(source!, { readyState: 0 });
    (source as MockSource).emitError(new Event("error"));
  });
}

const open = (source: EventSource | null) => act(() => (source as MockSource).emitOpen());
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const render = () => renderHook(() => useSSEConnection(true, "u-1"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(1);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  getUser.mockReset().mockResolvedValue({});
  Object.values(store).forEach((fn) => fn.mockClear());
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("reconnectDelay", () => {
  it("doubles from 1s, caps at 30s, and jitters within the upper half", () => {
    expect([0, 1, 2, 5, 10].map(reconnectDelay)).toEqual([1000, 2000, 4000, 30_000, 30_000]);
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(reconnectDelay(3)).toBe(4000);
  });
});

describe("useSSEConnection after an HTTP error", () => {
  it("checks the login, then opens a new stream with backoff", async () => {
    const { result } = render();
    const first = result.current.eventSource;

    await failHttp(first);
    expect(first!.readyState).toBe(2);
    expect(getUser).toHaveBeenCalledWith("u-1");
    expect(store.setError).toHaveBeenCalledWith(expect.any(String), 0);
    wait(999);
    expect(result.current.eventSource).toBe(first);
    wait(1);
    const second = result.current.eventSource;
    expect(second).not.toBe(first);
    expect(store.setReconnecting).toHaveBeenCalled();

    await failHttp(second);
    wait(1999);
    expect(result.current.eventSource).toBe(second);
    wait(1);
    expect(result.current.eventSource).not.toBe(second);
  });

  it("stops when the login check answers 401", async () => {
    getUser.mockRejectedValue(unauthorized());
    const { result } = render();
    const first = result.current.eventSource;
    await failHttp(first);
    wait(60_000);
    expect(result.current.eventSource).toBe(first);
  });

  it("keeps retrying when the login check fails otherwise", async () => {
    getUser.mockRejectedValue(new Error("Network Error"));
    const { result } = render();
    const first = result.current.eventSource;
    await failHttp(first);
    wait(1000);
    expect(result.current.eventSource).not.toBe(first);
  });

  it("starts the backoff over once a stream has stayed open 30s", async () => {
    const { result } = render();
    await failHttp(result.current.eventSource);
    wait(1000);
    open(result.current.eventSource);
    expect(store.setConnected).toHaveBeenCalled();
    wait(30_000);

    const reopened = result.current.eventSource;
    await failHttp(reopened);
    wait(1000);
    expect(result.current.eventSource).not.toBe(reopened);
  });

  it("keeps backing off when a stream opens and fails again quickly", async () => {
    const { result } = render();
    await failHttp(result.current.eventSource);
    wait(1000);
    open(result.current.eventSource);
    wait(5000);

    const flapping = result.current.eventSource;
    await failHttp(flapping);
    wait(1999);
    expect(result.current.eventSource).toBe(flapping);
    wait(1);
    expect(result.current.eventSource).not.toBe(flapping);
  });

  it("doesn't count time spent dropped as stable", async () => {
    const { result } = render();
    await failHttp(result.current.eventSource);
    wait(1000);
    open(result.current.eventSource);
    wait(2000);
    dropNetwork(result.current.eventSource);
    wait(30_000);

    const dropped = result.current.eventSource;
    await failHttp(dropped);
    wait(1999);
    expect(result.current.eventSource).toBe(dropped);
    wait(1);
    expect(result.current.eventSource).not.toBe(dropped);
  });

  it("stops retrying on logout", async () => {
    const { result, rerender } = renderHook(({ loggedIn }) => useSSEConnection(loggedIn, "u-1"), {
      initialProps: { loggedIn: true },
    });
    await failHttp(result.current.eventSource);
    rerender({ loggedIn: false });
    wait(60_000);
    expect(result.current.eventSource).toBeNull();
  });

  it("closes the current stream on unmount", async () => {
    const { result, unmount } = render();
    await failHttp(result.current.eventSource);
    wait(1000);
    const current = result.current.eventSource!;
    unmount();
    expect(current.readyState).toBe(2);
  });
});

describe("useSSEConnection on a network drop", () => {
  it("leaves the retry to the browser", () => {
    const { result } = render();
    const first = result.current.eventSource;
    dropNetwork(first);
    expect(store.setReconnecting).toHaveBeenCalled();
    wait(60_000);
    expect(result.current.eventSource).toBe(first);
    expect(getUser).not.toHaveBeenCalled();
  });
});

describe("reconnects", () => {
  it("doesn't count the first open", () => {
    const { result } = render();
    open(result.current.eventSource);
    expect(result.current.reconnects).toBe(0);
  });

  it("counts the browser reopening a dropped stream", () => {
    const { result } = render();
    open(result.current.eventSource);
    dropNetwork(result.current.eventSource);
    open(result.current.eventSource);
    expect(result.current.reconnects).toBe(1);
  });

  it("counts a replacement stream opening, even one that never opened before", async () => {
    const { result } = render();
    await failHttp(result.current.eventSource);
    wait(1000);
    open(result.current.eventSource);
    expect(result.current.reconnects).toBe(1);
  });
});
