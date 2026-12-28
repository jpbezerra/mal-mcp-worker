// Runs the bundled worker against a fake KV and a fake MAL API. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker, { Tenrai } from "../dist/index.js";

const BASE = "https://worker.test";
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(43);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

let calls = [];
let malUser = "Owner";
let malReply = {};
let tenraiReply = () => Response.json({ data: [] });

// Fake MAL list: "anime/1" -> entry, or undefined when the title is not on the list.
let list = {};
const blank = (kind) => ({
  status: kind === "anime" ? "watching" : "reading", score: 0, priority: 0, tags: [], comments: "",
  ...(kind === "anime"
    ? { num_episodes_watched: 0, is_rewatching: false, num_times_rewatched: 0, rewatch_value: 0 }
    : { num_volumes_read: 0, num_chapters_read: 0, is_rereading: false, num_times_reread: 0, reread_value: 0 }),
});

function patchEntry(kind, key, body) {
  const entry = { ...(list[key] ?? blank(kind)) };
  for (const [k, v] of body) {
    const field = k === "num_watched_episodes" ? "num_episodes_watched" : k;
    if (field === "tags") entry.tags = v ? v.split(",") : [];
    else if (field.endsWith("_date")) v ? (entry[field] = v) : delete entry[field];
    else entry[field] = typeof blank(kind)[field] === "number" ? Number(v) : typeof blank(kind)[field] === "boolean" ? v === "true" : v;
  }
  return (list[key] = entry);
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  calls.push({ url, method: init.method ?? "GET", headers: init.headers, body: init.body });
  if (url.pathname === "/v1/oauth2/token") {
    return Response.json({ access_token: "mal-at", refresh_token: "mal-rt", expires_in: 3600 });
  }
  if (url.pathname === "/v2/users/@me") return Response.json({ id: 1, name: malUser });
  if (url.hostname === "api.tenrai.org") return tenraiReply(url);
  const [, kind, id, rest] = url.pathname.match(/^\/v2\/(anime|manga)\/(\d+)(\/my_list_status)?$/) ?? [];
  if (kind && (rest || url.searchParams.get("fields")?.startsWith("my_list_status{"))) {
    const key = `${kind}/${id}`;
    if (init.method === "PATCH") return Response.json(patchEntry(kind, key, init.body));
    if (init.method === "DELETE") return delete list[key], Response.json([]);
    return Response.json({ id: Number(id), title: `Title ${id}`, ...(list[key] && { my_list_status: list[key] }) });
  }
  return Response.json(malReply);
};

function newTenrai() {
  const store = new Map();
  const object = new Tenrai({
    storage: {
      get: async (k) => store.get(k),
      put: async (k, v) => void store.set(k, v),
      getAlarm: async () => 1,
    },
  });
  return { idFromName: () => "id", get: () => ({ fetch: (url) => object.fetch(new Request(url)) }) };
}

function newEnv(overrides) {
  const store = new Map();
  return {
    MAL_CLIENT_ID: "id",
    MAL_CLIENT_SECRET: "secret",
    SESSION_SECRET: "test-session-secret",
    ALLOWED_MAL_USER: "owner",
    CONTACT_EMAIL: "me@example.com",
    MAL_KV: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => void store.set(k, v),
      delete: async (k) => void store.delete(k),
      list: async ({ prefix, limit }) => ({
        keys: [...store.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((name) => ({ name })),
        list_complete: true,
      }),
    },
    TENRAI: newTenrai(),
    ...overrides,
  };
}

const get = (env, path) => worker.fetch(new Request(BASE + path), env);
const authorizePath = (redirect, type = "code") =>
  "/oauth/authorize?" +
  new URLSearchParams({
    response_type: type,
    redirect_uri: redirect,
    state: "client-state",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
  });

async function callback(env) {
  const page = await (await get(env, authorizePath(CLAUDE))).text();
  const state = page.match(/state=([0-9a-f-]{36})/)[1];
  return get(env, `/auth/callback?code=mal-code&state=${state}`);
}

async function login(env) {
  const res = await callback(env);
  assert.equal(res.status, 302);
  const target = new URL(res.headers.get("location"));
  assert.equal(target.origin + target.pathname, CLAUDE);
  assert.equal(target.searchParams.get("state"), "client-state");
  const token = await worker.fetch(
    new Request(BASE + "/oauth/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: target.searchParams.get("code"),
        code_verifier: VERIFIER,
        redirect_uri: CLAUDE,
      }),
    }),
    env
  );
  return (await token.json()).access_token;
}

function mcp(env, token, method, params) {
  return worker.fetch(
    new Request(BASE + "/mcp", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    env
  );
}

async function tool(env, token, name, args, reply = {}) {
  malReply = reply;
  calls = [];
  const res = await mcp(env, token, "tools/call", { name, arguments: args });
  const { result } = JSON.parse((await res.text()).split("data: ")[1]);
  return { text: result.content[0].text, isError: result.isError };
}

test("redirect_uri allowlist", async () => {
  const env = newEnv();
  for (const ok of [
    CLAUDE,
    "https://claude.com/api/mcp/auth_callback",
    "http://localhost:3118/callback",
    "http://127.0.0.1:9999/cb",
  ]) {
    assert.equal((await get(env, authorizePath(ok))).status, 200, ok);
  }
  for (const bad of [
    "https://evil.com/cb",
    "https://claude.ai/api/mcp/auth_callback/x",
    "https://claude.ai.evil.com/api/mcp/auth_callback",
    "http://localhost@evil.com/cb",
    "http://localhost.evil.com/cb",
    "javascript:alert(1)",
    "nonsense",
  ]) {
    assert.equal((await get(env, authorizePath(bad))).status, 400, bad);
    // The error branch must not become an open redirect either.
    assert.equal((await get(env, authorizePath(bad, "token"))).status, 400, bad);
  }
});

test("dynamic client registration", async () => {
  const register = (body) =>
    worker.fetch(new Request(BASE + "/oauth/register", { method: "POST", body }), newEnv());
  const ok = await register(JSON.stringify({ client_name: "Claude", redirect_uris: [CLAUDE] }));
  assert.equal(ok.status, 201);
  assert.ok((await ok.json()).client_id);
  for (const bad of ["{", "null", "{}", '{"redirect_uris":[]}', `{"redirect_uris":["${CLAUDE}","https://evil.com"]}`]) {
    assert.equal((await register(bad)).status, 400, bad);
  }
});

test("discovery metadata", async () => {
  const env = newEnv();
  for (const suffix of ["", "/mcp"]) {
    const meta = await (await get(env, "/.well-known/oauth-protected-resource" + suffix)).json();
    assert.deepEqual([meta.resource, meta.authorization_servers], [BASE + "/mcp", [BASE]]);
  }
  const as = await (await get(env, "/.well-known/oauth-authorization-server")).json();
  assert.equal(as.registration_endpoint, BASE + "/oauth/register");
  const denied = await mcp(env, null, "tools/list");
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("www-authenticate"), /oauth-protected-resource"/);
});

test('"*" lets anyone in, each with their own MAL session', async () => {
  const env = newEnv({ ALLOWED_MAL_USER: "*" });
  malUser = "Stranger";
  const stranger = await login(env);
  malUser = "Owner";
  const owner = await login(env);
  assert.notEqual(stranger, owner);
  assert.equal((await mcp(env, stranger, "tools/list")).status, 200);
  assert.equal((await mcp(env, stranger + "x", "tools/list")).status, 401);
});

test("only ALLOWED_MAL_USER can sign in", async () => {
  malUser = "Stranger";
  assert.equal((await callback(newEnv())).status, 403);
  malUser = "Owner";
  assert.equal((await callback(newEnv({ ALLOWED_MAL_USER: undefined }))).status, 403);
  assert.equal((await callback(newEnv({ ALLOWED_MAL_USER: " " }))).status, 403);

  const env = newEnv();
  const token = await login(env);
  assert.equal((await mcp(env, token, "tools/list")).status, 200);
  env.ALLOWED_MAL_USER = "someone-else";
  assert.equal((await mcp(env, token, "tools/list")).status, 401);
});

test("tool annotations", async () => {
  const env = newEnv();
  const res = await mcp(env, await login(env), "tools/list");
  const { tools } = JSON.parse((await res.text()).split("data: ")[1]).result;
  assert.equal(tools.length, 31);
  assert.equal(new Set(tools.map((t) => t.name)).size, 31);
  for (const { name, annotations } of tools) {
    assert.equal(annotations.readOnlyHint, !/^mal_(update|delete|undo)_/.test(name), name);
    assert.equal(annotations.destructiveHint === true, /^mal_(delete|undo)_/.test(name), name);
  }
});

test("list updates send every field and reject bad input", async () => {
  const env = newEnv();
  const token = await login(env);

  const anime = {
    is_rewatching: false, num_times_rewatched: 2, rewatch_value: 5, priority: 0, tags: "", comments: "a & b",
  };
  const res = await tool(env, token, "mal_update_anime_status", { anime_id: 1, ...anime, tags: "x" });
  anime.tags = "x";
  assert.deepEqual(calls.map((c) => c.method), ["GET", "PATCH"]);
  assert.equal(calls[1].url.pathname, "/v2/anime/1/my_list_status");
  assert.equal(calls[1].headers.From, "me@example.com");
  assert.deepEqual(
    Object.fromEntries(calls[1].body),
    Object.fromEntries(Object.entries(anime).map(([k, v]) => [k, String(v)]))
  );
  assert.match(res.text, /Tags: x/);

  const manga = { is_rereading: true, num_times_reread: 1, reread_value: 3, priority: 2, tags: "a,b", comments: "c" };
  await tool(env, token, "mal_update_manga_status", { manga_id: 2, ...manga });
  assert.equal(calls[1].url.pathname, "/v2/manga/2/my_list_status");
  assert.deepEqual(Object.keys(manga).filter((k) => !calls[1].body.has(k)), []);

  for (const [name, args] of [
    ["mal_update_anime_status", { anime_id: 1 }],
    ["mal_update_anime_status", { anime_id: 1, priority: 3 }],
    ["mal_update_anime_status", { anime_id: 1, status: "reading" }],
    ["mal_update_anime_status", { anime_id: 1, is_rewatching: "yes" }],
    ["mal_delete_anime_from_list", { anime_id: "1/../2" }],
    ["mal_delete_manga_from_list", {}],
  ]) {
    assert.equal((await tool(env, token, name, args)).isError, true, name + JSON.stringify(args));
    assert.equal(calls.length, 0, "must not reach MAL");
  }
});

test("pagination, suggestions and forum", async () => {
  const env = newEnv();
  const token = await login(env);
  const page = { data: [{ node: { id: 1, title: "T" } }], paging: { next: "https://api.myanimelist.net/v2/x?offset=30" } };
  for (const [name, args, path] of [
    ["mal_search_anime", { query: "q" }, "/v2/anime"],
    ["mal_search_manga", { query: "q" }, "/v2/manga"],
    ["mal_get_rankings", {}, "/v2/anime/ranking"],
    ["mal_get_manga_rankings", {}, "/v2/manga/ranking"],
    ["mal_get_seasonal", { year: 2025, season: "fall" }, "/v2/anime/season/2025/fall"],
    ["mal_get_suggestions", {}, "/v2/anime/suggestions"],
  ]) {
    const { text } = await tool(env, token, name, { ...args, offset: 20 }, page);
    assert.equal(calls[0].url.pathname, path);
    assert.equal(calls[0].url.searchParams.get("offset"), "20", name);
    assert.equal(calls[0].url.searchParams.get("limit"), "10", name);
    assert.match(text, /offset=30/, name);
  }

  const boards = { categories: [{ title: "MAL", boards: [{ id: 5, title: "News", subboards: [{ id: 7, title: "Sub" }] }] }] };
  assert.match((await tool(env, token, "mal_get_forum_boards", {}, boards)).text, /News \(board ID: 5\)[^]*subboard ID: 7/);

  await tool(env, token, "mal_search_forum_topics", { query: "abc", board_id: 5 }, { data: [] });
  assert.equal(calls[0].url.searchParams.get("q"), "abc");
  assert.equal(calls[0].url.searchParams.get("board_id"), "5");
  assert.equal((await tool(env, token, "mal_search_forum_topics", {})).isError, true);

  const topic = { data: { title: "Hi", posts: [{ number: 1, created_by: { name: "u" }, body: "text" }] } };
  assert.match((await tool(env, token, "mal_get_forum_topic", { topic_id: 9 }, topic)).text, /Topic: Hi[^]*#1 u[^]*text/);
  assert.equal(calls[0].url.pathname, "/v2/forum/topic/9");
});

const FULL = {
  "anime/1": {
    status: "completed", score: 9, num_episodes_watched: 12, is_rewatching: true, num_times_rewatched: 2, rewatch_value: 4,
    priority: 2, tags: ["a", "b c"], comments: "note & more", start_date: "2025-01-02", finish_date: "2025-02-03",
  },
  "manga/2": {
    status: "reading", score: 7, num_volumes_read: 3, num_chapters_read: 20, is_rereading: false, num_times_reread: 1,
    reread_value: 2, priority: 1, tags: ["x"], comments: "manga note",
  },
};
const changeId = (text) => text.match(/\d{13}-[0-9a-f]{8}/)[0];

test("undo restores the whole entry after updates and deletes", async () => {
  const env = newEnv();
  const token = await login(env);
  list = structuredClone(FULL);

  const edit = { status: "dropped", score: 1, tags: "", comments: "", priority: 0, num_watched_episodes: 1, start_date: "2026-01-01" };
  let res = await tool(env, token, "mal_update_anime_status", { anime_id: 1, ...edit });
  assert.equal(list["anime/1"].comments, "");
  res = await tool(env, token, "mal_undo_change", { change_id: changeId(res.text) });
  assert.match(res.text, /Restored and verified/);
  assert.deepEqual(list, FULL);

  // The undo itself can be undone.
  await tool(env, token, "mal_undo_change", { change_id: res.text.match(/use change (\S+)\./)[1] });
  assert.equal(list["anime/1"].status, "dropped");
  list = structuredClone(FULL);

  for (const [kind, id] of [["anime", 1], ["manga", 2]]) {
    res = await tool(env, token, `mal_delete_${kind}_from_list`, { [`${kind}_id`]: id });
    assert.equal(list[`${kind}/${id}`], undefined);
    await tool(env, token, "mal_undo_change", { change_id: changeId(res.text) });
    assert.deepEqual(list[`${kind}/${id}`], FULL[`${kind}/${id}`]);
  }

  // Dates set by the change are cleared, and a title that was new is removed.
  res = await tool(env, token, "mal_update_manga_status", { manga_id: 2, start_date: "2026-01-01" });
  await tool(env, token, "mal_undo_change", { change_id: changeId(res.text) });
  res = await tool(env, token, "mal_update_anime_status", { anime_id: 5, status: "plan_to_watch" });
  await tool(env, token, "mal_undo_change", { change_id: changeId(res.text) });
  assert.deepEqual(list, FULL);

  const { text } = await tool(env, token, "mal_list_changes", { limit: 25 });
  assert.equal(text.match(/Change ID/g).length, 11);
  assert.match(text, /tags: a,b c, comments: note & more/);
});

test("no backup, no change", async () => {
  const env = newEnv();
  const token = await login(env);
  const attempts = [
    ["mal_update_anime_status", { anime_id: 1, score: 1 }],
    ["mal_delete_anime_from_list", { anime_id: 1 }],
  ];
  const refused = async () => {
    for (const [name, args] of attempts) {
      const res = await tool(env, token, name, args);
      assert.equal(res.isError, true);
      assert.match(res.text, /Nothing was changed/);
      assert.deepEqual(calls.map((c) => c.method), ["GET"]);
    }
  };

  list = structuredClone(FULL);
  const { put } = env.MAL_KV;
  env.MAL_KV.put = async () => { throw new Error("KV is down"); };
  await refused();
  env.MAL_KV.put = put;
  assert.deepEqual(list, FULL);

  delete list["anime/1"].comments; // MAL answered without a field
  await refused();
  list = {};
  assert.match((await tool(env, token, "mal_delete_anime_from_list", { anime_id: 1 })).text, /not on your list/);
});

test("history is private to each MAL user", async () => {
  const env = newEnv({ ALLOWED_MAL_USER: "*" });
  list = structuredClone(FULL);
  malUser = "Owner";
  const owner = await login(env);
  const { text } = await tool(env, owner, "mal_update_anime_status", { anime_id: 1, score: 3 });
  malUser = "Own";
  const other = await login(env);
  malUser = "Owner";
  assert.match((await tool(env, other, "mal_list_changes", {})).text, /No changes/);
  assert.equal((await tool(env, other, "mal_undo_change", { change_id: changeId(text) })).isError, true);
});

test("Tenrai: no credentials, cached, rate limited, errors reported", async () => {
  const env = newEnv();
  const token = await login(env);
  tenraiReply = () => Response.json({ data: [{ mal_id: 1, title: "Ep", aired: "2020-01-02T00:00:00+00:00" }], pagination: { has_next_page: true } });

  const first = await tool(env, token, "mal_get_episodes", { id: 1 });
  assert.match(first.text, /1\. Ep \| 2020-01-02[^]*page=2/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.href, "https://api.tenrai.org/v1/anime/1/episodes?page=1");
  assert.deepEqual(Object.keys(calls[0].headers).sort(), ["Accept", "User-Agent"]);
  await tool(env, token, "mal_get_episodes", { id: 1 });
  assert.equal(calls.length, 0, "second call comes from the cache");

  const times = [];
  tenraiReply = () => (times.push(Date.now()), Response.json({ data: [] }));
  await Promise.all([2, 3, 4, 5, 6].map((id) => mcp(env, token, "tools/call", { name: "mal_get_episodes", arguments: { id } })));
  assert.equal(times.length, 5);
  assert.ok(times[4] - times[0] >= 990, `5th request came after ${times[4] - times[0]}ms`);

  tenraiReply = () => new Response("slow down", { status: 429, headers: { "Retry-After": "60" } });
  assert.match((await tool(env, token, "mal_get_episodes", { id: 7 })).text, /Tenrai error 429/);
  const blocked = await tool(env, token, "mal_get_episodes", { id: 8 });
  assert.match(blocked.text, /Try again in/);
  assert.equal(calls.length, 0, "waits out Retry-After");
});
