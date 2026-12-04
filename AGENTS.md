# Dead Freight — development and publishing workflow

## Source of truth
- The GitHub repository's `main` branch is the canonical latest working version of Dead Freight.
- At the start of each new task, fetch `origin` and base development on the latest `origin/main`. Preserve any existing uncommitted user changes.

## Publishing completed work
- For every completed iteration, run the available relevant tests and a basic game smoke test where possible.
- Commit the completed changes with a descriptive message and the release number, if assigned.
- Publish the completed iteration to GitHub `main` as part of the task, not as an optional follow-up.
- If the environment requires a temporary branch or pull request, use it and merge into `main` when permitted. If approval or permissions prevent merging, clearly report the blocker and the exact remaining action.
- Never force-push, overwrite unrelated changes, or bypass branch protections. Resolve conflicts safely; ask for guidance if resolution is ambiguous.
- Tag numbered releases (for example, `v5.2`) on the corresponding published commit and push the tag. Do not move existing release tags or invent version numbers.
- Fetch again and verify that the completed changes are present on remote `main` before claiming publication is complete.
- Report the published version, commit ID, tests performed, and any outstanding issues. A local commit, downloadable HTML file, or pushed feature branch alone is not a completed publication.

## Recovery
- Preserve Git history. Prefer reverting a faulty published change with a new commit rather than rewriting shared history.
