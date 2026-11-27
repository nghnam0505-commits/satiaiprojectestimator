import * as React from 'react';
import { cn } from '@/lib/utils';

const tones = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-accent-50 text-accent-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  navy: 'bg-navy-50 text-navy',
};
export type BadgeTone = keyof typeof tones;

export function Badge({ tone = 'slate', className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone], className)} {...props} />;
}
