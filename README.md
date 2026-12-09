# ⚔️ CF Quest — Codeforces Progress & Consistency Tracker

A dark, pixel-art web app that reads your Codeforces history, estimates your skill (overall and per tag), and hands you a small, hand-picked set of problems every day, so you improve for contests and keep a streak going.

---

## What changed from the original plan

| Original idea | Change | Why |
|---|---|---|
| Verify via a compile-error submission *containing* a code snippet | Verify via a compile-error submission to a **randomly assigned problem within a 10-minute window** | `user.status` does **not** return source code, so a code in the snippet can't be checked. Problem + timestamp can. |
| Calls straight from the browser | Optional **thin serverless proxy** (Cloudflare Worker / Vercel function) with edge caching | Avoids CORS surprises, shares the cache across users, and keeps you under the ~1 request / 2 s limit. |
| Level = blend of contest rating and recent solves, plus heuristic tag stats | **Multi-concept Elo (M-Elo) skill model**: one global skill + one offset per tag, replayed over your full history | Gives a calibrated *probability of solving* any problem, which the recommender needs. |
| Pick problems in a fixed rating window (`level` to `level+150`) | **Target-success-probability selection** with exploration and diversity | Picks problems by how likely you are to solve them, and which tags will teach the system (and you) the most. |
| Fixed difficulty | **Adaptive target** that reacts to your last 10 results | Keeps you in the productive zone as you improve or struggle. |
| (not in plan) | **Offline backtest** on your own history before trusting the model | Proves the algorithm predicts better than simpler baselines. |
| Streaks and consistency only displayed | **Consistency feeds the plan**: comeback mode after breaks, a patchy-week easing, and a daily problem count based on your activity | Keeps the plan realistic when life gets in the way, which protects the habit the app exists for. |
| Raw solver count as a popularity score | **Solver count normalized by problem age and rating**, plus an optional difficulty adjustment that the backtest must justify | Old problems collect solves just by being old, so raw counts mislead. |

---

## The algorithm (and why this one)

### What the research says
- **Elo-style models work well for adaptive practice.** Elo treats a learner and an item (problem) as opponents on one scale; the chance of success comes from their difference. It is widely used in educational systems, has a multi-concept variant (**M-Elo**) for items tagged with several concepts, and Pelánek reports that more complex learner models often bring little extra improvement in practice systems.
- **Codeforces already speaks Elo.** Its rating system uses the logistic form `P = 1 / (1 + 10^((r_j − r_i)/400))`, where a 200-point gap means roughly a 75% win chance and a 400-point gap roughly 90%. Problem ratings live on the same scale, so a user skill estimate in rating points plugs straight in.
- **Target success rate matters, and it's a trade-off.** In adaptive testing, ~50% success gives the most *information* about skill. For *learning*, research on difficulty finds a higher optimum (the "85% rule" derived for simple binary tasks), and adaptive-practice work (Pelánek) uses a target success rate that is adjusted dynamically from recent results (success on the last ten questions). None of this was measured on competitive programming specifically, so the targets below are **tunable defaults, not proven constants**.
- **Existing Codeforces tools are heuristic.** Community recommenders combine rating gap, tag depth, weakness class, solve probability, log-popularity and diversity, with hand-set weights. CF Quest keeps the useful ingredients but replaces the guesswork with a probability model you can backtest.

### Options compared

| Approach | Verdict for CF Quest |
|---|---|
| **M-Elo (chosen)** | Cheap, interpretable, runs in the browser, works from a single user's history, shares CF's logistic scale. Known weakness: noisy early estimates, which we address by replaying your whole history with a high starting step size. |
| Bayesian Knowledge Tracing | Designed for mastering a handful of discrete skills; awkward for ~35 overlapping tags and graded difficulty. |
| Item Response Theory (offline fit) | Needs many users per problem; CF already supplies item difficulty (the rating), so there's little left to fit. |
| Deep knowledge tracing / collaborative filtering | Needs a large multi-user dataset and a server; overkill for a personal tracker. Revisit if the app gets many users. |
| Embeddings / LLM similarity | Useful only for "similar problem" search later; not for choosing difficulty. |

### Signals the algorithm uses

**About you**

| Signal | How it's used |
|---|---|
| Number of problems solved | Sets step sizes (`K`) and uncertainty, and how strongly your history outweighs your contest rating. |
| Contest rating | Starting point and anchor for the skill estimate. |
| Ratings of problems you solved or failed | Every outcome updates your skill by how surprising it was. |
| Tags of those problems | Each tag has its own offset from your global level, with its own uncertainty. |
| Consistency (`gapDays`, `active7`, `activeRate`) | Triggers comeback mode, a patchy-week easing, and the suggested daily problem count (see "Consistency-aware planning"). |

**About each problem**

| Signal | How it's used |
|---|---|
| Rating | Difficulty in the solve-probability formula (after the optional popularity adjustment). |
| Tags | Weakness and uncertainty bonus, plus the diversity rule. |
| Number of solvers | Normalized by problem age and rating, then used for ranking and an optional difficulty adjustment (see "Solver count, normalized"). |
| Contest and age | Same-contest penalty in diversity, and the cohort used to normalize solver counts. |

### The model

**Probability of solving problem `p` with rating `d` and tags `T`:**
```
P(θ, d) = 1 / (1 + 10^((d − θ) / 400))
θ_eff(p) = θ_g + mean( δ_t for t in T )          // global skill + average tag offset
```
- `θ_g` = global skill (rating points), `δ_t` = how much stronger/weaker you are in tag `t` than your global level.
- Ignore meta tags such as `*special`.

**Turn history into outcomes `s ∈ [0, 1]`** (one per problem, ordered by first attempt time):

| Situation | Score `s` | Update weight `w` |
|---|---|---|
| Accepted on first try | 1.0 | 1.0 |
| Accepted after `k` wrong attempts | `max(0.5, 1 − 0.1k)` | 1.0 |
| Attempted ≥ 2 times, never solved | 0 | 0.5 (could be abandonment) |
| One failed attempt, nothing else | ignore | n/a |

**Update rule for each outcome:**
```
err   = s − P(θ_eff, d)
θ_g  += K_g(n_g) · err · w
δ_t  += K_t(n_t) · err · w / |T|          // for every tag t of the problem
K(n)  = K_min + (K_0 − K_min) / (1 + n / τ)   // big steps early, small steps later
```
Starting values (tune in the backtest): `K_g: 60 → 10, τ=40` and `K_t: 40 → 6, τ=15`.

**Cold start and anchoring:** initialize `θ_g` with your current contest rating (800 if unrated), replay your entire history, then shrink toward the contest rating so practice-only data (which tends to be biased toward problems you expected to solve) can't drift far:
```
θ_final = (n·θ_g + n0·R_contest) / (n + n0)     // n0 ≈ 30; skip if unrated
```

**Uncertainty (drives exploration):**
```
σ_t² = σ0² / (1 + n_t) + (days_since_last_attempt_in_t / 365) · σ_drift²
```
Untouched or stale tags get wide uncertainty, much like a rating deviation that grows with inactivity.

### The recommender

For each daily slot, run **Thompson-style sampling + target-probability fit + diversity**:

1. **Candidates:** unsolved, rated, not `*special`, not suggested in the last 14 days.
2. **Sample tag skill:** for each tag draw `δ̃_t ~ Normal(δ_t, σ_t²)`; for tags with `n_t < 3` never sample above the mean, so first-contact problems are never ambitious. Compute `θ̃_eff` and `P̃`, using the adjusted difficulty `d_eff` from "Solver count, normalized" below.
3. **Score every candidate:**
   ```
   fit   = exp( −(P̃ − P*_slot)² / (2 · 0.1²) )          // how close to the target success chance
   learn = mean over tags of clip( (−δ_t + σ_t) / 200, 0, 1.5 )   // weak or uncertain tags
   pop   = clip(popZ, −2, 2) / 4 + 0.5          // normalized solver count, defined below
   score = 3·fit + 2·learn + 0.5·pop (+ 0.5·focus in contest-prep mode)
   ```
4. **Pick greedily with diversity (MMR-style):** after each pick, subtract 1.0 for each tag already chosen today and 1.0 for the same contest.
5. **Slot targets:** 2 core slots at `P*_core` (default **0.70**), 1 stretch slot at `P*_core − 0.30` (≈ **0.40**; only 0.20 below core in comeback mode).
6. **Adaptive target:** after each day, look at the last 10 core results. Success rate < 55% → `P*_core += 0.05` (easier); > 80% → `P*_core −= 0.05` (harder). Clamp to `[0.55, 0.80]`, then apply the consistency adjustments from "Consistency-aware planning" below and clamp the final value to `[0.55, 0.85]`.
7. **Weak/strong labels shown in the UI:** `δ_t ≤ −100` weak, `δ_t ≥ +100` strong, `n_t = 0` untouched.

> **Note on difficulty scale:** Codeforces problem ratings come from contest performance, while practice is untimed, so your practice-based `θ_g` can sit above your contest rating. That's expected; the model absorbs it. The optional in-app quest timer (Step 7) gives a speed signal so a slow solve scores less than a fast one.

### Solver count, normalized

Raw solver counts favor old problems, which have simply had longer to collect solves. Compare each problem only with its **cohort**: same 100-point rating bucket and same contest year (fall back to the rating bucket alone if the cohort has fewer than 10 problems). Contest start times come from `contest.list`.
```
popZ  = (ln(1 + solvedCount) − cohortMean) / cohortStd      // clipped to [−2, 2]
d_eff = d − γ · popZ                                          // γ in rating points per z; total shift capped at ±75
```
- A high `popZ` means unusually many solvers for its age and rating. Such problems tend to be easier than their rating suggests (many Div. 3 problems feel easier than same-rated Div. 2 ones), so `d_eff` is lower. They also get a small ranking bonus through `pop`.
- Start with `γ = 25`. **The backtest decides:** if `γ > 0` doesn't beat `γ = 0` on held-out log-loss, set `γ = 0` and use `popZ` for ranking only.

### Consistency-aware planning

Computed in the user's timezone from `activeDays`: `gapDays` (days since the last solve), `active7` and `active28` (active days in the last 7 and 28 days), and `activeRate = active28 / 28`.

1. **Comeback mode:** if `gapDays ≥ 7` when the plan is built, then for the next 3 completed plan days: `P*_core += 0.10`, the stretch target is only 0.20 below core, and `K_g` is multiplied by 1.5 for the next 10 outcomes so the model re-learns you quickly instead of assuming your skill dropped or stayed the same.
2. **Patchy week:** if `active7 ≤ 2` (and not in comeback mode), `P*_core += 0.05`.
3. **Suggested daily count:** `activeRate < 0.4` → 1 problem (core); `0.4 ≤ activeRate < 0.7` → 2 (1 core + 1 stretch); `activeRate ≥ 0.7` → 3 (2 core + 1 stretch). Users can override this in Settings. Finishing one core problem counts as a "minimum viable day" for the streak.
4. **Final target:** `P*_core = clamp(P*_adaptive + max(comebackBonus, patchyBonus), 0.55, 0.85)`. The two bonuses don't stack.
5. **Validate it:** in the backtest, split held-out predictions by days since the previous solve (`< 7` vs `≥ 7`). If actual solve rates after breaks fall clearly below predicted ones, keep the comeback bonus and size it from the calibration gap; if not, shrink it.

### How we prove it works (backtest, Step 5)
Replay each history up to 30 days before today, then predict outcomes for the last 30 days. Compare **log-loss** and **calibration** (predicted vs actual solve rate) for:
1. Baseline A: contest rating only
2. Baseline B: global Elo only
3. Full M-Elo (global + tags)

Keep the tag offsets only if the full model beats Baseline B; tune `K`, `τ`, `n0`, `σ0` and `γ` by grid search on log-loss, and check calibration separately after breaks of 7+ days. A published Codeforces user–problem dataset (1,000 users, ~10.8k problems, ~919k interactions) could extend this tuning beyond your own history; check its license and fields before relying on it.

---

## Tech stack

- **Frontend:** Vite + React + TypeScript
- **Styling:** Tailwind + custom pixel CSS
- **Data/state:** TanStack Query + Dexie (IndexedDB) for local cache
- **Charts:** hand-built SVG/canvas pixel charts (no chart library needed)
- **Backend (optional):** one serverless function as an API proxy + cache; add Supabase later if you want cross-device sync
- **Hosting:** Vercel or Cloudflare Pages

```
src/
  api/          # Codeforces client, rate limiter, cache
  auth/         # handle verification flow
  domain/       # normalization, M-Elo, recommender (pure functions)
  ui/           # pixel components, pages
  store/        # settings, daily plan, completion state
```

Keep everything in `domain/` as **pure functions** (data in, result out). That makes the skill model and recommender easy to unit test and backtest.

---

## Implementation in 8 steps

### 1. Scaffold the project and the pixel design system
- Create the Vite + React + TS app and set up Tailwind.
- Build the pixel kit first, so every later page reuses it:
  - **Fonts:** `Press Start 2P` for headings, `VT323` or `Silkscreen` for body text (Google Fonts, with monospace fallbacks).
  - **Palette (dark):** background `#0d0f1a`, panel `#171a2b`, border `#2e3354`, text `#e8e6f0`, accents: neon green `#5dff8f` (OK/streak), amber `#ffc857` (XP/stretch), cyan `#4cc9f0` (links), red `#ff5d73` (weak tags).
  - **Pixel borders:** stacked `box-shadow` steps instead of `border-radius`, e.g. `box-shadow: 4px 0 0 0 var(--b), -4px 0 0 0 var(--b), 0 4px 0 0 var(--b), 0 -4px 0 0 var(--b);`
  - **Rules:** `image-rendering: pixelated` on sprites, no blur, no soft shadows, 4 px grid spacing.
- Components: `PixelButton`, `PixelCard`, `XPBar`, `PixelBadge`, `PixelTabs`.
- Game flavor that maps to real data: **skill level → class title**, **solved count → XP**, **streak → flame sprite**, **daily problems → quests**.

### 2. Codeforces API client with rate limiting and caching
- Wrap the endpoints you need: `user.info`, `user.rating`, `user.status`, `problemset.problems`, `contest.list`.
- **Queue all calls** through a limiter (one request every ~2.1 s, retry with backoff on `FAILED` / HTTP 503).
- **Cache layers (Dexie):**
  - `problemset.problems`: refresh at most every 24 h (it's large and the same for everyone).
  - `user.status`: first load fetches everything in pages (`from` + `count`). Later refreshes only fetch the newest submissions and stop when they hit an ID already stored.
  - `user.info` / `user.rating`: refresh every 15–30 min.
- Expose hooks like `useSubmissions(handle)` and `useProblemset()` so the UI never touches `fetch` directly.

### 3. Login with Codeforces (handle ownership verification)
1. User enters a handle; call `user.info` to confirm it exists.
2. App assigns a **random problem** (an easy one the user hasn't solved, picked from the cached catalog) and records `issuedAt`.
3. User submits any code that **fails to compile** to that problem within **10 minutes**.
4. App polls `user.status` (`count=10`) and looks for a `COMPILATION_ERROR` on that exact problem with `creationTimeSeconds >= issuedAt`.
5. On success, store `{handle, verifiedAt}` locally (and in the backend profile if you add one).

*Fallback option:* ask the user to temporarily put a one-time code in their profile first/last name and check it with `user.info`. Both methods prove ownership; the CE method needs no profile edits.

> Note: this proves the user controls the handle for read-only stats. It isn't a security boundary, since all data is public anyway.

### 4. Normalize the data into per-problem outcomes
Turn raw API output into clean structures once, and let everything else read from them:
- For each problem the user touched: `{key, firstAttemptAt, wrongBeforeAC, solvedAt?, attempts}` → the outcome score `s` and weight `w` from the table above.
- `solved: Map<"contestId-index", {rating, tags, firstSolvedAt}>` and `attempted: Set<...>` for unfinished business.
- `catalog: Problem[]`, filtering out problems with no rating; keep `solvedCount` plus each problem's contest start year (from `contest.list`) and precompute the cohort mean and std of `ln(1 + solvedCount)` to get `popZ`.
- Convert timestamps with `Intl.DateTimeFormat` using the user's timezone, and derive `activeDays: Set<"YYYY-MM-DD">`.
- From `activeDays`, derive the consistency signals: `gapDays`, `active7`, `active28`, `activeRate`.

### 5. Skill model (M-Elo), analytics, and backtest
- Implement `replayHistory(outcomes, contestRating) -> {θ_g, δ_t, n_t, σ_t}` exactly as in "The model" above.
- **Level shown in the UI:** `round(θ_final / 50) * 50`; **tag level:** `θ_g + δ_t`.
- **Rating histogram:** buckets of 100 or 200 rating points.
- **Tag mastery panel:** solved count, tag level, weak / strong / untouched label.
- **Streaks:** current streak, longest streak, active days per week, plus a GitHub-style pixel calendar.
- **Backtest script** (`npm run backtest -- <handle>`): runs the baseline comparison described above and prints log-loss and a calibration table, including the split by days since the previous solve and the `γ = 0` vs `γ > 0` comparison. Tune constants here, then freeze them.

### 6. Recommendation engine
Implement `plan(catalog, solved, model, history, settings) -> DailyPlan` as in "The recommender":
- Thompson-style sampling, target-probability fit, learning value, popularity, MMR-style diversity.
- 1 to 3 problems per day from `activeRate` (usually 2 core + 1 stretch); adaptive `P*_core` from the last 10 core results, plus the comeback and patchy-week adjustments.
- **Contest-prep mode (toggle):** add a `focus` bonus for tags common in your target division's early problems, raise `P*_core` to ~0.75, and offer a timed 3-problem mini-contest.
- **Upsolve queue:** use `user.rating` to find contests the user participated in, then list unsolved problems from those contests, newest first.
- Persist each day's plan (and the sampled seed) so refreshing doesn't reroll it. Offer a limited "reroll" (1 per day). Store a short **reason string** per quest, e.g. "You're 120 points below your level in dp; solve chance ≈ 68%."

### 7. Build the UI pages
- **Home / Daily Quest:** one to three quest cards (usually 2 core, 1 stretch) with rating, estimated solve chance, tags (hidden until clicked if the user wants no spoilers), a link to the problem, an optional quest timer, and a pixel check box that fills when solved. A "Welcome back" banner explains comeback mode when it's active.
- **Dashboard:** level + XP bar, rating histogram, tag bars with weak/strong labels, streak calendar, hardest problem cleared.
- **Upsolve:** queue of unsolved contest problems.
- **Weekly recap:** problems solved, hardest rating cleared, streak status, strongest and weakest tag this week, and how the level moved.
- **Settings:** timezone, daily problem count, contest-prep mode, tag blacklist, theme intensity (CRT scanline overlay on/off).
- Polish: pixel-style loading spinner ("Loading save file…"), a short 8-bit sound on completion (muted by default), and responsive layouts that still work on a phone.

### 8. Consistency loop, testing, and deploy
- **Auto-verify completion:** on tab focus and every few minutes while the page is open, fetch `user.status?count=20`, tick any quest whose problem now has an `OK`, and feed that outcome back into the model (assigned problems are less biased samples than problems you chose yourself).
- **Reminders:** optional browser notification or email (needs the backend) if no quest is solved by a chosen evening time.
- **Tests:** unit-test `domain/` with saved real `user.status` fixtures (new user, mid-level user, 2000+ user). Cover the outcome table, K decay, tag sampling bounds, diversity rules, and timezone streak edge cases.
- **Online metrics to watch:** quest completion rate, calibration (predicted vs actual solve rate, including after breaks of 7+ days), and rating change over time. If calibration drifts, re-run the backtest and retune.
- **Resilience:** show cached data with a "last synced" badge when the API is down.
- **Deploy:** push to Vercel/Cloudflare Pages, deploy the proxy function, and add a short privacy note (the app only reads public Codeforces data).

---

## Milestones

- [ ] **M1 (Steps 1–3):** design system, API client, verified login
- [ ] **M2 (Steps 4–5):** outcome normalization, M-Elo model, dashboard, backtest passing
- [ ] **M3 (Step 6):** daily recommender with adaptive difficulty
- [ ] **M4 (Steps 7–8):** full UI, auto-verification, recap, tests, deploy

## Future ideas
- Friends leaderboard by streak or weekly solves
- Editorial/solution-reading tracker ("solved with hints" vs "solved clean")
- Virtual-contest generator from your own skill estimate
- Similar-problem search (TF-IDF over name and tags, embeddings later)

## References
- Open Codeforces Rating System (Elo-style probability formula): https://codeforces.com/blog/entry/20762
- Pelánek, adaptive practice and target success rate: https://www.fi.muni.cz/~xpelanek/publications/aied15.pdf
- Pelánek, learner modeling overview (Elo, BKT, logistic models): https://www.fi.muni.cz/~xpelanek/PV254/slides/educational.pdf
- M-Elo for multi-concept items: https://arxiv.org/pdf/1910.12581
- Elo in learning systems, early-stage estimation and parameter tuning: https://arxiv.org/html/2403.07908v1 and https://arxiv.org/pdf/2512.18013
- Wilson et al., "The Eighty Five Percent Rule for optimal learning": https://pmc.ncbi.nlm.nih.gov/articles/PMC6831579
- Community Codeforces recommenders (heuristic baselines): https://codeforces.com/blog/lhtu7198 and https://codeforces.com/blog/nu4215764
- Codeforces user–problem interaction dataset: https://data.mendeley.com/datasets/sffnc5dxgv/1
