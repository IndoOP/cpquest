/**
 * Backtest CLI: `npm run backtest -- <handle>`
 * Fetches a user's public Codeforces history + problemset and evaluates:
 *   1. Baseline A: contest rating only
 *   2. Baseline B: global Elo only
 *   3. Full M-Elo (global + tags, gamma=25)
 *   4. Full M-Elo (gamma=0)
 * Prints log-loss, calibration table, and post-break (>=7 days) calibration.
 */
import type {
  CFApiResponse,
  CFContest,
  CFProblem,
  CFProblemStatistics,
  CFSubmission,
  CFUser,
} from '../src/api/types';
import { runBacktest } from '../src/domain/backtest';
import { buildCatalog, normalizeSubmissions } from '../src/domain/normalize';

async function fetchCF<T>(method: string, params?: Record<string, string | number>): Promise<T> {
  const qs = params
    ? '?' +
      new URLSearchParams(
        Object.entries(params).map(([k, v]) => [k, String(v)])
      ).toString()
    : '';
  const res = await fetch(`https://codeforces.com/api/${method}${qs}`);
  const json = (await res.json()) as CFApiResponse<T>;
  if (json.status !== 'OK' || json.result === undefined) {
    throw new Error(json.comment ?? `CF API error on ${method}`);
  }
  return json.result;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const handle = process.argv[2];
  if (!handle) {
    console.error('Usage: npm run backtest -- <codeforces_handle>');
    process.exit(1);
  }

  console.log(`\nFetching Codeforces data for "${handle}"...`);
  const [user] = await fetchCF<CFUser[]>('user.info', { handles: handle });
  await sleep(2100);
  const submissions = await fetchCF<CFSubmission[]>('user.status', {
    handle,
    from: 1,
    count: 5000,
  });
  await sleep(2100);
  const problemset = await fetchCF<{
    problems: CFProblem[];
    problemStatistics: CFProblemStatistics[];
  }>('problemset.problems');
  await sleep(2100);
  const contests = await fetchCF<CFContest[]>('contest.list', { gym: 'false' });

  const catalog = buildCatalog(
    problemset.problems,
    problemset.problemStatistics,
    contests
  );
  const popZByKey = new Map(catalog.map((c) => [c.key, c.popZ]));

  const history = normalizeSubmissions(submissions, 'UTC');
  const nowSec = Math.floor(Date.now() / 1000);
  const report = runBacktest(
    history.outcomes,
    user.rating,
    nowSec,
    undefined,
    popZByKey
  );

  console.log(`\n=== CF Quest Backtest Report for ${user.handle} ===`);
  console.log(
    `Contest Rating: ${user.rating ?? 'Unrated'} | Total Outcomes: ${history.outcomes.length} | Test Outcomes: ${report.totalTestOutcomes}`
  );
  console.log('');

  const models = [
    report.baselineA,
    report.baselineB,
    report.fullMElo,
    report.fullMEloNoPop,
  ];

  for (const m of models) {
    console.log(`--- ${m.name} ---`);
    console.log(`  Log-Loss: ${m.logLoss.toFixed(4)} | Brier: ${m.brier.toFixed(4)} | n=${m.count}`);
    console.log('  Calibration:');
    for (const b of m.calibration) {
      if (b.count === 0) continue;
      console.log(
        `    ${b.label.padEnd(8)} n=${String(b.count).padEnd(4)} pred=${(b.meanPredicted * 100).toFixed(1)}%  actual=${(b.meanActual * 100).toFixed(1)}%`
      );
    }
    if (m.afterBreakCount && m.afterBreakCount > 0) {
      console.log(
        `  After >=7d break (n=${m.afterBreakCount}): pred=${((m.afterBreakMeanPred ?? 0) * 100).toFixed(1)}% actual=${((m.afterBreakMeanActual ?? 0) * 100).toFixed(1)}% logLoss=${m.afterBreakLogLoss?.toFixed(4)}`
      );
    }
    console.log('');
  }

  console.log(`Keep tag offsets? ${report.recommendTags ? 'YES (Full M-Elo beats Baseline B)' : 'NO'}`);
  console.log(`Keep popZ shift (gamma=25)? ${report.recommendPopShift ? 'YES (beats gamma=0)' : 'NO (use popZ for ranking only)'}`);
}

main().catch((err) => {
  console.error('Backtest failed:', err);
  process.exit(1);
});
