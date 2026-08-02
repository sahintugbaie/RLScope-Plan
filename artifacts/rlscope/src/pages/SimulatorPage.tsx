import React, { useState } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { 
  FlaskConical, 
  Play, 
  RotateCcw, 
  CheckCircle2, 
  XCircle,
  AlertTriangle,
  FileBox,
  Users,
  TestTube2,
  Network
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PolicyTypeBadge } from '../components/policies/PolicyTypeBadge';

const DUMMY_PAYLOADS: Record<string, string> = {
  experiments: '{\n  "id": "exp_abc123",\n  "name": "PPO Cartpole Sweep",\n  "owner_id": "usr_a1b2c3d4",\n  "status": "running",\n  "is_public": false\n}',
  runs: '{\n  "id": "run_xyz789",\n  "experiment_id": "exp_abc123",\n  "status": "completed",\n  "reward": 487.3,\n  "steps": 100000\n}',
  models: '{\n  "id": "mdl_def456",\n  "name": "ppo-v2-final",\n  "owner_id": "usr_a1b2c3d4",\n  "is_public": true,\n  "version": "2.1.0"\n}',
  team_members: '{\n  "id": "tm_ghi012",\n  "team_id": "team_xyz",\n  "user_id": "usr_a1b2c3d4",\n  "role": "admin"\n}',
  api_keys: '{\n  "id": "key_123",\n  "user_id": "usr_a1b2c3d4",\n  "status": "active"\n}',
  datasets: '{\n  "id": "ds_999",\n  "name": "cartpole-expert",\n  "is_public": true\n}',
  checkpoints: '{\n  "id": "chk_555",\n  "run_id": "run_xyz789",\n  "step": 50000\n}',
  artifacts: '{\n  "id": "art_777",\n  "type": "video"\n}'
};

type ActionType = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';

interface SimulationResult {
  allowed: boolean;
  role: string;
  table: string;
  action: string;
  userId: string;
  timestamp: string;
  steps: {
    text: string;
    status: 'pass' | 'fail' | 'skip';
  }[];
  policies: {
    name: string;
    table: string;
    type: 'PERMISSIVE' | 'RESTRICTIVE';
    expression: string;
    result: 'PASS' | 'FAIL' | 'SKIP';
  }[];
  visibleRows?: any[];
}

export default function SimulatorPage() {
  const [role, setRole] = useState("authenticated");
  const [userId, setUserId] = useState("usr_a1b2c3d4");
  const [table, setTable] = useState("experiments");
  const [action, setAction] = useState<ActionType>("SELECT");
  const [payload, setPayload] = useState(DUMMY_PAYLOADS['experiments']);
  
  const [isSimulating, setIsSimulating] = useState(false);
  const [result, setResult] = useState<SimulationResult | null>(null);

  const generateUuid = () => {
    const chars = 'abcdef0123456789';
    let res = 'usr_';
    for (let i = 0; i < 8; i++) res += chars.charAt(Math.floor(Math.random() * chars.length));
    setUserId(res);
  };

  const handleLoadExample = () => {
    setPayload(DUMMY_PAYLOADS[table] || '{\n  "id": "123"\n}');
  };

  const runSimulation = () => {
    setIsSimulating(true);
    
    setTimeout(() => {
      // Deterministic simulation logic
      let allowed = false;
      const isOwner = userId.startsWith('usr_a');
      const steps = [];
      const policies = [];
      const visibleRows = [];

      steps.push({ text: `Role check: Request role "${role}" initiated.`, status: 'pass' as const });

      if (role === 'service_role') {
        allowed = true;
        steps.push({ text: `Policy lookup: Found 1 applicable policy for "service_role" bypass.`, status: 'pass' as const });
        steps.push({ text: `Expression eval: auth.role() = 'service_role' evaluated to TRUE.`, status: 'pass' as const });
        steps.push({ text: `Final decision: PERMISSIVE policy matched — access GRANTED (service bypass).`, status: 'pass' as const });
        
        policies.push({
          name: "service_role_bypass",
          table: table,
          type: "PERMISSIVE" as const,
          expression: "auth.role() = 'service_role'",
          result: "PASS" as const
        });
        
        if (action === 'SELECT') {
          visibleRows.push({ id: `${table.substring(0,3)}_001`, owner_id: 'usr_xyz123' });
          visibleRows.push({ id: `${table.substring(0,3)}_002`, owner_id: 'usr_abc987' });
        }
      } else if (role === 'anon') {
        if (action === 'SELECT' && (table === 'experiments' || table === 'models' || table === 'datasets')) {
          allowed = true;
          steps.push({ text: `Policy lookup: Found public policy for "${table}".`, status: 'pass' as const });
          steps.push({ text: `Expression eval: is_public = true evaluated to TRUE.`, status: 'pass' as const });
          steps.push({ text: `Row filter applied: 2 of 24 rows visible after RLS filter.`, status: 'pass' as const });
          steps.push({ text: `Final decision: PERMISSIVE policy matched — access GRANTED for public rows.`, status: 'pass' as const });
          
          policies.push({
            name: `${table}_select_public`,
            table: table,
            type: "PERMISSIVE" as const,
            expression: "is_public = true",
            result: "PASS" as const
          });

          visibleRows.push({ id: 'pub_01', name: 'Public resource', is_public: true });
          visibleRows.push({ id: 'pub_02', name: 'Open dataset', is_public: true });
        } else {
          steps.push({ text: `Policy lookup: No public policies found for ${action} on ${table}.`, status: 'fail' as const });
          steps.push({ text: `Final decision: No PERMISSIVE policy matched — access DENIED.`, status: 'fail' as const });
        }
      } else if (role === 'authenticated') {
        if (action === 'SELECT' || action === 'INSERT') {
          if (isOwner) {
            allowed = true;
            steps.push({ text: `Policy lookup: Found applicable policies for ${table} ${action}.`, status: 'pass' as const });
            steps.push({ text: `Expression eval: owner_id = auth.uid() evaluated to TRUE (user_id matches).`, status: 'pass' as const });
            if (action === 'SELECT') steps.push({ text: `Row filter applied: 4 of 8 rows visible after RLS filter.`, status: 'pass' as const });
            steps.push({ text: `Final decision: PERMISSIVE policy matched — access GRANTED.`, status: 'pass' as const });
            
            policies.push({
              name: `${table}_${action.toLowerCase()}_own`,
              table: table,
              type: "PERMISSIVE" as const,
              expression: action === 'SELECT' ? "owner_id = auth.uid()" : "auth.uid() IS NOT NULL",
              result: "PASS" as const
            });

            if (action === 'SELECT') {
              visibleRows.push({ id: 'res_1', owner_id: userId, status: 'active' });
              visibleRows.push({ id: 'res_2', owner_id: userId, status: 'archived' });
            }
          } else {
            steps.push({ text: `Policy lookup: Found applicable policies for ${table} ${action}.`, status: 'pass' as const });
            steps.push({ text: `Expression eval: owner_id = auth.uid() evaluated to FALSE.`, status: 'fail' as const });
            steps.push({ text: `Final decision: No PERMISSIVE policy matched — access DENIED.`, status: 'fail' as const });
            
            policies.push({
              name: `${table}_${action.toLowerCase()}_own`,
              table: table,
              type: "PERMISSIVE" as const,
              expression: action === 'SELECT' ? "owner_id = auth.uid()" : "auth.uid() IS NOT NULL",
              result: "FAIL" as const
            });
          }
        } else if (action === 'UPDATE' || action === 'DELETE') {
          if (table === 'team_members' || table === 'api_keys') {
            allowed = false;
            steps.push({ text: `Policy lookup: Found RESTRICTIVE policy for ${table} ${action}.`, status: 'pass' as const });
            steps.push({ text: `Expression eval: RESTRICTIVE policy evaluated to FALSE.`, status: 'fail' as const });
            steps.push({ text: `Final decision: RESTRICTIVE policy violation — access DENIED.`, status: 'fail' as const });
            
            policies.push({
              name: `${table}_restrict_${action.toLowerCase()}`,
              table: table,
              type: "RESTRICTIVE" as const,
              expression: "role = 'admin'",
              result: "FAIL" as const
            });
          } else {
            if (isOwner) {
              allowed = true;
              steps.push({ text: `Policy lookup: Found applicable policies for ${table} ${action}.`, status: 'pass' as const });
              steps.push({ text: `Expression eval: owner_id = auth.uid() evaluated to TRUE.`, status: 'pass' as const });
              steps.push({ text: `Final decision: PERMISSIVE policy matched — access GRANTED.`, status: 'pass' as const });
              
              policies.push({
                name: `${table}_${action.toLowerCase()}_own`,
                table: table,
                type: "PERMISSIVE" as const,
                expression: "owner_id = auth.uid()",
                result: "PASS" as const
              });
            } else {
              steps.push({ text: `Policy lookup: Found applicable policies for ${table} ${action}.`, status: 'pass' as const });
              steps.push({ text: `Expression eval: owner_id = auth.uid() evaluated to FALSE.`, status: 'fail' as const });
              steps.push({ text: `Final decision: No PERMISSIVE policy matched — access DENIED.`, status: 'fail' as const });
              
              policies.push({
                name: `${table}_${action.toLowerCase()}_own`,
                table: table,
                type: "PERMISSIVE" as const,
                expression: "owner_id = auth.uid()",
                result: "FAIL" as const
              });
            }
          }
        }
      }

      setResult({
        allowed,
        role,
        table,
        action,
        userId,
        timestamp: new Date().toLocaleTimeString(),
        steps,
        policies,
        visibleRows: visibleRows.length > 0 ? visibleRows : undefined
      });
      setIsSimulating(false);
    }, 600);
  };

  const handleReset = () => {
    setResult(null);
  };

  return (
    <DashboardLayout>
      {/* Header */}
      <header className="h-16 border-b border-border bg-card/50 px-6 flex items-center justify-between sticky top-0 z-30 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-primary" />
          <h1 className="text-lg font-bold tracking-tight">Simulator</h1>
        </div>
      </header>

      <div className="flex flex-col lg:flex-row h-[calc(100dvh-4rem)]">
        
        {/* LEFT PANEL - Configuration */}
        <div className="w-full lg:w-[40%] border-r border-border bg-card flex flex-col h-full overflow-y-auto">
          <div className="p-6 space-y-6">
            <div>
              <h2 className="text-xl font-bold tracking-tight">Simulation Request</h2>
              <p className="text-sm text-muted-foreground mt-1">Configure user context and payload to test RLS policies.</p>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Role</label>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger className="bg-background" data-testid="select-sim-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="authenticated">authenticated</SelectItem>
                    <SelectItem value="anon">anon</SelectItem>
                    <SelectItem value="service_role">service_role</SelectItem>
                    <SelectItem value="admin">admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">User ID (auth.uid())</label>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder="e.g. usr_a1b2c3d4"
                    className="flex-1 bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary font-mono"
                    data-testid="input-sim-userid"
                    disabled={role === 'anon' || role === 'service_role'}
                  />
                  <button 
                    onClick={generateUuid}
                    disabled={role === 'anon' || role === 'service_role'}
                    className="px-3 py-2 bg-secondary border border-border rounded-md text-sm font-medium hover:bg-secondary/70 disabled:opacity-50 transition-colors"
                    data-testid="btn-sim-generate-uuid"
                  >
                    Random
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Table</label>
                <Select value={table} onValueChange={(v) => { setTable(v); setPayload(DUMMY_PAYLOADS[v] || '{}'); }}>
                  <SelectTrigger className="bg-background" data-testid="select-sim-table">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="experiments">experiments</SelectItem>
                    <SelectItem value="runs">runs</SelectItem>
                    <SelectItem value="models">models</SelectItem>
                    <SelectItem value="datasets">datasets</SelectItem>
                    <SelectItem value="team_members">team_members</SelectItem>
                    <SelectItem value="api_keys">api_keys</SelectItem>
                    <SelectItem value="checkpoints">checkpoints</SelectItem>
                    <SelectItem value="artifacts">artifacts</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Action</label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-background border border-border rounded-lg">
                  {['SELECT', 'INSERT', 'UPDATE', 'DELETE'].map((act) => (
                    <button
                      key={act}
                      onClick={() => setAction(act as ActionType)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                        action === act 
                          ? 'bg-card border border-border shadow-sm text-foreground' 
                          : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
                      }`}
                      data-testid={`btn-sim-action-${act.toLowerCase()}`}
                    >
                      {act}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <div className="flex justify-between items-end">
                  <label className="text-sm font-medium">Request Payload (JSON)</label>
                  <button 
                    onClick={handleLoadExample}
                    className="text-xs text-primary hover:underline"
                    data-testid="btn-sim-load-example"
                  >
                    Load Example
                  </button>
                </div>
                <textarea
                  value={payload}
                  onChange={(e) => setPayload(e.target.value)}
                  className="w-full h-48 bg-background border border-border rounded-md p-4 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                  data-testid="textarea-sim-payload"
                  spellCheck={false}
                />
                <p className="text-xs text-muted-foreground">The JSON object representing the row data being accessed or modified.</p>
              </div>
            </div>

            <div className="pt-4 space-y-3">
              <button
                onClick={runSimulation}
                disabled={isSimulating}
                className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-2.5 rounded-md hover:bg-primary/90 transition-colors font-medium shadow-sm disabled:opacity-70"
                data-testid="btn-run-simulation"
              >
                {isSimulating ? (
                  <div className="w-4 h-4 rounded-full border-2 border-primary-foreground border-t-transparent animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                Run Simulation
              </button>
              
              {result && (
                <button
                  onClick={handleReset}
                  className="w-full text-sm text-muted-foreground hover:text-foreground py-2 transition-colors"
                  data-testid="btn-reset-simulation"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL - Results */}
        <div className="w-full lg:w-[60%] bg-background flex flex-col h-full overflow-y-auto">
          {!result ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <div className="w-16 h-16 rounded-2xl bg-secondary flex items-center justify-center mb-4">
                <FlaskConical className="w-8 h-8 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-medium text-foreground mb-2">No simulation run yet</h3>
              <p className="max-w-xs text-sm">Configure your request in the left panel and click Run Simulation to see how your RLS policies evaluate.</p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div 
                key={result.timestamp}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="flex flex-col h-full"
              >
                {/* Result Header */}
                <div className="p-8 border-b border-border bg-card/30 flex flex-col items-center justify-center text-center shrink-0 min-h-[220px]">
                  <div 
                    className={`inline-flex items-center gap-2 px-6 py-2 rounded-full border mb-4 shadow-lg ${
                      result.allowed 
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400 shadow-emerald-500/10' 
                        : 'bg-destructive/10 border-destructive/20 text-destructive shadow-destructive/10'
                    }`}
                  >
                    {result.allowed ? <CheckCircle2 className="w-6 h-6" /> : <XCircle className="w-6 h-6" />}
                    <span className="text-2xl font-bold tracking-tight">
                      {result.allowed ? 'ALLOWED' : 'DENIED'}
                    </span>
                  </div>
                  <h3 className="text-lg font-medium">
                    as <span className="font-mono text-primary">{result.role}</span> on <span className="font-mono text-muted-foreground">{result.table}.{result.action}</span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-4">Simulated at {result.timestamp}</p>
                </div>

                {/* Result Body (Tabs) */}
                <div className="flex-1 p-6">
                  <Tabs defaultValue="explanation" className="w-full">
                    <TabsList className="mb-6 bg-card border border-border">
                      <TabsTrigger value="explanation" data-testid="tab-sim-explanation">Explanation</TabsTrigger>
                      <TabsTrigger value="policies" data-testid="tab-sim-policies">Matched Policies</TabsTrigger>
                      {(result.action === 'SELECT' || result.action === 'UPDATE') && (
                        <TabsTrigger value="rows" data-testid="tab-sim-rows">Row Preview</TabsTrigger>
                      )}
                    </TabsList>

                    <TabsContent value="explanation" className="space-y-4 outline-none">
                      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
                        <div className="px-5 py-3 border-b border-border/50 bg-secondary/30 font-medium text-sm">
                          Evaluation Steps
                        </div>
                        <div className="p-5 space-y-4">
                          {result.steps.map((step, idx) => (
                            <div key={idx} className="flex gap-4 items-start">
                              <div className="w-6 h-6 rounded-full bg-secondary shrink-0 flex items-center justify-center text-xs font-mono text-muted-foreground border border-border mt-0.5">
                                {idx + 1}
                              </div>
                              <div className="flex gap-3 pt-1 w-full">
                                <div className="mt-1 shrink-0">
                                  {step.status === 'pass' && <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]" />}
                                  {step.status === 'fail' && <div className="w-2.5 h-2.5 rounded-full bg-destructive shadow-[0_0_8px_rgba(248,113,113,0.5)]" />}
                                  {step.status === 'skip' && <div className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]" />}
                                </div>
                                <div className="text-sm text-foreground leading-relaxed">{step.text}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </TabsContent>

                    <TabsContent value="policies" className="outline-none">
                      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
                        <div className="px-5 py-3 border-b border-border/50 bg-secondary/30 font-medium text-sm">
                          Evaluated Policies ({result.policies.length})
                        </div>
                        {result.policies.length === 0 ? (
                          <div className="p-8 text-center text-sm text-muted-foreground">
                            No policies applied to this request.
                          </div>
                        ) : (
                          <div className="divide-y divide-border/50">
                            {result.policies.map((p, idx) => (
                              <div key={idx} className="p-5 flex flex-col gap-3">
                                <div className="flex justify-between items-start">
                                  <div>
                                    <div className="font-medium text-sm">{p.name}</div>
                                    <div className="text-xs font-mono text-muted-foreground mt-1">ON {p.table}</div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <PolicyTypeBadge type={p.type} />
                                    <div className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                      p.result === 'PASS' ? 'bg-emerald-500/20 text-emerald-400' :
                                      p.result === 'FAIL' ? 'bg-destructive/20 text-destructive' :
                                      'bg-amber-500/20 text-amber-400'
                                    }`}>
                                      {p.result}
                                    </div>
                                  </div>
                                </div>
                                <div className="bg-secondary/50 p-3 rounded-md font-mono text-xs text-muted-foreground border border-border/50">
                                  {p.expression}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </TabsContent>

                    {(result.action === 'SELECT' || result.action === 'UPDATE') && (
                      <TabsContent value="rows" className="outline-none">
                        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
                          <div className="px-5 py-3 border-b border-border/50 bg-secondary/30 font-medium text-sm flex justify-between">
                            <span>Returned Rows</span>
                            <span className="text-muted-foreground font-normal">{result.visibleRows?.length || 0} visible</span>
                          </div>
                          <div className="p-0">
                            {!result.visibleRows || result.visibleRows.length === 0 ? (
                              <div className="flex flex-col items-center justify-center p-12 text-center">
                                <AlertTriangle className="w-8 h-8 text-destructive/50 mb-3" />
                                <p className="text-sm text-muted-foreground">No rows returned.<br/>Access denied by RLS policy or table is empty.</p>
                              </div>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full text-sm text-left">
                                  <thead className="bg-secondary/30 text-xs uppercase text-muted-foreground border-b border-border">
                                    <tr>
                                      {Object.keys(result.visibleRows[0]).map(k => (
                                        <th key={k} className="px-4 py-3 font-medium">{k}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-border/50">
                                    {result.visibleRows.map((row, idx) => (
                                      <tr key={idx} className="hover:bg-secondary/20">
                                        {Object.values(row).map((v: any, i) => (
                                          <td key={i} className="px-4 py-3 font-mono text-xs">
                                            {typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v)}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </div>
                      </TabsContent>
                    )}
                  </Tabs>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>

      </div>
    </DashboardLayout>
  );
}
