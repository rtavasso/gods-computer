# Start and end a session

Start
1. `git pull`, `npm ci` if package-lock changed.
2. Read the top entry of `docs/progress.md`, the failing features in `docs/features.json`, and `docs/taste.md` if the work touches what players see.
3. Read the last CI run's report: `git fetch -q origin +ci-report:refs/remotes/origin/ci-report && git show origin/ci-report:summary.json` (same report as https://gods-computer.rileytavassoli.com/_ci/).
4. `npm run check`. Fix anything broken before new work.

End
1. `npm run check` passes; commit; push; wait for CI and read `_ci/summary.json`.
2. Flip `passes` only for features whose checks were verified, with `verifiedBy`.
3. New `docs/progress.md` entry at the top: done, how verified, next, open issues.
4. Delete or correct notes that are now wrong.
