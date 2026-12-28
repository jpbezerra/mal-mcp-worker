# Installation

Everyone runs their own copy: your Cloudflare account, your MyAnimeList app, your tokens. The free tier is enough.

## Rules for AI agents

If you are an agent installing this for someone, follow the steps in order and run the commands yourself, except where a step says **User**.

- Never ask for secrets in the chat, and never print or read `.dev.vars` once the user has filled it in.
- Creating accounts, signing in and approving access are always done by the user.
- Don't change the user's MAL list to test the installation. Use read-only tools.

## Steps

### 1. Check the tools

```bash
node --version   # 22 or newer
git --version
```

If something is missing, tell the user and offer to install it. Wrangler, the Cloudflare CLI, comes with `npm install`, so nothing has to be installed globally.

### 2. Get the code

```bash
git clone https://github.com/jpbezerra/mal-mcp-worker.git
cd mal-mcp-worker
npm install
```

### 3. Sign in to Cloudflare

```bash
npx wrangler whoami
```

If it says you are not authenticated, **User:** create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) if needed, run `npx wrangler login` and approve it in the browser.

### 4. Create the settings file

Ask the user for their MAL username (the only account that will be able to sign in) and which contact email to use (sent to MAL with each request). The user can also run this command themselves.

```bash
npm run init -- <mal-username> <contact-email>
```

This creates `.dev.vars`, which git ignores, with a random session secret.

### 5. Deploy

Check that the account doesn't already have an unrelated Worker with this name:

```bash
npx wrangler deployments list
```

"This Worker does not exist" is the expected answer. If there is an unrelated one, change `name` in `wrangler.toml` first. Then:

```bash
npm run deploy
```

Note the `https://….workers.dev` URL it prints. Nobody can sign in yet.

### 6. Create the MyAnimeList app

**User:**

1. Open [myanimelist.net/apiconfig](https://myanimelist.net/apiconfig) and click **Create ID**.
2. Choose the app type **web** and set the redirect URL to `<worker URL>/auth/callback`.
3. Fill in the other required fields. The description needs at least 50 characters. For **App Logo URL** you can use `<worker URL>/logo.png`.
4. Submit, go back to the list and click **Edit** on the app to see its Client ID and Client Secret.
5. Open `.dev.vars` in an editor, fill in `MAL_CLIENT_ID` and `MAL_CLIENT_SECRET`, and save.

### 7. Upload the settings

```bash
npx wrangler secret bulk .dev.vars
npx wrangler secret list   # names only: should list 5
```

### 8. Check it

```bash
curl <worker URL>/                    # "status":"ok"
curl -i -X POST <worker URL>/mcp      # 401, because you are not signed in
```

On a new Cloudflare account, HTTPS can take a few minutes to start working.

### 9. Connect

- **Claude (web, desktop, mobile):** add a custom connector with the URL `<worker URL>/mcp`.
- **Claude Code:** `claude mcp add --transport http myanimelist <worker URL>/mcp`, then sign in from `/mcp`.

**User:** sign in with MyAnimeList when asked. To confirm it works, call `mal_get_my_profile`.

## Without a terminal

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jpbezerra/mal-mcp-worker)

The button copies this repo to your GitHub account, creates the storage and asks for the settings.

1. Create the MAL app as in step 6. You don't have the URL yet, so use `https://mal-mcp-worker.<your-subdomain>.workers.dev/auth/callback`.
2. Click the button and fill in the settings. `SESSION_SECRET` must be a long random value: use a password generator, 64 characters.
3. When it finishes, compare the Worker URL with the redirect URL in the MAL app and fix it if they differ.
4. Connect as in step 9.

## Update

```bash
git pull && npm install && npm run deploy
```

Settings and sign-ins are kept.
