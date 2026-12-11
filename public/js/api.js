const JIKAN_BASE_URL = 'https://api.jikan.moe/v4';
const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';
const CACHE_TTL_MS = 5 * 60 * 1000;
const JIKAN_TIMEOUT_MS = 4500;
const JIKAN_COOLDOWN_MS = 3 * 60 * 1000;

const memoryCache = new Map();
const anilistCharCache = new Map();
let jikanUnavailableUntilMem = 0;

const GENRE_ID_TO_NAME = {
  '1': 'Action',
  '2': 'Adventure',
  '4': 'Comedy',
  '8': 'Drama',
  '10': 'Fantasy',
  '14': 'Horror',
  '7': 'Mystery',
  '22': 'Romance',
  '24': 'Sci-Fi',
  '36': 'Slice of Life',
  '30': 'Sports',
  '37': 'Supernatural'
};

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        { once: true }
      );
    }
  });
}

function createTimeoutController(userSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onUserAbort = () => controller.abort();
  if (userSignal) {
    if (userSignal.aborted) {
      controller.abort();
    } else {
      userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (userSignal) {
        userSignal.removeEventListener('abort', onUserAbort);
      }
    }
  };
}

function isJikanInCooldown() {
  if (Date.now() < jikanUnavailableUntilMem) {
    return true;
  }
  try {
    const until = Number(sessionStorage.getItem('jikan:unavailable_until') || '0');
    if (Date.now() < until) {
      jikanUnavailableUntilMem = until;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function markJikanCooldown() {
  const until = Date.now() + JIKAN_COOLDOWN_MS;
  jikanUnavailableUntilMem = until;
  try {
    sessionStorage.setItem('jikan:unavailable_until', String(until));
  } catch {
    // Ignore storage errors
  }
}

function getCachedResponse(key) {
  const mem = memoryCache.get(key);
  if (mem && Date.now() - mem.timestamp < CACHE_TTL_MS) {
    return mem.data;
  }
  try {
    const raw = sessionStorage.getItem(`catalog:${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.timestamp < CACHE_TTL_MS) {
      memoryCache.set(key, parsed);
      return parsed.data;
    }
    sessionStorage.removeItem(`catalog:${key}`);
  } catch {
    // Ignore storage errors
  }
  return null;
}

function setCachedResponse(key, data) {
  const entry = { timestamp: Date.now(), data };
  memoryCache.set(key, entry);
  try {
    sessionStorage.setItem(`catalog:${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage errors
  }
}

async function fetchJikan(endpoint, params = {}, userSignal) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  });

  const queryString = searchParams.toString();
  const url = `${JIKAN_BASE_URL}${endpoint}${queryString ? `?${queryString}` : ''}`;

  const cached = getCachedResponse(url);
  if (cached) {
    return cached;
  }

  if (isJikanInCooldown()) {
    throw new Error('JIKAN_COOLDOWN');
  }

  const maxRetries = 1;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const timeoutCtrl = createTimeoutController(userSignal, JIKAN_TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: timeoutCtrl.signal });

      if (response.status === 429 || response.status >= 500) {
        if (attempt < maxRetries) {
          await sleep(700 * (attempt + 1), userSignal);
          continue;
        }
        throw new Error(`HTTP ${response.status}`);
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const json = await response.json();
      json._source = 'jikan';
      setCachedResponse(url, json);
      return json;
    } catch (error) {
      if (userSignal?.aborted && !timeoutCtrl.didTimeout()) {
        throw error;
      }
      if (timeoutCtrl.didTimeout() || error.name === 'TypeError') {
        markJikanCooldown();
        throw new Error('JIKAN_UNREACHABLE');
      }
      if (attempt >= maxRetries) {
        throw error;
      }
    } finally {
      timeoutCtrl.cleanup();
    }
  }

  throw new Error('JIKAN_UNREACHABLE');
}

function cleanDescription(text = '') {
  if (!text) return '';
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .trim();
}

function mapAniListStatus(status) {
  switch (status) {
    case 'FINISHED':
      return 'Finished Airing';
    case 'RELEASING':
      return 'Currently Airing';
    case 'NOT_YET_RELEASED':
      return 'Not yet aired';
    case 'CANCELLED':
      return 'Cancelled';
    case 'HIATUS':
      return 'On Hiatus';
    default:
      return status || 'Unknown';
  }
}

function formatAniListDate(d) {
  if (!d || !d.year) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = d.month ? months[d.month - 1] : '';
  const day = d.day ? `${d.day}, ` : '';
  return `${month ? `${month} ` : ''}${day}${d.year}`.trim();
}

function mapAniListMedia(media) {
  const id = media.idMal || media.id;
  const poster = media.coverImage?.extraLarge || media.coverImage?.large || '';
  const ratedRank = (media.rankings || []).find((r) => r.type === 'RATED' && r.allTime)?.rank || null;
  const startStr = formatAniListDate(media.startDate);
  const endStr = formatAniListDate(media.endDate);
  const airedStr = startStr ? (endStr ? `${startStr} to ${endStr}` : `${startStr} to ?`) : '-';

  const mapped = {
    mal_id: id,
    anilist_id: media.id,
    title: media.title?.romaji || media.title?.english || 'Tanpa Judul',
    title_english: media.title?.english || null,
    title_japanese: media.title?.native || null,
    images: {
      webp: { large_image_url: poster, image_url: poster },
      jpg: { large_image_url: poster, image_url: poster }
    },
    score: typeof media.averageScore === 'number' ? Number((media.averageScore / 10).toFixed(2)) : null,
    rank: ratedRank,
    popularity: media.popularity || null,
    episodes: media.episodes || null,
    year: media.seasonYear || media.startDate?.year || null,
    status: mapAniListStatus(media.status),
    type: media.format || 'TV',
    duration: media.duration ? `${media.duration} min per ep` : '-',
    rating: media.isAdult ? 'Rx - Hentai' : 'PG-13 / General',
    aired: { string: airedStr },
    studios: (media.studios?.nodes || []).map((s) => ({ name: s.name })),
    genres: (media.genres || []).map((name, idx) => ({ mal_id: idx + 1, name })),
    themes: [],
    synopsis: cleanDescription(media.description),
    trailer:
      media.trailer?.site === 'youtube' && media.trailer?.id
        ? {
            youtube_id: media.trailer.id,
            embed_url: `https://www.youtube.com/embed/${media.trailer.id}?rel=0`
          }
        : null
  };

  if (media.characters?.edges) {
    const mappedChars = media.characters.edges.map((edge) => ({
      role: edge.role === 'MAIN' ? 'Main' : 'Supporting',
      character: {
        mal_id: edge.node?.id,
        name: edge.node?.name?.full || 'Unknown',
        images: {
          webp: { image_url: edge.node?.image?.large || edge.node?.image?.medium || '' },
          jpg: { image_url: edge.node?.image?.large || edge.node?.image?.medium || '' }
        }
      },
      voice_actors: (edge.voiceActors || []).map((va) => ({
        language: 'Japanese',
        person: { name: va.name?.full || '' }
      }))
    }));
    anilistCharCache.set(String(id), mappedChars);
  }

  return mapped;
}

async function fetchAniListGraphQL(query, variables, userSignal) {
  const cacheKey = `anilist:${JSON.stringify({ query, variables })}`;
  const cached = getCachedResponse(cacheKey);
  if (cached) {
    return cached;
  }

  const response = await fetch(ANILIST_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({ query, variables }),
    signal: userSignal
  });

  if (!response.ok) {
    throw new Error(`Fallback API error (HTTP ${response.status}).`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(json.errors[0].message || 'Fallback GraphQL error.');
  }

  setCachedResponse(cacheKey, json.data);
  return json.data;
}

async function fetchCatalogFromAniList({ mode, query, genreId, page, limit, signal }) {
  const trimmedQuery = query.trim();
  const genreName = genreId ? GENRE_ID_TO_NAME[String(genreId)] : undefined;

  let sort = ['SCORE_DESC', 'POPULARITY_DESC'];
  let status;

  if (trimmedQuery) {
    sort = ['SEARCH_MATCH', 'POPULARITY_DESC'];
  } else if (mode === 'season') {
    status = 'RELEASING';
    sort = ['POPULARITY_DESC'];
  } else if (mode === 'upcoming') {
    status = 'NOT_YET_RELEASED';
    sort = ['POPULARITY_DESC'];
  }

  const gql = `
    query($page: Int, $perPage: Int, $search: String, $genre: String, $status: MediaStatus, $sort: [MediaSort]) {
      Page(page: $page, perPage: $perPage) {
        pageInfo {
          currentPage
          lastPage
          hasNextPage
        }
        media(type: ANIME, isAdult: false, search: $search, genre: $genre, status: $status, sort: $sort) {
          id
          idMal
          title { romaji english native }
          coverImage { extraLarge large }
          description(asHtml: false)
          averageScore
          episodes
          seasonYear
          startDate { year }
          status
          format
          genres
        }
      }
    }
  `;

  const data = await fetchAniListGraphQL(
    gql,
    {
      page,
      perPage: limit,
      search: trimmedQuery || undefined,
      genre: genreName,
      status,
      sort
    },
    signal
  );

  const pageData = data.Page || {};
  const pageInfo = pageData.pageInfo || {};
  const mappedList = (pageData.media || []).map(mapAniListMedia);

  return {
    _source: 'anilist',
    pagination: {
      current_page: pageInfo.currentPage || page,
      last_visible_page: pageInfo.lastPage || page,
      has_next_page: Boolean(pageInfo.hasNextPage)
    },
    data: mappedList
  };
}

async function fetchDetailFromAniList(id, signal) {
  const numId = Number(id);
  const gql = `
    query($idMal: Int, $id: Int) {
      Page(page: 1, perPage: 1) {
        media(type: ANIME, idMal: $idMal, id: $id) {
          id
          idMal
          isAdult
          title { romaji english native }
          coverImage { extraLarge large }
          description(asHtml: false)
          averageScore
          popularity
          rankings { rank type allTime }
          episodes
          status
          format
          duration
          startDate { year month day }
          endDate { year month day }
          genres
          studios(isMain: true) { nodes { name } }
          trailer { id site }
          characters(sort: [ROLE, RELEVANCE], perPage: 16) {
            edges {
              role
              node {
                id
                name { full }
                image { large medium }
              }
              voiceActors(language: JAPANESE, sort: [RELEVANCE]) {
                name { full }
              }
            }
          }
        }
      }
    }
  `;

  let data = await fetchAniListGraphQL(gql, { idMal: numId }, signal);
  let media = data?.Page?.media?.[0];

  if (!media) {
    data = await fetchAniListGraphQL(gql, { id: numId }, signal);
    media = data?.Page?.media?.[0];
  }

  if (!media) {
    throw new Error('Data anime tidak ditemukan.');
  }

  return {
    _source: 'anilist',
    data: mapAniListMedia(media)
  };
}

export async function fetchAnimeCatalog({ mode = 'top', query = '', genreId = '', page = 1, limit = 24, signal } = {}) {
  const trimmedQuery = query.trim();

  try {
    if (trimmedQuery || genreId) {
      const params = {
        page,
        limit,
        sfw: 'true'
      };

      if (trimmedQuery) {
        params.q = trimmedQuery;
      } else {
        params.order_by = 'score';
        params.sort = 'desc';
      }

      if (genreId) {
        params.genres = genreId;
      }

      return await fetchJikan('/anime', params, signal);
    }

    if (mode === 'season') {
      return await fetchJikan('/seasons/now', { page, limit, sfw: 'true' }, signal);
    }

    if (mode === 'upcoming') {
      return await fetchJikan('/seasons/upcoming', { page, limit, sfw: 'true' }, signal);
    }

    return await fetchJikan('/top/anime', { page, limit, sfw: 'true' }, signal);
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error;
    }
    return fetchCatalogFromAniList({ mode, query: trimmedQuery, genreId, page, limit, signal });
  }
}

export async function fetchAnimeDetail(id, signal) {
  try {
    return await fetchJikan(`/anime/${encodeURIComponent(id)}/full`, {}, signal);
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error;
    }
    return fetchDetailFromAniList(id, signal);
  }
}

export async function fetchAnimeCharacters(id, signal) {
  if (anilistCharCache.has(String(id))) {
    return {
      _source: 'anilist',
      data: anilistCharCache.get(String(id))
    };
  }

  try {
    return await fetchJikan(`/anime/${encodeURIComponent(id)}/characters`, {}, signal);
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error;
    }
    await fetchDetailFromAniList(id, signal);
    return {
      _source: 'anilist',
      data: anilistCharCache.get(String(id)) || []
    };
  }
}
