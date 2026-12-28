<img src="public/logo.png" alt="" width="80">

# MyAnimeList MCP Server (MAL-MCP-Worker)

An [MCP (Model Context Protocol)](https://modelcontextprotocol.io) server for [MyAnimeList](https://myanimelist.net). It lets Claude and other AI agents search anime and manga, manage your MAL list and read the forums through the official [MAL v2 API](https://myanimelist.net/apiconfig/references/api/v2). It runs on Cloudflare Workers' free tier and signs in with OAuth 2.0. Everyone runs their own copy, so your tokens and limits stay in your account.

> **Credit:** the original codebase was written by [Leander Thormodsrud Andersen](https://github.com/Leander-Andersen) in [mal-mcp-worker](https://github.com/Leander-Andersen/mal-mcp-worker). The architecture, OAuth proxy and core tools are their work. This is my improved version of it: I extended the API coverage, tightened the security and added access control.

## Install

It takes about five minutes and is free. You need a Cloudflare account and a MyAnimeList account.

**In a terminal:** one command guides you through everything.

```bash
git clone https://github.com/jpbezerra/mal-mcp-worker.git
cd mal-mcp-worker && npm install && npm run setup
```

**With another AI agent:** paste this.

```
Install the MyAnimeList MCP server for me by following https://raw.githubusercontent.com/jpbezerra/mal-mcp-worker/main/INSTALL.md
```

**Without a terminal:** use the button and follow [INSTALL.md](INSTALL.md#without-a-terminal).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jpbezerra/mal-mcp-worker)

**Claude Code plugin (optional):** once your server is running, this connects it and teaches Claude to use it well. It asks for your server's address.

```
/plugin install myanimelist-mcp --marketplace jpbezerra/mal-mcp-worker
```

**Supported clients:** Claude (web, desktop, mobile) and clients that use a localhost OAuth callback, such as Claude Code.

## What this version adds

- **More of the MAL API:** rewatch/reread tracking, priority, tags and comments, personalized suggestions, forum reading, and pagination.
- **Community data:** reviews, characters, people, studios, news, episodes, videos, recommendations and airing schedule.
- **Undo:** every list change is backed up first and can be reversed.
- **Access control:** only the MAL account in `ALLOWED_MAL_USER` can sign in (`*` allows any account).
- **Guided setup:** an install guide written for AI agents, and one-click deploy.
- **Tighter OAuth:** a strict `redirect_uri` allowlist, dynamic client registration and protected resource metadata.
- **Tool annotations:** clients can tell read-only tools from destructive ones.
- **Offline tests:** the login flow and tools are tested against a fake MAL API.

See the [changelog](CHANGELOG.md) for the full list.

---

Connect it to Claude.ai (or any MCP client) and ask things like:
- "Search for anime similar to Attack on Titan"
- "What are the top 10 anime of all time on MAL?"
- "What's airing in spring 2025?"
- "Show me my completed anime list with scores"
- "Mark Fullmetal Alchemist: Brotherhood as completed with a score of 10"
- "Add Cowboy Bebop to my plan to watch list"

---

## MCP Tools

All tools require OAuth login — the `/mcp` endpoint returns 401 for unauthenticated requests, which triggers the MCP client's login flow automatically.

### Read — Anime

| Tool | Description | Required Params |
|------|-------------|-----------------|
| `mal_search_anime` | Search anime by keyword | `query` |
| `mal_get_anime` | Full details for one or more anime by ID | `id` or `ids[]` |
| `mal_get_rankings` | Top anime by ranking type | — |
| `mal_get_seasonal` | Seasonal anime chart | `year`, `season` |
| `mal_get_suggestions` | Anime suggested for you, based on your list | — |
| `mal_get_user_list` | A public user's anime list with personal scores, start & completion dates | `username` |

### Read — Manga & Light Novels

Covers manga, light novels, novels, manhwa, manhua, one-shots and doujinshi — check each result's `media_type` to tell formats apart.

| Tool | Description | Required Params |
|------|-------------|-----------------|
| `mal_search_manga` | Search manga / light novels by keyword | `query` |
| `mal_get_manga` | Full details (authors, serialization) for one or more entries by ID | `id` or `ids[]` |
| `mal_get_manga_rankings` | Top manga by ranking type (use `novels` for light novels) | — |
| `mal_get_user_manga_list` | A public user's manga list with personal scores, start & completion dates | `username` |

### Read — Forum & Profile

| Tool | Description | Required Params |
|------|-------------|-----------------|
| `mal_get_forum_boards` | Forum categories, boards and subboards | — |
| `mal_search_forum_topics` | Search topics by text, board or user | at least one filter |
| `mal_get_forum_topic` | Posts in a topic | `topic_id` |
| `mal_get_my_profile` | Your MAL profile and anime statistics | — |

### Read — Community & Catalogue (via Tenrai)

These use [Tenrai](https://tenrai.org), a free, unofficial API for public MyAnimeList data. Your MAL token and username are never sent to it. Requests are queued to respect its limits (4 per second, 120 per minute) and cached for an hour.

| Tool | Description | Required Params |
|------|-------------|-----------------|
| `mal_get_reviews` | Reviews of an anime or manga, or written by a user | `id` or `username` |
| `mal_get_recommendations` | Titles recommended for an anime or manga, or by a user | `id` or `username` |
| `mal_get_characters` | Characters of an anime or manga, with voice actors | `id` |
| `mal_get_character` | Search characters, or get one in full | `id` or `query` |
| `mal_get_person` | Search voice actors, staff and authors, or get one in full | `id` or `query` |
| `mal_get_staff` | Staff of an anime, filterable by position | `id` |
| `mal_get_studio` | Search studios, or get one with its most popular anime | `id` or `query` |
| `mal_get_news` | Latest news, by text or by title | — |
| `mal_get_episodes` | Episodes with air dates, scores and filler flags | `id` |
| `mal_get_videos` | Trailers, music videos and episode pages | `id` |
| `mal_get_schedule` | Airing schedule by day, in your time zone | — |

### Change history

Before every update or delete, the full entry (including tags and comments) is saved to your own Cloudflare KV. If it can't be saved, nothing is changed.

| Tool | Description | Required Params |
|------|-------------|-----------------|
| `mal_list_changes` | Changes made through this server, with the state before each one | — |
| `mal_undo_change` | Restore an entry to its state before a change | `change_id` |

### Write

| Tool | Description | Required Params |
|------|-------------|-----------------|
| `mal_update_anime_status` | Update status, score, episodes watched, dates, rewatches, priority, tags, comments | `anime_id` |
| `mal_delete_anime_from_list` | Remove an anime from your list | `anime_id` |
| `mal_update_manga_status` | Update status, score, chapters/volumes read, dates, rereads, priority, tags, comments | `manga_id` |
| `mal_delete_manga_from_list` | Remove a manga from your list | `manga_id` |

> **Notes:** MAL's API can only write to your list. Posting reviews or forum messages, editing favorites or your profile, sending messages and adding friends are not possible through it. Tenrai has no user data such as favorites, friends, clubs or history. Search, ranking, seasonal, suggestion and forum topic tools accept `offset` for pagination. Updating `tags` or `comments` replaces the old value. MAL has no seasonal chart for manga, and its profile endpoint only exposes anime statistics — so there is no `mal_get_seasonal` or manga-statistics equivalent.

---

## How Authentication Works

The worker uses OAuth 2.0 with PKCE. You sign in on MAL's own site, so the worker never sees your password, and each session is tied to one MAL account. `ALLOWED_MAL_USER` decides which accounts may sign in.

```
1. MCP client connects → receives 401
2. Client discovers OAuth metadata at /.well-known/oauth-protected-resource
   and registers itself at /oauth/register
3. Client opens the login page at /oauth/authorize
4. User clicks "Sign in with MyAnimeList" → redirected to MAL
5. User logs in and approves on MAL's own page
6. Worker exchanges the code for MAL tokens, checks access,
   and stores the tokens in Cloudflare KV
7. Worker issues a signed session token to the MCP client
8. All subsequent requests use Authorization: Bearer <token>
9. MAL tokens are silently refreshed when they expire
```

Sessions are stored in Cloudflare KV and expire after 30 days, after which you sign in again.

---

## Local Development

```bash
cp .dev.vars.example .dev.vars   # fill it in, or run npm run setup

npm run type-check
npm test      # offline, uses a fake MAL API
npm run dev   # starts at http://localhost:8787
```

Test the OAuth flow manually:

```bash
# Health check (should show version 0.1.0)
curl http://localhost:8787/

# OAuth metadata discovery
curl http://localhost:8787/.well-known/oauth-authorization-server

# Start auth flow (open in browser)
open "http://localhost:8787/oauth/authorize?response_type=code&client_id=test&redirect_uri=http://localhost:9999/cb&state=abc&code_challenge=myverifier&code_challenge_method=plain"

# Exchange code for session token
curl -X POST http://localhost:8787/oauth/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code&code=<CODE>&code_verifier=myverifier&redirect_uri=http://localhost:9999/cb"

# Authenticated tool call
curl -X POST http://localhost:8787/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"mal_get_my_profile","arguments":{}}}'
```

---

## Architecture

```
src/index.ts    — Request routing, CORS, Env interface, session resolution
src/auth.ts     — OAuth 2.0 proxy (authorize, callback, token, revoke, refresh)
src/kv.ts       — Typed Cloudflare KV helpers (sessions, PKCE state, auth codes)
src/mcp.ts      — MCP/JSON-RPC protocol (initialize, tools/list, tools/call)
src/tools.ts    — Tool definitions + dispatch + response formatting
src/mal.ts      — MAL v2 API client (read + write, Bearer token support)
src/tenrai.ts   — Tenrai tools, request queue and cache (Durable Object)
src/history.ts  — List change backups and undo
src/version.ts  — Version constant
```

**OAuth endpoints:**

| Endpoint | Purpose |
|----------|---------|
| `GET /.well-known/oauth-authorization-server` | RFC 8414 metadata for MCP client auto-discovery |
| `GET /.well-known/oauth-protected-resource` | RFC 9728 metadata pointing to the authorization server |
| `POST /oauth/register` | RFC 7591 dynamic client registration |
| `GET /oauth/authorize` | Login page → redirects user to MAL |
| `GET /auth/callback` | MAL redirect target — exchanges code, stores session |
| `POST /oauth/token` | MCP client exchanges auth code for session token |
| `POST /oauth/revoke` | Invalidates a session |

**Transport:** Streamable HTTP (MCP spec 2025-03-26) — client POSTs JSON-RPC to `/mcp`, server responds with SSE.

---

## Notes

- **Free to run** — Cloudflare Workers + KV free tier is more than enough for personal use
- **Secrets never in source** — all credentials are Cloudflare secrets injected at runtime
- **Auto token refresh** — MAL access tokens are silently refreshed before they expire
- **CI** — type-check and tests run on every push via GitHub Actions

## Privacy

Your data stays in your own accounts. See [PRIVACY.md](PRIVACY.md).

## License

[Apache License 2.0](LICENSE), same as the original project. Original work © Leander Thormodsrud Andersen; modifications by [João Pedro Bezerra](https://github.com/jpbezerra).
