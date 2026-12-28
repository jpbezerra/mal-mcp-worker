# Changelog

## Next (jpbezerra)

### Added
- `npm run setup`: one guided command for the whole installation. Replaces `npm run init`.
- A Claude plugin that teaches Claude to use a server you already run, installable from this repo.

## 0.1.0 (jpbezerra)

First release of this version, based on 2.0.1 of the original project. Everything below this section is the original work of Leander Thormodsrud Andersen.

### Added
- Eleven read-only tools backed by [Tenrai](https://tenrai.org): reviews, recommendations, characters, people, staff, studios, news, episodes, videos and airing schedule. No MAL credentials are sent. A Durable Object queues and caches the requests. The approach was informed by [Grinv/mal-mcp](https://github.com/Grinv/mal-mcp).
- Change history: every list update and delete backs up the full entry first, and is refused if the backup fails. New tools `mal_list_changes` and `mal_undo_change`.
- Anime list fields: `is_rewatching`, `num_times_rewatched`, `rewatch_value`, `priority`, `tags`, `comments`.
- Manga list fields: `is_rereading`, `num_times_reread`, `reread_value`, `priority`, `tags`, `comments`.
- These fields also appear when reading lists, and `mal_get_anime` / `mal_get_manga` show your own list entry.
- Tools: `mal_get_suggestions`, `mal_get_forum_boards`, `mal_search_forum_topics`, `mal_get_forum_topic`.
- `offset` pagination on search, rankings and the seasonal chart, with a hint for the next page.
- Dynamic client registration (`/oauth/register`) and `/.well-known/oauth-protected-resource`.
- `readOnlyHint` / `destructiveHint` tool annotations.
- `INSTALL.md`, a setup guide that AI agents can follow, plus `npm run init` and a Deploy to Cloudflare button.
- Offline test suite (`npm test`), also run in CI.

### Changed
- New sign-in and error pages: light and dark themes, no scripts, a strict content security policy, and the name of the site asking for access.
- Project logo and favicon.
- `ALLOWED_MAL_USER` controls who can sign in: one account, or `*` for anyone. Checked at login and on every request.
- `redirect_uri` is restricted to Claude's callbacks and loopback addresses.
- Invalid list updates return an error instead of being silently dropped, and empty updates are refused.
- All settings, including `CONTACT_EMAIL`, are Worker secrets. `wrangler.toml` holds nothing personal, and the KV namespace is created on the first deploy.
- Text shown on the OAuth error page is HTML-escaped.

## Unreleased

### Fixed
- `package.json` version was stuck at `1.0.0` while `src/version.ts` (the value actually reported by the running worker) was already at `2.0.0`. Bumped `package.json` to `2.0.0` to match.
- Dropped the `Updated at` timestamp line from the `mal_update_anime_status` and `mal_update_manga_status` tool responses. It echoed a value nothing consumes and only added tokens to every write-confirmation reply. `Status`, `Score`, and episodes/volumes/chapters counts are kept since they confirm what MAL actually persisted (which can differ from the request, e.g. clamped values).
