# Privacy

This is an unofficial, open source project, not affiliated with MyAnimeList. Its author receives no data from the plugin or from the servers people deploy.

## The plugin

The `myanimelist-mcp` plugin contains instructions for Claude and connects to the server address you enter. Claude Code saves that address in your settings. The plugin sends nothing to its author.

## Your server

You deploy the server to your own Cloudflare account and control everything in it.

**Stored in your Cloudflare account**

- Your MAL username and access tokens, for up to 30 days after they were last renewed.
- A backup of each list entry before it is changed (status, score, progress, dates, tags and comments), kept until you delete it.
- Public data from Tenrai, cached for up to about a day.
- The settings you entered during setup, as Cloudflare secrets.

**Sent to other services**

- **MyAnimeList:** your requests, with your access token and the contact email you chose.
- **Tenrai** (public MyAnimeList data): only what is looked up, such as title IDs, search text or a username you ask about. Never your token or email.
- **Your AI client**, such as Claude: the results of the tools it calls.

Each service handles data under its own privacy policy. Your MAL password is typed only on MyAnimeList's site.

## Deleting your data

Disconnecting the connector stops its use. To delete everything, remove the Worker and the KV namespace in your Cloudflare dashboard, and the app in your MyAnimeList API settings.

## Questions

Open an [issue](https://github.com/jpbezerra/mal-mcp-worker/issues). Don't include personal data or secrets.
