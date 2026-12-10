# Mod ideas (todo)

Grouped by purpose. Unchecked = not started. Each needs a check against the hooks API before coding.

## Measure (feeds the kaizen loop)
- [x] **session-ledger**: per-turn tokens, model, estimated cost in `$.store`; `/ledger [today|week|all]`. Built 0.1.0.
- [ ] **tool-cost-meter**: attribute context growth to each tool call; "top 3 context hogs" row in the bar.
- [ ] **cache-health**: warn when the prompt cache likely went cold (idle gap beyond the TTL). Sibling of `usage-bar`.

## Save tokens
- [ ] **tool-output-trimmer**: post-tool hook truncating huge outputs (head, tail, "N lines elided"); opt-in per tool; log what was cut.
- [ ] **read-dedupe**: flag a repeated read of an unchanged file and answer with a short pointer.
- [ ] **compact-nudge**: toast or band at a context threshold (~70%) suggesting `/compact` or a handoff. Builds on `context-bar`.
- [ ] **prompt-linter**: on `prompt.submit`, flag pasted giant logs, vague "fix it" prompts, missing file paths; one-line suggestion.

## Guardrails
- [ ] **budget-guard**: hard per-session cost or token cap that downgrades the model or asks before the next turn; generalises the router's usage guard.
- [ ] **loop-breaker**: detect the same failing command or edit 3+ times and interrupt with a "try a different approach" note.
- [ ] **destructive-confirm**: tool-call hook pausing `rm -rf`, `git push --force`, `DROP TABLE` style commands; per-project allowlist.

## Workflow
- [ ] **handoff-writer**: `/handoff` writes a compact state / decisions / next-steps file; a session-start hook loads it.
- [ ] **kaizen-retro**: `/retro` summarises the ledger for the last N sessions: costly patterns, repeated mistakes, one suggested change. Needs session-ledger data.
- [ ] **project-memory-gate**: at session start, show which memory / CLAUDE.md entries load and their token cost, to prune stale ones.

## Suggested order
session-ledger (done), then tool-output-trimmer and compact-nudge (cheapest wins), then kaizen-retro once the ledger has a week of data.
