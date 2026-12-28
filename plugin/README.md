# MyAnimeList MCP setup

This plugin helps you set up your own private MyAnimeList (MAL) server and connect it to Claude. Once connected, Claude can search anime and manga, manage your lists with undo, read reviews and news, and show the airing schedule.

Install it in Claude Code:

```
/plugin install myanimelist-mcp --marketplace jpbezerra/mal-mcp-worker
```

Then just say: **"set up MyAnimeList"**. Claude checks what you have installed, downloads the project and guides you through one setup command.

You need a free Cloudflare account and a MyAnimeList account. The server runs in your own Cloudflare account, so your tokens stay with you. The plugin contains only instructions: it collects no data and never asks for secrets in the chat.

Source and documentation: [jpbezerra/mal-mcp-worker](https://github.com/jpbezerra/mal-mcp-worker), based on the original work of [Leander Thormodsrud Andersen](https://github.com/Leander-Andersen/mal-mcp-worker). Unofficial, not affiliated with MyAnimeList.
