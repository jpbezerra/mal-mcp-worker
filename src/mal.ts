// Modified from Leander-Andersen/mal-mcp-worker (Apache-2.0); see CHANGELOG.md.

const MAL_BASE = "https://api.myanimelist.net/v2";

const LIST_FIELDS =
  "id,title,synopsis,mean,num_episodes,status,media_type,main_picture";

// Leaner field set for user list — omits synopsis to keep page payloads
// small and avoid MAL silently truncating results on large lists.
const USER_LIST_FIELDS =
  "id,title,mean,num_episodes,status,media_type,main_picture";

const ANIME_STATUS_FIELDS =
  "status,score,num_episodes_watched,start_date,finish_date,is_rewatching,num_times_rewatched,rewatch_value,priority,tags,comments";

const MANGA_STATUS_FIELDS =
  "status,score,num_volumes_read,num_chapters_read,start_date,finish_date,is_rereading,num_times_reread,reread_value,priority,tags,comments";

const DETAIL_FIELDS = [
  "id",
  "title",
  "alternative_titles",
  "synopsis",
  "mean",
  "rank",
  "popularity",
  "num_episodes",
  "status",
  "media_type",
  "genres",
  "studios",
  "main_picture",
  "source",
  "rating",
  "broadcast",
  `my_list_status{${ANIME_STATUS_FIELDS}}`,
].join(",");

const MANGA_LIST_FIELDS =
  "id,title,synopsis,mean,num_volumes,num_chapters,status,media_type,main_picture";

// Leaner field set for user list — omits synopsis to keep page payloads
// small and avoid MAL silently truncating results on large lists.
const MANGA_USER_LIST_FIELDS =
  "id,title,mean,num_volumes,num_chapters,status,media_type,main_picture";

const MANGA_DETAIL_FIELDS = [
  "id",
  "title",
  "alternative_titles",
  "synopsis",
  "mean",
  "rank",
  "popularity",
  "num_volumes",
  "num_chapters",
  "status",
  "media_type",
  "genres",
  "authors{first_name,last_name}",
  "main_picture",
  "source",
  "serialization",
  `my_list_status{${MANGA_STATUS_FIELDS}}`,
].join(",");

const VALID_RANKING_TYPES = new Set([
  "all",
  "airing",
  "upcoming",
  "tv",
  "ova",
  "movie",
  "special",
  "bypopularity",
  "favorite",
]);

const VALID_SEASONS = new Set(["winter", "spring", "summer", "fall"]);

const VALID_STATUSES = new Set([
  "watching",
  "completed",
  "on_hold",
  "dropped",
  "plan_to_watch",
]);

const VALID_MANGA_RANKING_TYPES = new Set([
  "all",
  "manga",
  "novels",
  "oneshots",
  "doujin",
  "manhwa",
  "manhua",
  "bypopularity",
  "favorite",
]);

const VALID_MANGA_STATUSES = new Set([
  "reading",
  "completed",
  "on_hold",
  "dropped",
  "plan_to_read",
]);

export interface MalAnime {
  id: number;
  title: string;
  synopsis?: string;
  mean?: number;
  num_episodes?: number;
  status?: string;
  media_type?: string;
  genres?: Array<{ id: number; name: string }>;
  studios?: Array<{ id: number; name: string }>;
  main_picture?: { medium: string; large: string };
  alternative_titles?: { en?: string; ja?: string; synonyms?: string[] };
  rank?: number;
  popularity?: number;
  source?: string;
  rating?: string;
  broadcast?: { day_of_week?: string; start_time?: string };
  my_list_status?: ListStatus;
}

export interface ListStatus {
  status?: string;
  score?: number;
  num_episodes_watched?: number;
  start_date?: string;
  finish_date?: string;
  is_rewatching?: boolean;
  num_times_rewatched?: number;
  rewatch_value?: number;
  priority?: number;
  tags?: string[];
  comments?: string;
}

export type MediaKind = "anime" | "manga";

// A list entry with everything needed to restore it.
export type FullListStatus = ListStatus &
  MangaListStatus & { tags: string[]; comments: string; updated_at?: string };

export interface ListEntry {
  title: string;
  status: FullListStatus | null; // null: not on the list
}

export interface MalListResponse {
  data: Array<{ node: MalAnime; list_status?: ListStatus }>;
  paging?: { next?: string };
}

export interface MalUserProfile {
  id: number;
  name: string;
  anime_statistics?: {
    num_items_watching?: number;
    num_items_completed?: number;
    num_items_on_hold?: number;
    num_items_dropped?: number;
    num_items_plan_to_watch?: number;
    num_items?: number;
    num_days_watched?: number;
    mean_score?: number;
  };
}

export interface MalManga {
  id: number;
  title: string;
  synopsis?: string;
  mean?: number;
  num_volumes?: number;
  num_chapters?: number;
  status?: string;
  media_type?: string;
  genres?: Array<{ id: number; name: string }>;
  authors?: Array<{
    node: { id?: number; first_name?: string; last_name?: string };
    role?: string;
  }>;
  main_picture?: { medium: string; large: string };
  alternative_titles?: { en?: string; ja?: string; synonyms?: string[] };
  rank?: number;
  popularity?: number;
  source?: string;
  serialization?: Array<{ node: { id?: number; name: string } }>;
  my_list_status?: MangaListStatus;
}

export interface MangaListStatus {
  status?: string;
  score?: number;
  num_volumes_read?: number;
  num_chapters_read?: number;
  start_date?: string;
  finish_date?: string;
  is_rereading?: boolean;
  num_times_reread?: number;
  reread_value?: number;
  priority?: number;
  tags?: string[];
  comments?: string;
}

export interface MangaListResponse {
  data: Array<{ node: MalManga; list_status?: MangaListStatus }>;
  paging?: { next?: string };
}

export interface ForumBoards {
  categories: Array<{
    title: string;
    boards: Array<{
      id: number;
      title: string;
      description?: string;
      subboards?: Array<{ id: number; title: string }>;
    }>;
  }>;
}

export interface ForumTopics {
  data: Array<{
    id: number;
    title: string;
    created_at?: string;
    created_by?: { name: string };
    number_of_posts?: number;
    last_post_created_at?: string;
    is_locked?: boolean;
  }>;
  paging?: { next?: string };
}

export interface ForumTopicDetail {
  data: {
    title: string;
    posts: Array<{
      number: number;
      created_at?: string;
      created_by?: { name: string };
      body?: string;
    }>;
  };
  paging?: { next?: string };
}

function pageParams(limit: number, offset: number): { limit: string; offset: string } {
  return {
    limit: String(Math.min(Math.max(1, limit), 100)),
    offset: String(Math.max(0, offset)),
  };
}

export class MalClient {
  constructor(
    private readonly clientId: string,
    // Sent as `From` so MAL can reach the operator if traffic looks like abuse.
    private readonly contactEmail: string,
    private readonly accessToken?: string
  ) {}

  private async fetchUrl(url: string): Promise<unknown> {
    const headers: Record<string, string> = this.accessToken
      ? { Authorization: `Bearer ${this.accessToken}`, From: this.contactEmail }
      : { "X-MAL-Client-ID": this.clientId, From: this.contactEmail };

    const response = await fetch(url, { headers });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      if (response.status === 401) {
        throw new Error(
          this.accessToken
            ? `MAL API authentication failed (401). Your session may have expired.`
            : `MAL API authentication failed (401). Check your MAL_CLIENT_ID.`
        );
      }
      if (response.status === 404) {
        throw new Error(`Not found (404): ${url}`);
      }
      throw new Error(
        `MAL API error ${response.status}: ${body || response.statusText}`
      );
    }

    return response.json();
  }

  private async mutate(method: string, url: string, body?: URLSearchParams): Promise<unknown> {
    if (!this.accessToken) {
      throw new Error("This operation requires authentication. Please connect your MAL account.");
    }
    const init: RequestInit = {
      method,
      headers: { Authorization: `Bearer ${this.accessToken}`, From: this.contactEmail },
    };
    if (body) {
      (init.headers as Record<string, string>)["Content-Type"] = "application/x-www-form-urlencoded";
      init.body = body;
    }
    const response = await fetch(url, init);
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`MAL API error ${response.status}: ${text || response.statusText}`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  private async request(
    path: string,
    params: Record<string, string>
  ): Promise<unknown> {
    const url = new URL(`${MAL_BASE}${path}`);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return this.fetchUrl(url.toString());
  }

  async searchAnime(query: string, limit = 10, offset = 0): Promise<MalListResponse> {
    return this.request("/anime", {
      q: query,
      ...pageParams(limit, offset),
      fields: LIST_FIELDS,
      nsfw: "true",
    }) as Promise<MalListResponse>;
  }

  async getAnime(id: number): Promise<MalAnime> {
    return this.request(`/anime/${id}`, {
      fields: DETAIL_FIELDS,
    }) as Promise<MalAnime>;
  }

  // Fetches multiple anime in parallel, batched to avoid hammering the API.
  // Returns results in the same order as the input ids.
  async getAnimeBatch(ids: number[], concurrency = 5): Promise<MalAnime[]> {
    const results: MalAnime[] = [];
    for (let i = 0; i < ids.length; i += concurrency) {
      const chunk = ids.slice(i, i + concurrency);
      const batch = await Promise.all(chunk.map((id) => this.getAnime(id)));
      results.push(...batch);
    }
    return results;
  }

  async getRankings(rankingType = "all", limit = 10, offset = 0): Promise<MalListResponse> {
    if (!VALID_RANKING_TYPES.has(rankingType)) {
      throw new Error(
        `Invalid ranking_type "${rankingType}". Valid values: ${[...VALID_RANKING_TYPES].join(", ")}`
      );
    }
    return this.request("/anime/ranking", {
      ranking_type: rankingType,
      ...pageParams(limit, offset),
      fields: LIST_FIELDS,
      nsfw: "true",
    }) as Promise<MalListResponse>;
  }

  async getSeasonal(
    year: number,
    season: string,
    limit = 10,
    offset = 0
  ): Promise<MalListResponse> {
    if (!VALID_SEASONS.has(season)) {
      throw new Error(
        `Invalid season "${season}". Valid values: ${[...VALID_SEASONS].join(", ")}`
      );
    }
    return this.request(`/anime/season/${year}/${season}`, {
      ...pageParams(limit, offset),
      fields: LIST_FIELDS,
      sort: "anime_score",
      nsfw: "true",
    }) as Promise<MalListResponse>;
  }

  async getUserList(
    username: string,
    status?: string,
    limit = 100,
    fetchAll = false
  ): Promise<MalListResponse> {
    if (status !== undefined && !VALID_STATUSES.has(status)) {
      throw new Error(
        `Invalid status "${status}". Valid values: ${[...VALID_STATUSES].join(", ")}`
      );
    }

    const fields = `${USER_LIST_FIELDS},list_status{${ANIME_STATUS_FIELDS}}`;
    const path = `/users/${encodeURIComponent(username)}/animelist`;

    if (!fetchAll) {
      const params: Record<string, string> = {
        limit: String(Math.min(Math.max(1, limit), 100)),
        fields,
        nsfw: "true",
      };
      if (status !== undefined) params.status = status;
      return this.request(path, params) as Promise<MalListResponse>;
    }

    // Paginate by following MAL's own paging.next URLs directly rather than
    // manually incrementing offset. MAL may use internal cursors, so trusting
    // their next-page URL is more reliable than building our own.
    const allItems: MalListResponse["data"] = [];
    const maxEntries = 2000;

    // Build the first page URL manually
    const firstUrl = new URL(`${MAL_BASE}${path}`);
    firstUrl.searchParams.set("limit", "50");
    firstUrl.searchParams.set("fields", fields);
    firstUrl.searchParams.set("nsfw", "true");
    if (status !== undefined) firstUrl.searchParams.set("status", status);

    let nextUrl: string | undefined = firstUrl.toString();

    while (nextUrl !== undefined && allItems.length < maxEntries) {
      const page = (await this.fetchUrl(nextUrl)) as MalListResponse;
      allItems.push(...page.data);
      nextUrl = page.paging?.next;
    }

    // Sort on the Worker side — avoids relying on MAL's sort behaviour across pages.
    allItems.sort((a, b) => a.node.title.localeCompare(b.node.title));

    return { data: allItems };
  }

  async updateListStatus(
    kind: MediaKind,
    id: number,
    updates: Record<string, string | number | boolean>
  ): Promise<ListStatus & MangaListStatus> {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(updates)) body.set(key, String(value));
    return this.mutate("PATCH", `${MAL_BASE}/${kind}/${id}/my_list_status`, body) as Promise<
      ListStatus & MangaListStatus
    >;
  }

  async deleteFromList(kind: MediaKind, id: number): Promise<void> {
    await this.mutate("DELETE", `${MAL_BASE}/${kind}/${id}/my_list_status`);
  }

  // Throws if MAL leaves out a field, so a partial entry is never taken for a full one.
  // Dates are the exception: MAL omits them when they are not set.
  async getListEntry(kind: MediaKind, id: number): Promise<ListEntry> {
    const fields = kind === "anime" ? ANIME_STATUS_FIELDS : MANGA_STATUS_FIELDS;
    const res = (await this.request(`/${kind}/${id}`, {
      fields: `my_list_status{${fields}}`,
    })) as { title: string; my_list_status?: FullListStatus };
    const status = res.my_list_status;
    if (!status) return { title: res.title, status: null };
    const missing = fields
      .split(",")
      .filter((f) => !f.endsWith("_date") && status[f as keyof FullListStatus] === undefined);
    if (missing.length) throw new Error(`MAL did not return: ${missing.join(", ")}`);
    return { title: res.title, status };
  }

  async getMyProfile(): Promise<MalUserProfile> {
    return this.request("/users/@me", { fields: "anime_statistics" }) as Promise<MalUserProfile>;
  }

  async searchManga(query: string, limit = 10, offset = 0): Promise<MangaListResponse> {
    return this.request("/manga", {
      q: query,
      ...pageParams(limit, offset),
      fields: MANGA_LIST_FIELDS,
      nsfw: "true",
    }) as Promise<MangaListResponse>;
  }

  async getManga(id: number): Promise<MalManga> {
    return this.request(`/manga/${id}`, {
      fields: MANGA_DETAIL_FIELDS,
    }) as Promise<MalManga>;
  }

  // Fetches multiple manga in parallel, batched to avoid hammering the API.
  // Returns results in the same order as the input ids.
  async getMangaBatch(ids: number[], concurrency = 5): Promise<MalManga[]> {
    const results: MalManga[] = [];
    for (let i = 0; i < ids.length; i += concurrency) {
      const chunk = ids.slice(i, i + concurrency);
      const batch = await Promise.all(chunk.map((id) => this.getManga(id)));
      results.push(...batch);
    }
    return results;
  }

  async getMangaRankings(rankingType = "all", limit = 10, offset = 0): Promise<MangaListResponse> {
    if (!VALID_MANGA_RANKING_TYPES.has(rankingType)) {
      throw new Error(
        `Invalid ranking_type "${rankingType}". Valid values: ${[...VALID_MANGA_RANKING_TYPES].join(", ")}`
      );
    }
    return this.request("/manga/ranking", {
      ranking_type: rankingType,
      ...pageParams(limit, offset),
      fields: MANGA_LIST_FIELDS,
      nsfw: "true",
    }) as Promise<MangaListResponse>;
  }

  async getUserMangaList(
    username: string,
    status?: string,
    limit = 100,
    fetchAll = false
  ): Promise<MangaListResponse> {
    if (status !== undefined && !VALID_MANGA_STATUSES.has(status)) {
      throw new Error(
        `Invalid status "${status}". Valid values: ${[...VALID_MANGA_STATUSES].join(", ")}`
      );
    }

    const fields = `${MANGA_USER_LIST_FIELDS},list_status{${MANGA_STATUS_FIELDS}}`;
    const path = `/users/${encodeURIComponent(username)}/mangalist`;

    if (!fetchAll) {
      const params: Record<string, string> = {
        limit: String(Math.min(Math.max(1, limit), 100)),
        fields,
        nsfw: "true",
      };
      if (status !== undefined) params.status = status;
      return this.request(path, params) as Promise<MangaListResponse>;
    }

    // Paginate by following MAL's own paging.next URLs directly rather than
    // manually incrementing offset. MAL may use internal cursors, so trusting
    // their next-page URL is more reliable than building our own.
    const allItems: MangaListResponse["data"] = [];
    const maxEntries = 2000;

    // Build the first page URL manually
    const firstUrl = new URL(`${MAL_BASE}${path}`);
    firstUrl.searchParams.set("limit", "50");
    firstUrl.searchParams.set("fields", fields);
    firstUrl.searchParams.set("nsfw", "true");
    if (status !== undefined) firstUrl.searchParams.set("status", status);

    let nextUrl: string | undefined = firstUrl.toString();

    while (nextUrl !== undefined && allItems.length < maxEntries) {
      const page = (await this.fetchUrl(nextUrl)) as MangaListResponse;
      allItems.push(...page.data);
      nextUrl = page.paging?.next;
    }

    // Sort on the Worker side — avoids relying on MAL's sort behaviour across pages.
    allItems.sort((a, b) => a.node.title.localeCompare(b.node.title));

    return { data: allItems };
  }

  async getSuggestions(limit = 10, offset = 0): Promise<MalListResponse> {
    return this.request("/anime/suggestions", {
      ...pageParams(limit, offset),
      fields: LIST_FIELDS,
    }) as Promise<MalListResponse>;
  }

  async getForumBoards(): Promise<ForumBoards> {
    return this.request("/forum/boards", {}) as Promise<ForumBoards>;
  }

  async getForumTopics(
    filters: Record<string, string>,
    limit = 20,
    offset = 0
  ): Promise<ForumTopics> {
    return this.request("/forum/topics", {
      ...filters,
      ...pageParams(limit, offset),
      sort: "recent",
    }) as Promise<ForumTopics>;
  }

  async getForumTopic(id: number, limit = 20, offset = 0): Promise<ForumTopicDetail> {
    return this.request(`/forum/topic/${id}`, pageParams(limit, offset)) as Promise<ForumTopicDetail>;
  }
}
