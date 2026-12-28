---
name: setup
description: Set up, connect, update or fix the user's own MyAnimeList (MAL) MCP server. Use when the user wants to connect MyAnimeList or MAL to Claude, install a MyAnimeList MCP, or manage their anime or manga list and no MyAnimeList tools are available.
---

# Set up MyAnimeList

Get the user from nothing to a working MyAnimeList connector with as little effort as possible. Speak the user's language, avoid jargon, and give one step at a time.

If tools such as `mal_get_my_profile` are already available, it is installed: use them instead, unless the user wants to update or fix it.

## Rules

- Never ask for the Client ID, the Client Secret or any password in the chat. If the user pastes one, tell them to reset it on MyAnimeList.
- Never read or print the `.dev.vars` file.
- Creating accounts, signing in and approving access are done by the user.
- Don't change the user's list to test the installation.

## With a terminal

This is the simplest way when the user has a computer at hand.

1. Say what will happen: about five minutes, free, needs a Cloudflare account and a MyAnimeList account.
2. Check that Node.js (22.19 or newer) and Git are installed. If one is missing or too old, point to https://nodejs.org or https://git-scm.com and help with the installation.
3. Send the user to "With a terminal" in the [installation guide](https://github.com/jpbezerra/mal-mcp-worker/blob/main/INSTALL.md#with-a-terminal) and ask them to paste its commands into their own terminal. Don't run them yourself: the user should see what gets installed, and the setup asks for secrets that must not reach the chat.
4. Explain what they will see: the Cloudflare sign-in opens in the browser, the server is deployed, and the setup shows what to fill in on MyAnimeList and asks for the two values MAL provides. Pasted values stay hidden, which is normal.
5. When it finishes, it prints a URL ending in `/mcp`. Ask for that URL and go to **Connect**.

## Without a terminal

Guide the user through "Without a terminal" in the [installation guide](https://github.com/jpbezerra/mal-mcp-worker/blob/main/INSTALL.md#without-a-terminal), one step at a time. It uses a Deploy to Cloudflare button and works entirely in the browser.

## Connect

- **Claude website or app:** in the connector settings, add a custom connector with the URL, leave the other fields as they are, then connect and sign in with MyAnimeList.
- **Claude Code:** `claude mcp add --scope user --transport http myanimelist <URL>`, then the user types `/mcp` and signs in.

Confirm by calling `mal_get_my_profile` in a new conversation, then suggest one or two things to try, such as "what airs today?" or "what should I watch from my plan to watch list?".

## Common problems

- **The address doesn't open:** a new Cloudflare address can take a few minutes. Wait and try again.
- **"This MAL account is not allowed":** the username given in the setup differs from the account that signed in. Run the setup again; Enter keeps the other values.
- **MyAnimeList shows an error before sign-in:** the redirect URL in the MAL app must be exactly `<server>/auth/callback`, with no slash at the end.
- **"MAL token exchange failed":** the Client ID or Client Secret is wrong. Run the setup again.
- **Update to a new version:** follow "Update" in the [installation guide](https://github.com/jpbezerra/mal-mcp-worker/blob/main/INSTALL.md#update).
