import React from 'react';
import { ShieldCheck, ShieldOff, ShieldAlert, Lock } from 'lucide-react';

export interface PolicyTableRow {
  name: string;
  schema: string;
  hasRls: boolean;
  rlsEnabled: boolean;
  policyCount: number;
  permissive: number;
  restrictive: number;
}

interface Props {
  tables: PolicyTableRow[];
  loading?: boolean;
}

function RlsBadge({ hasRls, rlsEnabled }: { hasRls: boolean; rlsEnabled: boolean }) {
  if (!rlsEnabled) {
    return (
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-destructive/10 text-destructive border border-destructive/20 w-max">
        <ShieldOff className="w-3 h-3" />
        <span className="text-xs font-medium">RLS Off</span>
      </div>
    );
  }
  if (hasRls) {
    return (
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 w-max">
        <ShieldCheck className="w-3 h-3" />
        <span className="text-xs font-medium">Protected</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 w-max">
      <ShieldAlert className="w-3 h-3" />
      <span className="text-xs font-medium">RLS On, No Policies</span>
    </div>
  );
}

function SkeletonRow() {
  return (
    <tr className="border-b border-border/50">
      {[1, 2, 3, 4, 5].map((i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 bg-secondary/60 rounded animate-pulse" style={{ width: `${60 + (i * 13) % 40}%` }} />
        </td>
      ))}
    </tr>
  );
}

export function PolicyTableSummary({ tables, loading }: Props) {
  return (
    <div className="w-full overflow-x-auto rounded-xl border border-border bg-card" data-testid="policy-table-summary">
      <table className="w-full text-sm text-left">
        <thead className="text-xs text-muted-foreground uppercase bg-secondary/50 border-b border-border">
          <tr>
            <th className="px-4 py-3 font-medium">Table</th>
            <th className="px-4 py-3 font-medium">Schema</th>
            <th className="px-4 py-3 font-medium">RLS Status</th>
            <th className="px-4 py-3 font-medium">Total Policies</th>
            <th className="px-4 py-3 font-medium">Breakdown</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
          ) : tables.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground text-sm">
                No tables found. Connect a project to see your database schema.
              </td>
            </tr>
          ) : (
            tables.map((table, i) => (
              <tr
                key={`${table.schema}.${table.name}`}
                className={`border-b border-border/50 hover:bg-secondary/30 transition-colors ${i === tables.length - 1 ? 'border-b-0' : ''}`}
                data-testid={`table-row-${table.name}`}
              >
                <td className="px-4 py-3 font-mono text-sm font-medium text-foreground">
                  {table.name}
                </td>
                <td className="px-4 py-3">
                  <span className="font-mono text-xs px-2 py-1 bg-secondary rounded text-muted-foreground">
                    {table.schema}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <RlsBadge hasRls={table.hasRls} rlsEnabled={table.rlsEnabled} />
                </td>
                <td className="px-4 py-3 font-mono text-sm">
                  <div className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className={table.policyCount === 0 ? 'text-muted-foreground' : 'text-foreground'}>
                      {table.policyCount}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {table.policyCount > 0 ? (
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="text-emerald-400">{table.permissive} perm.</span>
                      {table.restrictive > 0 && (
                        <>
                          <span className="text-border">·</span>
                          <span className="text-amber-400">{table.restrictive} rest.</span>
                        </>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground/50">—</span>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

// Keep old export name so DashboardPage can switch gradually
export { PolicyTableSummary as RecentRunsTable };
