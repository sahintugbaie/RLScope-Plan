import React from 'react';
import { Link } from 'wouter';
import { Navbar } from '../components/layout/Navbar';
import { Activity, Terminal, Zap, Shield, GitCompare, LineChart, Server, ChevronRight } from 'lucide-react';
import { motion } from 'framer-motion';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Navbar />
      
      {/* Hero Section */}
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
            <Activity className="w-4 h-4" />
            <span>RLScope 2.0 is now live</span>
          </motion.div>
          
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="text-5xl md:text-7xl font-bold tracking-tighter mb-6 bg-gradient-to-br from-foreground to-foreground/50 bg-clip-text text-transparent"
          >
            Mission control for <br />
            <span className="text-primary">reinforcement learning.</span>
          </motion.h1>
          
          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="text-lg md:text-xl text-muted-foreground mb-10 max-w-2xl mx-auto"
          >
            Track, visualize, and optimize your RL experiments with precision. Built for research teams and ML engineers who demand absolute control over their training runs.
          </motion.p>
          
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <Link href="/dashboard" className="px-8 py-4 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-all shadow-[0_0_40px_-10px_rgba(79,110,247,0.5)] flex items-center gap-2 group w-full sm:w-auto justify-center" data-testid="btn-hero-cta">
              Start Tracking Free
              <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
            <a href="#documentation" className="px-8 py-4 bg-secondary text-foreground border border-border rounded-lg font-medium hover:bg-secondary/70 transition-all flex items-center gap-2 w-full sm:w-auto justify-center" data-testid="btn-hero-docs">
              <Terminal className="w-4 h-4 text-muted-foreground" />
              Read Docs
            </a>
          </motion.div>
          
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, delay: 0.6 }}
            className="mt-16 text-sm text-muted-foreground font-mono bg-card/50 border border-border inline-flex p-4 rounded-xl shadow-2xl"
          >
            <span className="text-primary mr-2">~</span> pip install rlscope && python -m rlscope init
          </motion.div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="py-24 bg-secondary/20 border-y border-border/50 relative">
        <div className="container mx-auto px-6 max-w-6xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold tracking-tight mb-4">Engineered for performance</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">Stop parsing text logs. Get real-time insights into rewards, losses, gradients, and environments across thousands of distributed runs.</p>
          </div>
          
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { icon: LineChart, title: "Real-time Metrics", desc: "Live streaming of rewards, losses, and custom metrics with sub-second latency." },
              { icon: GitCompare, title: "Deep Comparisons", desc: "Overlay runs side-by-side. Isolate hyperparameter differences instantly." },
              { icon: Server, title: "Distributed Native", desc: "Built to handle thousands of concurrent agents sending high-frequency data." },
              { icon: Zap, title: "Hardware Profiling", desc: "Track GPU/CPU utilization, memory leaks, and IO bottlenecks per agent." },
              { icon: Shield, title: "Secure Workspaces", desc: "Enterprise RBAC, audit logs, and secure artifact storage for your weights." },
              { icon: Terminal, title: "API First", desc: "Everything in the UI is accessible via our Python and REST APIs." },
            ].map((feat, i) => (
              <div key={i} className="p-6 rounded-2xl bg-card border border-border hover:border-primary/50 transition-colors group">
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <feat.icon className="w-6 h-6 text-primary" />
                </div>
                <h3 className="text-xl font-bold mb-2">{feat.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{feat.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonial Section */}
      <section className="py-24">
        <div className="container mx-auto px-6 max-w-4xl text-center">
          <div className="mb-8 flex justify-center">
            <div className="flex gap-1 text-primary">
              {[1,2,3,4,5].map(i => <svg key={i} className="w-6 h-6 fill-current" viewBox="0 0 24 24"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>)}
            </div>
          </div>
          <blockquote className="text-2xl md:text-4xl font-medium tracking-tight mb-8 leading-tight">
            "RLScope fundamentally changed how we run PPO experiments. What used to take days of writing custom matplotlib scripts is now instantly visible across our entire team."
          </blockquote>
          <div className="flex items-center justify-center gap-4">
            <div className="w-12 h-12 rounded-full bg-secondary border border-border flex items-center justify-center font-bold text-lg">
              SK
            </div>
            <div className="text-left">
              <div className="font-bold">Sarah K.</div>
              <div className="text-sm text-muted-foreground">Lead Researcher, Neural Dynamics</div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-24 bg-secondary/20 border-t border-border/50">
        <div className="container mx-auto px-6 max-w-5xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold tracking-tight mb-4">Simple pricing for serious teams</h2>
          </div>
          
          <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
            <div className="p-8 rounded-3xl bg-card border border-border relative overflow-hidden">
              <h3 className="text-2xl font-bold mb-2">Researcher</h3>
              <p className="text-muted-foreground mb-6">For individuals and small experiments.</p>
              <div className="mb-8">
                <span className="text-4xl font-bold">$0</span>
                <span className="text-muted-foreground">/mo</span>
              </div>
              <ul className="space-y-4 mb-8">
                {['100 active runs', '30 day data retention', 'Community support', 'Basic visualizations'].map((item, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <CheckCircle className="w-5 h-5 text-primary" />
                    <span className="text-sm">{item}</span>
                  </li>
                ))}
              </ul>
              <Link href="/login" className="block w-full py-3 text-center bg-secondary text-foreground rounded-lg font-medium hover:bg-secondary/80 transition-colors border border-border" data-testid="btn-pricing-free">
                Start Free
              </Link>
            </div>
            
            <div className="p-8 rounded-3xl bg-card border border-primary relative overflow-hidden">
              <div className="absolute top-0 right-0 bg-primary text-primary-foreground px-4 py-1 text-xs font-bold rounded-bl-lg">POPULAR</div>
              <h3 className="text-2xl font-bold mb-2">Lab</h3>
              <p className="text-muted-foreground mb-6">For professional teams shipping models.</p>
              <div className="mb-8">
                <span className="text-4xl font-bold">$99</span>
                <span className="text-muted-foreground">/mo per user</span>
              </div>
              <ul className="space-y-4 mb-8">
                {['Unlimited runs', 'Unlimited data retention', 'Priority Slack support', 'Custom dashboards', 'Artifact storage (500GB)'].map((item, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <CheckCircle className="w-5 h-5 text-primary" />
                    <span className="text-sm">{item}</span>
                  </li>
                ))}
              </ul>
              <Link href="/login" className="block w-full py-3 text-center bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20" data-testid="btn-pricing-pro">
                Start 14-Day Trial
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-card py-12 mt-auto">
        <div className="container mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Activity className="w-5 h-5" />
              <span className="font-bold">RLScope</span>
              <span className="text-sm">© 2024</span>
            </div>
            <div className="flex gap-6 text-sm text-muted-foreground">
              <a href="#" className="hover:text-foreground transition-colors">Twitter</a>
              <a href="#" className="hover:text-foreground transition-colors">GitHub</a>
              <a href="#" className="hover:text-foreground transition-colors">Discord</a>
              <a href="#" className="hover:text-foreground transition-colors">Privacy</a>
              <a href="#" className="hover:text-foreground transition-colors">Terms</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

function CheckCircle({ className }: { className?: string }) {
  return (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
      <polyline points="22 4 12 14.01 9 11.01"></polyline>
    </svg>
  );
}
