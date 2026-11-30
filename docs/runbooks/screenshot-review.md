# Review the UI from screenshots

1. After CI: `git fetch -q origin +ci-report:refs/remotes/origin/ci-report && rm -rf /tmp/ci-report && git worktree add -f /tmp/ci-report origin/ci-report` (for a pull request, use `ci-report-pr/<its branch>` in place of `ci-report`; for a run started by hand on a branch, `ci-report-dispatch`), then look at `/tmp/ci-report/screenshots/*.png` (or the Screens section of https://gods-computer.rileytavassoli.com/_ci/).
2. Each frame is a sample state from `src/core/samples.ts` at phone (360), tablet (820) or desktop (1366), listed in `src/gallery/shots.ts`. The report flags overflow, NaN/Infinity text and console errors automatically.
3. For each frame check: what the player should decide is the most prominent thing; text is legible at phone size; numbers are formatted and don't overflow their boxes; touch targets are large enough; nothing on `docs/taste.md`'s avoid list.
4. Write findings as fixes, not notes. Re-check in the next CI run.
5. Locally, `npm run dev` then `/gallery.html` shows the same frames live (`?only=<sample>`, `?width=360`).
