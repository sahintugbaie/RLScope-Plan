/**
 * ResetPasswordPage
 *
 * Supabase sends a password-reset email whose link contains a hash fragment:
 *   #access_token=...&type=recovery
 *
 * When the user clicks that link, this page:
 *  1. Detects the recovery session Supabase establishes via the fragment.
 *  2. Prompts for a new password.
 *  3. Calls supabase.auth.updateUser({ password }) to persist the change.
 *  4. Redirects to /dashboard on success.
 *
 * If the page is opened without a recovery session (e.g. stale link or
 * direct navigation), it shows an error and a link back to /login.
 */
import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'wouter';
import { Activity, Loader2, ShieldCheck, AlertTriangle } from 'lucide-react';
import { motion } from 'framer-motion';
import { supabase } from '@/lib/supabase';

type PageState = 'waiting' | 'ready' | 'success' | 'invalid';

export default function ResetPasswordPage() {
  const [, setLocation] = useLocation();

  const [pageState, setPageState] = useState<PageState>('waiting');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  /**
   * Supabase calls onAuthStateChange with event = 'PASSWORD_RECOVERY'
   * once it has processed the fragment and established a temporary session.
   * We wait for that event before showing the form.
   */
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event) => {
        if (event === 'PASSWORD_RECOVERY') {
          setPageState('ready');
        }
      },
    );

    // If the user already has an active session (e.g. tab was already open),
    // Supabase won't fire the event again. Check for an existing session.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        // Only show the form if we arrived here intentionally (from the email
        // link). We infer this from the URL hash containing `type=recovery`.
        // getSession alone can't tell us — we rely on the event above OR a
        // short timeout to avoid blocking indefinitely.
      }
    });

    // If no PASSWORD_RECOVERY event fires after 5 s, the link is invalid.
    const timeout = setTimeout(() => {
      setPageState((prev) => (prev === 'waiting' ? 'invalid' : prev));
    }, 5000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPageState('success');
      setTimeout(() => setLocation('/dashboard'), 2000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-primary/10 blur-[100px] rounded-full pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-accent/10 blur-[100px] rounded-full pointer-events-none" />

      <Link href="/" className="absolute top-8 left-8 flex items-center gap-2 group">
        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
          <Activity className="w-5 h-5 text-primary" />
        </div>
        <span className="font-bold text-lg tracking-tight">RLScope</span>
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl overflow-hidden relative z-10"
      >
        {/* ── Waiting for Supabase to validate the recovery token ── */}
        {pageState === 'waiting' && (
          <div className="p-8 flex flex-col items-center gap-4 text-center">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
            <p className="text-sm text-muted-foreground">
              Validating your reset link…
            </p>
          </div>
        )}

        {/* ── Invalid / expired link ── */}
        {pageState === 'invalid' && (
          <div className="p-8 flex flex-col items-center gap-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-destructive/10 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-destructive" />
            </div>
            <h1 className="text-xl font-bold">Link expired or invalid</h1>
            <p className="text-sm text-muted-foreground">
              Password reset links are single-use and expire after one hour.
              Request a new one from the login page.
            </p>
            <Link
              href="/login"
              className="mt-2 text-sm text-primary hover:underline font-medium"
            >
              Back to sign in →
            </Link>
          </div>
        )}

        {/* ── Success ── */}
        {pageState === 'success' && (
          <div className="p-8 flex flex-col items-center gap-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            </div>
            <h1 className="text-xl font-bold">Password updated</h1>
            <p className="text-sm text-muted-foreground">
              Your password has been changed. Redirecting to dashboard…
            </p>
            <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />
          </div>
        )}

        {/* ── New password form ── */}
        {pageState === 'ready' && (
          <div className="p-8">
            <div className="text-center mb-8">
              <h1 className="text-2xl font-bold mb-2">Set a new password</h1>
              <p className="text-sm text-muted-foreground">
                Choose a strong password for your RLScope account.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-md text-sm text-destructive">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2">
                <label
                  className="text-sm font-medium text-foreground"
                  htmlFor="new-password"
                >
                  New password
                </label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full bg-background border border-border rounded-md px-4 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary transition-all placeholder:text-muted-foreground/50"
                  required
                  minLength={8}
                />
              </div>

              <div className="space-y-2">
                <label
                  className="text-sm font-medium text-foreground"
                  htmlFor="confirm-password"
                >
                  Confirm password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat your new password"
                  className="w-full bg-background border border-border rounded-md px-4 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary transition-all placeholder:text-muted-foreground/50"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-primary text-primary-foreground py-2.5 rounded-md font-medium hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 mt-4 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Update password
              </button>
            </form>
          </div>
        )}
      </motion.div>
    </div>
  );
}
