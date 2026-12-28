# Installation

Everyone runs their own copy: your Cloudflare account, your MyAnimeList app, your tokens. The free tier is enough. It takes about five minutes.

## With a terminal

You need [Node.js](https://nodejs.org) 22.19 or newer and [Git](https://git-scm.com).

```bash
git clone https://github.com/jpbezerra/mal-mcp-worker.git
cd mal-mcp-worker
npm install
npm run setup
```

`npm run setup` signs you in to Cloudflare, deploys the server, shows exactly what to fill in on MyAnimeList, asks for the two values MAL gives you, and prints the URL to connect. You can run it again at any time.

## Without a terminal

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jpbezerra/mal-mcp-worker)

1. Create the app at [myanimelist.net/apiconfig/create](https://myanimelist.net/apiconfig/create). Choose the type **web**, write a description of at least 50 characters, and use `https://mal-mcp-worker.<your-subdomain>.workers.dev/auth/callback` as the redirect URL.
2. In the app list, click **Edit** to see the Client ID and Client Secret.
3. Click the button above and fill in the settings. For `SESSION_SECRET`, use a password generator with 64 characters.
4. When it finishes, compare the address of your server with the redirect URL in the MAL app and fix it if they differ.

## Connect

- **Claude (web, desktop, mobile):** add a custom connector with the URL `<your server>/mcp`, then sign in with MyAnimeList.
- **Claude Code:** `claude mcp add --scope user --transport http myanimelist <your server>/mcp`, then type `/mcp` and sign in.

To check that it works, ask: "show my MAL profile".

## Update

```bash
git pull && npm install && npm run deploy
```

Settings, sign-ins and the change history are kept.

## For AI agents

If you are installing this for someone:

1. Check `node --version` and `git --version`. If something is missing or too old, offer to install it.
2. Clone the repo into the user's home folder, unless they prefer another place, and run `npm install`.
3. Ask the user to open their own terminal and run `npm run setup` in that folder. It is interactive and asks for secrets, so don't run it yourself.
4. Help with any question it raises. When it finishes, ask only for the server URL and help connect it.
5. Confirm with a read-only tool such as `mal_get_my_profile`.

Never ask for the Client ID, the Client Secret or the contents of `.dev.vars` in the chat, and never read that file. Signing in, creating accounts and approving access are done by the user. Don't change the user's list to test.
