import React, { useState, useEffect } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
  Database,
  Plus,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Loader2,
  Eye,
  EyeOff,
  AlertTriangle,
  Info,
  Link2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useProject } from "@/contexts/ProjectContext";

interface ConnectedProject {
  id: string;
  name: string;
  supabaseUrl: string;
  hasServiceRoleKey: boolean;
  createdAt: string;
  lastSyncedAt: string | null;
}

export default function ConnectProjectPage() {
  const { accessToken } = useAuth();
  const { activeProjectId, setActiveProjectId } = useProject();

  const [projects, setProjects] = useState<ConnectedProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [supabaseUrl, setSupabaseUrl] = useState("");
  const [anonKey, setAnonKey] = useState("");
  const [serviceRoleKey, setServiceRoleKey] = useState("");
  const [showAnonKey, setShowAnonKey] = useState(false);
  const [showServiceKey, setShowServiceKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const headers = (extra?: HeadersInit): HeadersInit => ({
    "Content-Type": "application/json",
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...extra,
  });

  async function loadProjects() {
    setLoadingProjects(true);
    try {
      const res = await fetch("/api/projects", { headers: headers() });
      if (res.ok) {
        const data = await res.json();
        setProjects(data);
      }
    } catch {
      // silently fail
    } finally {
      setLoadingProjects(false);
    }
  }

  useEffect(() => {
    if (accessToken) loadProjects();
  }, [accessToken]);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          name,
          supabaseUrl,
          anonKey,
          serviceRoleKey: serviceRoleKey || undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? "Failed to connect project");
      }
      const project = await res.json();
      setProjects((prev) => [...prev, project]);
      setActiveProjectId(project.id);
      setName("");
      setSupabaseUrl("");
      setAnonKey("");
      setServiceRoleKey("");
      setSubmitSuccess(true);
      setTimeout(() => setSubmitSuccess(false), 3000);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "DELETE",
        headers: headers(),
      });
      if (res.ok || res.status === 204) {
        setProjects((prev) => prev.filter((p) => p.id !== id));
        if (activeProjectId === id) setActiveProjectId(null);
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <DashboardLayout>
      <header className="h-14 border-b border-border bg-card/50 px-6 flex items-center sticky top-0 z-30 backdrop-blur-xl shrink-0">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-primary" />
          <h1 className="text-base font-bold tracking-tight">Connect Project</h1>
        </div>
      </header>

      <div className="p-6 max-w-2xl mx-auto space-y-8">
        {/* Connected projects list */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Connected Projects
          </h2>

          {loadingProjects ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading…
            </div>
          ) : projects.length === 0 ? (
            <div className="text-center py-10 border border-dashed border-border/50 rounded-xl text-muted-foreground text-sm">
              <Database className="w-8 h-8 mx-auto mb-3 opacity-30" />
              No projects connected yet.
            </div>
          ) : (
            <div className="space-y-2">
              {projects.map((project) => (
                <div
                  key={project.id}
                  className={`flex items-center gap-3 p-4 rounded-xl border transition-colors ${
                    activeProjectId === project.id
                      ? "border-primary/30 bg-primary/5"
                      : "border-border bg-card/50"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm truncate">{project.name}</p>
                      {activeProjectId === project.id && (
                        <span className="text-[10px] font-bold text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded-full uppercase">
                          Active
                        </span>
                      )}
                      {project.hasServiceRoleKey && (
                        <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded-full">
                          Service key
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground font-mono truncate mt-0.5">
                      {project.supabaseUrl}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {activeProjectId !== project.id && (
                      <button
                        onClick={() => setActiveProjectId(project.id)}
                        className="text-xs text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-md hover:bg-secondary/50 transition-colors border border-border/50"
                        data-testid={`btn-set-active-${project.id}`}
                      >
                        Set Active
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(project.id)}
                      disabled={deletingId === project.id}
                      className="p-1.5 text-muted-foreground/60 hover:text-destructive rounded-md hover:bg-destructive/10 transition-colors"
                      data-testid={`btn-delete-project-${project.id}`}
                    >
                      {deletingId === project.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Connect new project form */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-border/50 bg-secondary/20 flex items-center gap-2">
            <Plus className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-semibold">Connect a Supabase Project</h2>
          </div>

          <form onSubmit={handleConnect} className="p-6 space-y-4">
            {submitSuccess && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Project connected successfully and set as active.
              </div>
            )}
            {submitError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-sm text-destructive">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {submitError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Project Name <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="My Supabase App"
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                data-testid="input-project-name"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Project URL <span className="text-destructive">*</span>
              </label>
              <input
                type="url"
                value={supabaseUrl}
                onChange={(e) => setSupabaseUrl(e.target.value)}
                required
                placeholder="https://your-project.supabase.co"
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                data-testid="input-project-url"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Anon Key <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <input
                  type={showAnonKey ? "text" : "password"}
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  required
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  className="w-full bg-background border border-border rounded-md px-3 py-2 pr-10 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                  data-testid="input-project-anon-key"
                />
                <button
                  type="button"
                  onClick={() => setShowAnonKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showAnonKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Service Role Key{" "}
                <span className="text-muted-foreground/60 font-normal">(optional)</span>
              </label>
              <div className="relative">
                <input
                  type={showServiceKey ? "text" : "password"}
                  value={serviceRoleKey}
                  onChange={(e) => setServiceRoleKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  className="w-full bg-background border border-border rounded-md px-3 py-2 pr-10 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                  data-testid="input-project-service-key"
                />
                <button
                  type="button"
                  onClick={() => setShowServiceKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showServiceKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-muted-foreground/70 bg-secondary/30 border border-border/30 rounded-md p-2.5 mt-1">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary/60" />
                The service role key enables full RLS policy inspection and
                simulation. It is encrypted with AES-256 before storage and is
                never exposed to the browser.
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !name || !supabaseUrl || !anonKey}
              className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-2.5 rounded-lg hover:bg-primary/90 transition-all font-semibold text-sm shadow-lg shadow-primary/20 disabled:opacity-60"
              data-testid="btn-connect-project"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Link2 className="w-4 h-4" />
              )}
              Connect Project
            </button>
          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
