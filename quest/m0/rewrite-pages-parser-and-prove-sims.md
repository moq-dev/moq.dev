# [S] Rewrite .astro page metadata extraction and prove Voice and Home simulations

## Goal

Fragile regex scraping of `.astro` sources is replaced, duplicated homepage blog loading is removed, and every remaining pure simulation/graph router in `src/components/` has oracle or seeded property tests matching the bar set by `src/components/huh/*.test.ts`:

- `src/lib/pages.ts` no longer scrapes arbitrary `title="..."` / `description="..."` substrings anywhere in raw `.astro` source with regex + `JSON.parse()` (which breaks on multiline attributes, single quotes, or inner tags/comments containing `title="..."`), and `src/pages/index.astro` reuses `posts` and `shortDate` from `src/lib/posts.ts` instead of duplicating `import.meta.glob("./blog/*.mdx")`.
- `src/components/voice/sim.ts` and the four Voice AI scenario models (`stt`, `tts`, `budget`, `interrupt`) are verified by oracle/property tests in `src/components/voice/sim.test.ts`, including fixing `reach()` when seeking past the last segment.
- `src/components/home/relays.ts` fixes the latent offline-neighbor bug in `bridgeRelays()`, consolidates the duplicated shortest-path / BFS graph routing currently inlined inside the 1,389-line `src/components/fanout/map.ts` and 615-line `src/components/home/edge-bg.ts`, and proves connectivity, shortest-path optimality, and failover invariants against a brute-force oracle across seeded random graphs in `src/components/home/relays.test.ts`.

Non-goals: redesigning the visual appearance of the homepage canvases or Voice AI diagrams, modifying `src/components/voice/diagram.tsx`'s animation loop (covered by [/quest/m0/unify-motion-lifecycle-and-smoke.md](/quest/m0/unify-motion-lifecycle-and-smoke.md)), or editing published blog post prose.

## Plan

Decided 2026-12-31 (audit `/quest-plan`, Orchestrator): ✅ rewrite `src/lib/pages.ts`'s `.astro` prop extractor, extract the pure graph/simulation logic out of `fanout/map.ts`, `edge-bg.ts`, and `voice/*.tsx`, and prove them with oracle/property tests in one `[S]` quest (rejected: rewriting `fanout/map.ts`'s Canvas2D rendering from scratch; leaving `voice/sim.ts` and `home/relays.ts` untested in violation of `AGENTS.md`'s proof rule).

Steps:

1. **Rewrite `.astro` metadata parsing in `src/lib/pages.ts` and deduplicate `src/pages/index.astro`**:
   - Replace `prop()` (`src/lib/pages.ts:34-36`) so `.astro` pages extract `title` and `description` reliably from the page's root layout/wrapper tag (skipping `---` frontmatter and HTML comments, handling single quotes, double quotes, multiline strings, and HTML entities cleanly — or parsing the template fragment with `hast-util-from-html`, which is already a direct `devDependency`, after stripping the `---` frontmatter block so only the root component opening tag's attributes are read).
   - Export the helper and add adversarial tests in `src/lib/pages.test.ts` covering comments containing `title="wrong"`, inner `<a title="wrong">` / `<iframe title="wrong">` elements, multiline descriptions, single-quoted attributes, and escaped quotes.
   - Replace the duplicated `import.meta.glob<Post>("./blog/*.mdx")` and `formatDate` in `src/pages/index.astro:8-20` with `import { posts, shortDate } from "@/lib/posts"` (matching `src/pages/blog/index.astro`).
2. **Prove `src/components/voice/sim.ts` and Voice AI scenario models**:
   - Fix `reach()` (`src/components/voice/sim.ts:84-89`) so timestamps past the final segment clamp cleanly to the end of the last segment instead of returning `undefined`.
   - Export the pure panel/scenario builders (or move the pure model calculations into `src/components/voice/sim.ts` or a sibling non-JSX module) so tests can verify all 6 shipped panels (`stt` webrtc/moq, `tts` webrtc/moq, `budget`, `interrupt` same/new) without DOM mounting.
   - Add `src/components/voice/sim.test.ts` with seeded property and invariant tests proving:
     - `frames(duration)` produces strictly increasing timestamps spaced by `FRAME`.
     - `transmit()` marks `lost` iff `sent` is in `[loss.start, loss.end)` and emits monotonic retransmits `>= loss.end` iff `retransmit === true`.
     - `head(segments, t)` is monotone non-decreasing in `t`, and `reach(segments, head(segments, t))` round-trips across every non-lost segment.
     - Causal ordering (`have <= start <= done`) holds on every non-lost segment across all 6 panels, WebRTC drops packets in the loss window while MoQ recovers within budget, and `interrupt`'s `new` track discards `ts >= CUT` at `swap` while `same` queues behind `ANSWER`.
3. **Fix and prove `src/components/home/relays.ts` and deduplicate homepage graph routing**:
   - Fix `bridgeRelays()` (`src/components/home/relays.ts:10-38`) so `visit()` ignores offline neighbors (`if (!relays[next]?.online || visited.has(next)) continue`), preventing early loop exit when an input graph contains stale links to offline relays.
   - Extract shared pure graph/geometry helpers (`shortestRelayPath`, `bfsTreeEdges`, and `pointInPoly`) into `src/components/home/relays.ts` and call them from both `src/components/fanout/map.ts` (deleting its inline `shortestRelayPath` and hovered BFS) and `src/components/home/edge-bg.ts` (deleting its inline `bfsEdges` and `pointInPoly`).
   - Add `src/components/home/relays.test.ts` with seeded random-graph oracle tests proving:
     - `bridgeRelays()` connects every online relay into a single connected component using only online edges (even when input `links` include offline nodes), adds exactly `components - 1` edges, and never links offline relays.
     - `shortestRelayPath()` and `bfsTreeEdges()` match a brute-force shortest-path / reachability oracle under arbitrary online/offline subsets and disconnected graphs.
     - `pointInPoly()` handles convex/concave polygons and boundary/exterior points accurately across seeded shapes.
4. **Verify**: run `just ci` cleanly (typecheck, Biome, `quest check`, `bun test`, live/staging builds, `check-pages`, Worker check, and Chromium smoke).

## Related

- [/quest/m0/unify-motion-lifecycle-and-smoke.md](/quest/m0/unify-motion-lifecycle-and-smoke.md) - fixes `voice/diagram.tsx`'s animation loop and mouse-seek clamping
