import React from 'react';
import { Link } from 'wouter';
import { Navbar } from '../components/layout/Navbar';
import {
  Activity,
  FlaskConical,
  ScanSearch,
  ShieldCheck,
  Lightbulb,
  ChevronRight,
  Database,
  ArrowRight,
} from 'lucide-react';
import { motion } from 'framer-motion';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Navbar />

      {/* ── Hero ──────────────────────────────────────────── */}
      <section className="relative pt-32 pb-20 overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-primary/20 blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 pointer-events-none" />

        <div className="container mx-auto px-6 relative z-10 text-center max-w-4xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-secondary/50 border border-border text-sm text-primary mb-8"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>RLS auditing for Supabase projects</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="text-5xl md:text-7xl font-bold tracking-tighter mb-6 bg-gradient-to-br from-foreground to-foreground/50 bg-clip-text text-transparent"
          >
            You write the policies. <br />
            <span className="text-primary">We explain why they work.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="text-lg md:text-xl text-muted-foreground mb-10 max-w-2xl mx-auto"
          >
            Simulate Supabase Row Level Security policies against any JWT claim
            and row payload. Understand exactly why a request is ALLOWED or
            DENIED — clause by clause.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <Link
              href="/dashboard"
              className="px-8 py-4 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-all shadow-[0_0_40px_-10px_rgba(79,110,247,0.5)] flex items-center gap-2 group w-full sm:w-auto justify-center"
              data-testid="btn-hero-cta"
            >
              Start Simulating Free
              <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
            <a
              href="#how-it-works"
              className="px-8 py-4 bg-secondary text-foreground border border-border rounded-lg font-medium hover:bg-secondary/70 transition-all flex items-center gap-2 w-full sm:w-auto justify-center"
              data-testid="btn-hero-how"
            >
              <Activity className="w-4 h-4 text-muted-foreground" />
              How it works
            </a>
          </motion.div>

          {/* Code-like demo snippet */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, delay: 0.6 }}
            className="mt-16 text-sm text-muted-foreground font-mono bg-card/50 border border-border inline-flex flex-col gap-1.5 p-4 rounded-xl shadow-2xl text-left"
          >
            <span>
              <span className="text-muted-foreground/50">-- USING expression</span>
            </span>
            <span>
              <span className="text-primary">user_id</span>
              <span className="text-foreground/60"> = </span>
              <span className="text-accent">auth.uid()</span>
            </span>
            <span className="text-emerald-400 mt-1">→ ALLOWED  — auth.uid() matched row.user_id</span>
          </motion.div>
        </div>
      </section>

      {/* ── Features ──────────────────────────────────────── */}
      <section id="features" className="py-24 bg-secondary/20 border-y border-border/50 relative">
        <div className="container mx-auto px-6 max-w-6xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold tracking-tight mb-4">
              Every tool your policies need
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Import your Supabase project once. Everything else is automatic.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-2 gap-6">
            {[
              {
                icon: FlaskConical,
                title: 'Policy Simulator',
                desc: 'Run any combination of JWT claims, user ID, and row values against your real policies. See exactly which USING or WITH CHECK expression decided the outcome.',
              },
              {
                icon: Lightbulb,
                title: 'Explain Mode',
                desc: 'Step-by-step walkthrough of every evaluation: session context, per-policy clause breakdown, and a plain-English final verdict with the exact reason.',
              },
              {
                icon: ScanSearch,
                title: 'Risk Scanner',
                desc: 'Automatically detect Critical, High, Medium, and Low security issues — missing WITH CHECK, always-true USING, anonymous write access, and more.',
              },
              {
                icon: ShieldCheck,
                title: 'Policy Browser',
                desc: 'Browse, search, and filter every imported policy by table, command, role, or type. Jump directly into the simulator from any policy row.',
              },
            ].map((feat, i) => (
              <div
                key={i}
                className="p-6 rounded-2xl bg-card border border-border hover:border-primary/50 transition-colors group"
              >
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <feat.icon className="w-6 h-6 text-primary" />
                </div>
                <h3 className="text-xl font-bold mb-2">{feat.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {feat.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ──────────────────────────────────── */}
      <section id="how-it-works" className="py-24">
        <div className="container mx-auto px-6 max-w-4xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold tracking-tight mb-4">
              Up and running in three steps
            </h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              No SDK, no migrations, no agents. Just connect and start
              auditing.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                step: '01',
                icon: Database,
                title: 'Connect your project',
                desc: 'Paste your Supabase project URL and service role key. RLScope imports your policies directly from the Postgres system tables.',
              },
              {
                step: '02',
                icon: ScanSearch,
                title: 'Scan for risks',
                desc: 'The risk scanner analyses every policy automatically and surfaces issues ranked by severity with a recommended fix for each.',
              },
              {
                step: '03',
                icon: FlaskConical,
                title: 'Simulate any scenario',
                desc: 'Pick a table, choose a command, set JWT claims, and run the simulation. Explain Mode shows the exact clause that made the decision.',
              },
            ].map((step, i) => (
              <div key={i} className="relative flex flex-col items-start gap-4">
                {i < 2 && (
                  <ArrowRight className="hidden md:block absolute -right-6 top-6 w-4 h-4 text-border" />
                )}
                <div className="flex items-center gap-3">
                  <span className="text-4xl font-bold text-primary/20 tabular-nums">
                    {step.step}
                  </span>
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                    <step.icon className="w-5 h-5 text-primary" />
                  </div>
                </div>
                <h3 className="text-lg font-bold">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Quote ─────────────────────────────────────────── */}
      <section className="py-24 bg-secondary/20 border-t border-border/50">
        <div className="container mx-auto px-6 max-w-4xl text-center">
          <div className="mb-8 flex justify-center">
            <div className="flex gap-1 text-primary">
              {[1, 2, 3, 4, 5].map((i) => (
                <svg key={i} className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                  <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                </svg>
              ))}
            </div>
          </div>
          <blockquote className="text-2xl md:text-4xl font-medium tracking-tight mb-8 leading-tight">
            "RLScope caught a missing WITH CHECK on our payments table before
            we shipped. An authenticated user could have overwritten any
            amount."
          </blockquote>
          <div className="flex items-center justify-center gap-4">
            <div className="w-12 h-12 rounded-full bg-secondary border border-border flex items-center justify-center font-bold text-lg">
              MR
            </div>
            <div className="text-left">
              <div className="font-bold">Marcus R.</div>
              <div className="text-sm text-muted-foreground">
                Backend Engineer, Fintech startup
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ───────────────────────────────────────────── */}
      <section id="pricing" className="py-24 border-t border-border/50">
        <div className="container mx-auto px-6 max-w-3xl text-center">
          <h2 className="text-3xl font-bold tracking-tight mb-4">
            Free during beta
          </h2>
          <p className="text-muted-foreground mb-10 max-w-xl mx-auto">
            All features — simulator, explain mode, risk scanner, unlimited
            policy imports — are free while RLScope is in beta. No credit card
            required.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/dashboard"
              className="px-8 py-4 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 flex items-center gap-2 group"
              data-testid="btn-pricing-cta"
            >
              Get started for free
              <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link
              href="/login"
              className="px-8 py-4 bg-secondary text-foreground border border-border rounded-lg font-medium hover:bg-secondary/80 transition-colors"
              data-testid="btn-pricing-login"
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ────────────────────────────────────────── */}
      <footer className="border-t border-border bg-card py-12 mt-auto">
        <div className="container mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Activity className="w-5 h-5" />
              <span className="font-bold">RLScope</span>
              <span className="text-sm">© 2026</span>
            </div>
            <div className="flex gap-6 text-sm text-muted-foreground">
              <Link href="/dashboard" className="hover:text-foreground transition-colors">
                Dashboard
              </Link>
              <Link href="/simulator" className="hover:text-foreground transition-colors">
                Simulator
              </Link>
              <Link href="/scanner" className="hover:text-foreground transition-colors">
                Risk Scanner
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
