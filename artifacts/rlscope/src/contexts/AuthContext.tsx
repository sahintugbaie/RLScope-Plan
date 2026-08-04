import { createContext, useContext, useEffect, useState } from "react";
import { type Session, type User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  accessToken: string | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  session: null,
  accessToken: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Load the persisted session on mount (handles tab-restore: when the
    // user returns hours later, Supabase will silently refresh the token if
    // a valid refresh token is available, then fire TOKEN_REFRESHED below).
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setLoading(false);
      if (data.session) syncUser(data.session.access_token);
    });

    // onAuthStateChange fires for:
    //   INITIAL_SESSION  – first load (mirrors getSession above)
    //   SIGNED_IN        – login or token restored after tab-restore
    //   TOKEN_REFRESHED  – silent JWT rotation (triggered by autoRefreshToken)
    //   SIGNED_OUT       – explicit signOut or server-side revocation
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      if (session) syncUser(session.access_token);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  // Listen for the `session-expired` event dispatched by apiFetch when a 401
  // survives a token-refresh attempt. Sign out locally and redirect to /login.
  useEffect(() => {
    function handleSessionExpired() {
      supabase.auth.signOut().catch(() => {});
      toast({
        title: "Session expired",
        description: "Please sign in again to continue.",
        variant: "destructive",
      });
      // AuthProvider lives outside WouterRouter, so use a full navigation.
      // A brief delay lets the toast render before the DOM is replaced.
      setTimeout(() => {
        window.location.href = "/login";
      }, 300);
    }

    window.addEventListener("session-expired", handleSessionExpired);
    return () => window.removeEventListener("session-expired", handleSessionExpired);
  }, []);

  async function syncUser(token: string, attempt = 1) {
    try {
      const res = await fetch("/api/auth/sync", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok && attempt < 3) {
        // Retry up to 2 more times with brief back-off (500ms, 1s)
        await new Promise((r) => setTimeout(r, attempt * 500));
        return syncUser(token, attempt + 1);
      }
    } catch {
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, attempt * 500));
        return syncUser(token, attempt + 1);
      }
      // After 3 attempts give up silently — auth still works, only local DB sync failed
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider value={{ user, session, accessToken: session?.access_token ?? null, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
