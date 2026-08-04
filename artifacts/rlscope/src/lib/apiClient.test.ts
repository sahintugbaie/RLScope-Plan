import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ---------------------------------------------------------------------------
// vi.hoisted ensures these functions exist when the vi.mock factory is called
// (vi.mock is hoisted to the top of the file by Vitest's transform).
// ---------------------------------------------------------------------------
const { mockGetSession, mockRefreshSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockRefreshSession: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
      refreshSession: mockRefreshSession,
    },
  },
}));

// Import after mocks are set up
import { apiFetch } from "./apiClient";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeResponse(status: number): Response {
  return new Response(null, { status });
}

function withToken(token: string | null) {
  mockGetSession.mockResolvedValue({
    data: { session: token ? { access_token: token } : null },
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("apiFetch", () => {
  let originalFetch: typeof fetch;
  let sessionExpiredFired: boolean;
  let cleanupListener: () => void;

  beforeEach(() => {
    originalFetch = global.fetch;
    sessionExpiredFired = false;
    const handler = () => { sessionExpiredFired = true; };
    window.addEventListener("session-expired", handler);
    cleanupListener = () => window.removeEventListener("session-expired", handler);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    cleanupListener();
    vi.clearAllMocks();
  });

  it("returns the response directly when the server responds with 200", async () => {
    withToken("token-abc");
    global.fetch = vi.fn().mockResolvedValue(makeResponse(200));

    const res = await apiFetch("/api/data");

    expect(res.status).toBe(200);
    expect(global.fetch).toHaveBeenCalledOnce();
    expect(sessionExpiredFired).toBe(false);
  });

  it("attaches the Authorization header from the current session", async () => {
    withToken("my-jwt");
    global.fetch = vi.fn().mockResolvedValue(makeResponse(200));

    await apiFetch("/api/data");

    const calledHeaders = (global.fetch as ReturnType<typeof vi.fn>).mock
      .calls[0][1].headers as Headers;
    expect(calledHeaders.get("Authorization")).toBe("Bearer my-jwt");
  });

  it("does not set Authorization when there is no active session", async () => {
    withToken(null);
    global.fetch = vi.fn().mockResolvedValue(makeResponse(200));

    await apiFetch("/api/public");

    const calledHeaders = (global.fetch as ReturnType<typeof vi.fn>).mock
      .calls[0][1].headers as Headers;
    expect(calledHeaders.get("Authorization")).toBeNull();
  });

  it("retries once after a successful token refresh on 401", async () => {
    withToken("old-token");
    mockRefreshSession.mockResolvedValue({ error: null });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(makeResponse(401))
      .mockResolvedValueOnce(makeResponse(200));

    const res = await apiFetch("/api/protected");

    expect(res.status).toBe(200);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(mockRefreshSession).toHaveBeenCalledOnce();
    expect(sessionExpiredFired).toBe(false);
  });

  it("fires session-expired when refresh succeeds but retry still returns 401", async () => {
    withToken("stale-token");
    mockRefreshSession.mockResolvedValue({ error: null });

    global.fetch = vi.fn().mockResolvedValue(makeResponse(401));

    const res = await apiFetch("/api/protected");

    expect(res.status).toBe(401);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(sessionExpiredFired).toBe(true);
  });

  it("fires session-expired and returns the original 401 when refresh fails", async () => {
    withToken("bad-token");
    mockRefreshSession.mockResolvedValue({ error: new Error("network") });

    global.fetch = vi.fn().mockResolvedValue(makeResponse(401));

    const res = await apiFetch("/api/protected");

    expect(res.status).toBe(401);
    // Fetch is NOT retried when refresh itself failed
    expect(global.fetch).toHaveBeenCalledOnce();
    expect(sessionExpiredFired).toBe(true);
  });

  it("fires session-expired and returns the original 401 when refresh throws", async () => {
    withToken("bad-token");
    mockRefreshSession.mockRejectedValue(new Error("timeout"));

    global.fetch = vi.fn().mockResolvedValue(makeResponse(401));

    const res = await apiFetch("/api/protected");

    expect(res.status).toBe(401);
    expect(global.fetch).toHaveBeenCalledOnce();
    expect(sessionExpiredFired).toBe(true);
  });

  it("forwards custom request options to fetch", async () => {
    withToken("tok");
    global.fetch = vi.fn().mockResolvedValue(makeResponse(201));

    await apiFetch("/api/items", {
      method: "POST",
      body: JSON.stringify({ name: "test" }),
    });

    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("/api/items");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ name: "test" }));
  });
});
