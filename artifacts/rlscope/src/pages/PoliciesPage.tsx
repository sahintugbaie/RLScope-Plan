import React, { useState } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { Search, Plus, RotateCcw, Edit2, Trash2, ShieldCheck, ToggleLeft, ToggleRight } from 'lucide-react';
import { PolicyTypeBadge } from '../components/policies/PolicyTypeBadge';
import { CommandBadge } from '../components/policies/CommandBadge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface Policy {
  id: string;
  name: string;
  table: string;
  role: string;
  command: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'ALL';
  type: 'PERMISSIVE' | 'RESTRICTIVE';
  expression: string;
  isActive: boolean;
}

const DUMMY_POLICIES: Policy[] = [
  {
    id: "pol_1",
    name: "experiments_select_own",
    table: "experiments",
    role: "authenticated",
    command: "SELECT",
    type: "PERMISSIVE",
    expression: "owner_id = auth.uid()",
    isActive: true,
  },
  {
    id: "pol_2",
    name: "experiments_select_public",
    table: "experiments",
    role: "anon",
    command: "SELECT",
    type: "PERMISSIVE",
    expression: "is_public = true",
    isActive: true,
  },
  {
    id: "pol_3",
    name: "experiments_insert_auth",
    table: "experiments",
    role: "authenticated",
    command: "INSERT",
    type: "PERMISSIVE",
    expression: "auth.uid() IS NOT NULL",
    isActive: true,
  },
  {
    id: "pol_4",
    name: "experiments_update_own",
    table: "experiments",
    role: "authenticated",
    command: "UPDATE",
    type: "PERMISSIVE",
    expression: "owner_id = auth.uid()",
    isActive: true,
  },
  {
    id: "pol_5",
    name: "team_members_restrict_delete",
    table: "team_members",
    role: "authenticated",
    command: "DELETE",
    type: "RESTRICTIVE",
    expression: "role = 'admin'",
    isActive: true,
  },
  {
    id: "pol_6",
    name: "models_select_team",
    table: "models",
    role: "authenticated",
    command: "SELECT",
    type: "PERMISSIVE",
    expression: "team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid())",
    isActive: true,
  },
  {
    id: "pol_7",
    name: "service_role_bypass",
    table: "artifacts",
    role: "service_role",
    command: "ALL",
    type: "PERMISSIVE",
    expression: "auth.role() = 'service_role'",
    isActive: true,
  },
  {
    id: "pol_8",
    name: "api_keys_restrict_update",
    table: "api_keys",
    role: "authenticated",
    command: "UPDATE",
    type: "RESTRICTIVE",
    expression: "user_id = auth.uid() AND status != 'revoked'",
    isActive: false,
  },
  {
    id: "pol_9",
    name: "datasets_premium_access",
    table: "datasets",
    role: "authenticated",
    command: "SELECT",
    type: "PERMISSIVE",
    expression: "(auth.jwt() -> 'app_metadata' ->> 'plan') IN ('pro', 'enterprise')",
    isActive: true,
  },
  {
    id: "pol_10",
    name: "runs_insert_experiment_owner",
    table: "runs",
    role: "authenticated",
    command: "INSERT",
    type: "PERMISSIVE",
    expression: "EXISTS (SELECT 1 FROM experiments WHERE id = experiment_id AND owner_id = auth.uid())",
    isActive: true,
  }
];

export default function PoliciesPage() {
  const [search, setSearch] = useState("");
  const [filterTable, setFilterTable] = useState("ALL");
  const [filterCommand, setFilterCommand] = useState("ALL");
  const [filterRole, setFilterRole] = useState("ALL");
  
  // Dummy toggle state for policies
  const [policies, setPolicies] = useState(DUMMY_POLICIES);

  const togglePolicy = (id: string) => {
    setPolicies(policies.map(p => p.id === id ? { ...p, isActive: !p.isActive } : p));
  };

  const filteredPolicies = policies.filter(p => {
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterTable !== "ALL" && p.table !== filterTable) return false;
    if (filterCommand !== "ALL" && p.command !== filterCommand) return false;
    if (filterRole !== "ALL" && p.role !== filterRole) return false;
    return true;
  });

  const uniqueTables = Array.from(new Set(policies.map(p => p.table))).sort();
  const uniqueRoles = Array.from(new Set(policies.map(p => p.role))).sort();

  return (
    <DashboardLayout>
      {/* Header */}
      <header className="h-16 border-b border-border bg-card/50 px-6 flex items-center justify-between sticky top-0 z-30 backdrop-blur-xl">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
            <h1 className="text-lg font-bold tracking-tight">Policies</h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button className="flex items-center gap-2 px-3 py-1.5 bg-secondary text-foreground rounded-md text-sm font-medium hover:bg-secondary/70 transition-colors border border-border" data-testid="btn-refresh">
            <RotateCcw className="w-4 h-4 text-muted-foreground" />
            Refresh
          </button>
          <button className="flex items-center gap-2 px-3 py-1.5 bg-primary text-primary-foreground rounded-md text-sm font-medium hover:bg-primary/90 transition-colors shadow-sm" data-testid="btn-new-policy">
            <Plus className="w-4 h-4" />
            New Policy
          </button>
        </div>
      </header>

      <div className="p-6 max-w-[1600px] mx-auto space-y-6">
        <div>
          <h2 className="text-sm text-muted-foreground">Row Level Security policies for your workspace tables.</h2>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input 
              type="text" 
              placeholder="Search policies..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-card border border-border rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary transition-all placeholder:text-muted-foreground"
              data-testid="input-search-policies"
            />
          </div>
          <div className="flex items-center gap-4">
            <Select value={filterTable} onValueChange={setFilterTable}>
              <SelectTrigger className="w-[160px] bg-card border-border" data-testid="select-table-filter">
                <SelectValue placeholder="Table" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Tables</SelectItem>
                {uniqueTables.map(t => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterCommand} onValueChange={setFilterCommand}>
              <SelectTrigger className="w-[140px] bg-card border-border" data-testid="select-command-filter">
                <SelectValue placeholder="Command" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Commands</SelectItem>
                <SelectItem value="SELECT">SELECT</SelectItem>
                <SelectItem value="INSERT">INSERT</SelectItem>
                <SelectItem value="UPDATE">UPDATE</SelectItem>
                <SelectItem value="DELETE">DELETE</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterRole} onValueChange={setFilterRole}>
              <SelectTrigger className="w-[160px] bg-card border-border" data-testid="select-role-filter">
                <SelectValue placeholder="Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Roles</SelectItem>
                {uniqueRoles.map(r => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Policies Table */}
        <div className="border border-border rounded-xl bg-card overflow-hidden shadow-sm">
          <Table>
            <TableHeader className="bg-secondary/30">
              <TableRow className="border-border/50 hover:bg-transparent">
                <TableHead className="font-medium">Policy Name</TableHead>
                <TableHead className="font-medium">Table</TableHead>
                <TableHead className="font-medium">Role</TableHead>
                <TableHead className="font-medium">Command</TableHead>
                <TableHead className="font-medium">Type</TableHead>
                <TableHead className="font-medium">Expression</TableHead>
                <TableHead className="font-medium">Status</TableHead>
                <TableHead className="text-right font-medium">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredPolicies.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    No policies found matching your filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredPolicies.map((policy) => (
                  <TableRow key={policy.id} className={`border-border/50 transition-colors ${!policy.isActive ? 'opacity-60' : ''}`}>
                    <TableCell className="font-medium">
                      {policy.name}
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs px-2 py-1 bg-secondary rounded text-muted-foreground">
                        {policy.table}
                      </span>
                    </TableCell>
                    <TableCell>
                      {policy.role === 'authenticated' ? (
                        <span className="text-xs text-primary font-medium">{policy.role}</span>
                      ) : policy.role === 'anon' ? (
                        <span className="text-xs text-muted-foreground font-medium">{policy.role}</span>
                      ) : (
                        <span className="text-xs text-purple-400 font-medium">{policy.role}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <CommandBadge command={policy.command} />
                    </TableCell>
                    <TableCell>
                      <PolicyTypeBadge type={policy.type} />
                    </TableCell>
                    <TableCell>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="font-mono text-xs text-muted-foreground truncate max-w-[200px] cursor-help">
                            {policy.expression}
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[400px]">
                          <p className="font-mono text-xs">{policy.expression}</p>
                        </TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      {policy.isActive ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground" />
                          Disabled
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded transition-colors"
                          data-testid={`btn-edit-policy-${policy.id}`}
                          title="Edit Policy"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => togglePolicy(policy.id)}
                          className={`p-1.5 rounded transition-colors ${policy.isActive ? 'text-blue-400 hover:bg-blue-400/10' : 'text-muted-foreground hover:bg-secondary'}`}
                          data-testid={`btn-toggle-policy-${policy.id}`}
                          title={policy.isActive ? "Disable Policy" : "Enable Policy"}
                        >
                          {policy.isActive ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                        </button>
                        <button 
                          className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors"
                          data-testid={`btn-delete-policy-${policy.id}`}
                          title="Delete Policy"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </DashboardLayout>
  );
}
