import React from 'react';
import { Badge } from '@/components/ui/badge';

interface PolicyTypeBadgeProps {
  type: 'PERMISSIVE' | 'RESTRICTIVE';
}

export function PolicyTypeBadge({ type }: PolicyTypeBadgeProps) {
  if (type === 'PERMISSIVE') {
    return (
      <Badge className="bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20 border-emerald-500/20 font-mono text-[10px]">
        {type}
      </Badge>
    );
  }
  return (
    <Badge className="bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 border-amber-500/20 font-mono text-[10px]">
      {type}
    </Badge>
  );
}
