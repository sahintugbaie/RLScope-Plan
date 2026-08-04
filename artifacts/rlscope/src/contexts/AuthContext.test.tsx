import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, waitFor } from "@testing-library/react";

// ---------------------------------------------------------------------------
// vi.hoisted keeps mock references available inside the hoisted vi.mock factory
// ---------------------------------------------------------------------------
const {
  mockGetSession,
  mockOnAuthStateChange,
  mockSignOut,
  mockToast,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockOnAuthStateChange: vi.fn(),
  mockSignOut: vi.fn(),
  mockToast: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
      onAuthStateChange: mockOnAuthStateChange,
      signOut: mockSignOut,
    },
  },
}));

vi.mock("@/hooks/use-toast", () => ({
  toast: mockToast,
}));

// Import after mocks
import { AuthProvider, useAuth } from "./AuthContext";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSubscription() {
  return { data: { subscription: { unsubscribe: vi.fn() } } };
}

function AuthConsumer() {
  const { signOut } = useAuth();
  return <button data-testid="sign-out" onClick={signOut} />;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AuthContext – session-expired event", () => {
  beforeEach(() => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockOnAuthStateChange.mockReturnValue(makeSubscription());
    mockSignOut.mockResolvedValue({});
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("calls supabase.auth.signOut and shows a destructive toast when session-expired fires", async () => {
    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await act(async () => {
      window.dispatchEvent(new CustomEvent("session-expired"));
    });

    expect(mockSignOut).toHaveBeenCalledOnce();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" })
    );
  });

  it("includes 'Session expired' in the toast title", async () => {
    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await act(async () => {
      window.dispatchEvent(new CustomEvent("session-expired"));
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Session expired" })
    );
  });

  it("removes the session-expired listener on unmount", async () => {
    const { unmount } = render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    unmount();

    const callsBefore = mockSignOut.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new CustomEvent("session-expired"));
    });

    expect(mockSignOut.mock.calls.length).toBe(callsBefore);
  });
});

describe("AuthContext – signOut", () => {
  beforeEach(() => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockOnAuthStateChange.mockReturnValue(makeSubscription());
    mockSignOut.mockResolvedValue({});
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("delegates to supabase.auth.signOut when signOut() is called", async () => {
    const { getByTestId } = render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await act(async () => {
      getByTestId("sign-out").click();
    });

    expect(mockSignOut).toHaveBeenCalledOnce();
  });
});

describe("AuthContext – initial session load", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("exposes user once getSession resolves", async () => {
    const fakeSession = {
      access_token: "tok",
      user: { id: "user-1", email: "a@b.com" },
    };

    mockGetSession.mockResolvedValue({ data: { session: fakeSession } });
    mockOnAuthStateChange.mockReturnValue(makeSubscription());

    global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    let capturedUser: unknown = undefined;
    function UserCapture() {
      const { user } = useAuth();
      capturedUser = user;
      return null;
    }

    render(
      <AuthProvider>
        <UserCapture />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(capturedUser).toEqual(fakeSession.user);
    });
  });
});
