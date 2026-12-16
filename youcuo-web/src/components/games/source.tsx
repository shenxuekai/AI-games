import { ExternalLink } from 'lucide-react';
import type { GameSource as Source } from '@/lib/game';

export function GameSource({ source }: { source: Source | null }) {
  if (!source) return null;

  return (
    <section className="game-source">
      <h2>作品来源</h2>
      <dl>
        <dt>原作者</dt><dd>{source.author}</dd>
        <dt>收录许可</dt><dd>{source.license}</dd>
        {source.aiTool && <><dt>AI 工具</dt><dd>{source.aiTool}</dd></>}
      </dl>
      <a className="text-link" href={source.url} target="_blank" rel="noopener noreferrer">
        查看原作<ExternalLink size={14} aria-hidden />
      </a>
    </section>
  );
}
