# Contributing

1. Open an issue describing the bug or improvement.
2. Fork the repo and create a branch from `main`.
3. Run `npm run type-check` and `npm test`.
4. Open a pull request with `Closes #<issue>` in the description.

`main` only accepts pull requests, and a check fails if no issue is linked. If you link the
issue from the sidebar, edit the description to re-run the check.

Never commit `wrangler.toml`, `.dev.vars` or any credentials.
