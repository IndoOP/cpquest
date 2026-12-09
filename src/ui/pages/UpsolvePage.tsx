import React, { useState } from 'react';
import type { UpsolveItem } from '../../domain/recommender';
import { PixelBadge, PixelCard } from '../pixel';

interface UpsolvePageProps {
  items: UpsolveItem[];
}

export const UpsolvePage: React.FC<UpsolvePageProps> = ({ items }) => {
  const [limit, setLimit] = useState(30);
  const visible = items.slice(0, limit);

  return (
    <PixelCard
      title={`UPSOLVE QUEUE (${items.length} UNSOLVED)`}
      accent="cyan"
    >
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-[#9398b8]">
          No unsolved problems found from your rated contests! (Or you haven’t
          participated in rated contests yet.)
        </p>
      ) : (
        <div className="space-y-2">
          <p className="mb-3 text-xs text-[#9398b8]">
            Unsolved problems from contests you competed in, ordered newest
            contest first.
          </p>
          {visible.map((item) => {
            const url = `https://codeforces.com/contest/${item.contestId}/problem/${item.problem.index}`;
            return (
              <div
                key={item.problem.key}
                className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-3"
              >
                <div className="min-w-0">
                  <div className="text-[11px] text-[#9398b8]">
                    {item.contestName}
                  </div>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 block font-pixel-heading text-xs text-[#e8e6f0] hover:text-[#4cc9f0] hover:underline"
                  >
                    {item.problem.contestId}
                    {item.problem.index}. {item.problem.name} ↗
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <PixelBadge tone="amber">
                    Rating {item.problem.rating}
                  </PixelBadge>
                  <PixelBadge tone="cyan">
                    Est. {Math.round(item.pEstimated * 100)}%
                  </PixelBadge>
                </div>
              </div>
            );
          })}
          {items.length > limit && (
            <div className="pt-3 text-center">
              <button
                type="button"
                onClick={() => setLimit((l) => l + 30)}
                className="pixel-btn text-[10px]"
              >
                Load More ({items.length - limit} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </PixelCard>
  );
};
