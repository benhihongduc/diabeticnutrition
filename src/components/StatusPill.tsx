import type { ReactNode } from 'react';

export default function StatusPill({ tone, children }: { tone: 'ok' | 'warn' | 'muted'; children: ReactNode }) {
  const tones = { ok: 'pill-ok', warn: 'pill-warn', muted: 'pill-muted' } as const;
  return <span className={`pill ${tones[tone]}`}>{children}</span>;
}
