# MyAnimeList for Claude (Unofficial)

This plugin connects Claude to a MyAnimeList (MAL) MCP server that you already run, and teaches Claude to use it well: find anime and manga, keep your lists up to date, undo mistakes, and read reviews, news and the airing schedule.

## What you need

A running copy of the open source [mal-mcp-worker](https://github.com/jpbezerra/mal-mcp-worker) server in your own Cloudflare account. This plugin does not install, host or provide a server, and there is no default address.

When you enable the plugin, enter the full address of your server. Then sign in with your MyAnimeList account on MyAnimeList's own site.

## What it can do

The server has a fixed list of 31 tools. None of them runs code or commands, or passes free-form requests to another agent.

### Read only

| Tool | What it does |
|------|--------------|
| `mal_search_anime` | Search anime by keyword |
| `mal_get_anime` | Full details for one or more anime by ID |
| `mal_get_rankings` | Top anime by ranking type |
| `mal_get_seasonal` | Seasonal anime chart |
| `mal_get_suggestions` | Anime suggested for you, based on your list |
| `mal_get_user_list` | A public user's anime list with personal scores, start & completion dates |
| `mal_search_manga` | Search manga / light novels by keyword |
| `mal_get_manga` | Full details (authors, serialization) for one or more entries by ID |
| `mal_get_manga_rankings` | Top manga by ranking type (use `novels` for light novels) |
| `mal_get_user_manga_list` | A public user's manga list with personal scores, start & completion dates |
| `mal_get_forum_boards` | Forum categories, boards and subboards |
| `mal_search_forum_topics` | Search topics by text, board or user |
| `mal_get_forum_topic` | Posts in a topic |
| `mal_get_my_profile` | Your MAL profile and anime statistics |
| `mal_get_reviews` | Reviews of an anime or manga, or written by a user |
| `mal_get_recommendations` | Titles recommended for an anime or manga, or by a user |
| `mal_get_characters` | Characters of an anime or manga, with voice actors |
| `mal_get_character` | Search characters, or get one in full |
| `mal_get_person` | Search voice actors, staff and authors, or get one in full |
| `mal_get_staff` | Staff of an anime, filterable by position |
| `mal_get_studio` | Search studios, or get one with its most popular anime |
| `mal_get_news` | Latest news, by text or by title |
| `mal_get_episodes` | Episodes with air dates, scores and filler flags |
| `mal_get_videos` | Trailers, music videos and episode pages |
| `mal_get_schedule` | Airing schedule by day, in your time zone |
| `mal_list_changes` | Changes made through this server, with the state before each one |

### Change your list

These only affect the anime and manga lists of the account that signed in. The server saves the full entry before each change and refuses the change if it can't.

| Tool | What it does |
|------|--------------|
| `mal_undo_change` | Restore an entry to its state before a change |
| `mal_update_anime_status` | Update status, score, episodes watched, dates, rewatches, priority, tags, comments |
| `mal_delete_anime_from_list` | Remove an anime from your list |
| `mal_update_manga_status` | Update status, score, chapters/volumes read, dates, rereads, priority, tags, comments |
| `mal_delete_manga_from_list` | Remove a manga from your list |

It cannot post reviews or forum messages, send messages, edit your profile or favorites, or change another account.

## Your data

Claude talks only to your server. Your server uses the official MyAnimeList API with your sign-in, and [Tenrai](https://tenrai.org) for public data, without your sign-in. It keeps your MAL username, access tokens and change history in your own Cloudflare account. The author of this plugin receives nothing. See the [privacy page](https://github.com/jpbezerra/mal-mcp-worker/blob/main/PRIVACY.md).

## Credit

Based on the original work of [Leander Thormodsrud Andersen](https://github.com/Leander-Andersen/mal-mcp-worker). Not affiliated with MyAnimeList.
