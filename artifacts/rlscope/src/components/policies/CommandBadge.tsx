import React from 'react';
import { Badge } from '@/components/ui/badge';

interface CommandBadgeProps {
  command: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'ALL';
}

export function CommandBadge({ command }: CommandBadgeProps) {
  const styles = {
    SELECT: "bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 border-blue-500/20",
    INSERT: "bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20 border-emerald-500/20",
    UPDATE: "bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 border-amber-500/20",
    DELETE: "bg-red-500/10 text-red-500 hover:bg-red-500/20 border-red-500/20",
    ALL: "bg-purple-500/10 text-purple-500 hover:bg-purple-500/20 border-purple-500/20",
  };

  return (
    <Badge className={`${styles[command]} font-mono text-[10px]`}>
      {command}
    </Badge>
  );
}
