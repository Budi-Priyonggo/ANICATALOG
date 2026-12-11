import { fetchAnimeCatalog } from './api.js';

const navbar = document.getElementById('navbar');
const featuredHero = document.getElementById('featured-hero');
const animeGrid = document.getElementById('anime-grid');
const stateMessage = document.getElementById('state-message');
const paginationWrap = document.getElementById('pagination-wrap');
const paginationInfo = document.getElementById('pagination-info');
const loadMoreBtn = document.getElementById('load-more-btn');
const resultCountEl = document.getElementById('result-count');
const dataSourceEl = document.getElementById('data-source-label');
const activeStatusEl = document.getElementById('active-status');

const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const searchShortcut = document.getElementById('search-shortcut');
const clearSearchBtn = document.getElementById('clear-search-btn');
const genreSelect = document.getElementById('genre-select');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));

const state = {
  mode: 'top',
  query: '',
  genreId: '',
  page: 1,
  items: [],
  seenIds: new Set(),
  hasNextPage: false,
  lastVisiblePage: 1,
  isLoading: false
};

let activeController = null;
let searchDebounceTimer = null;

function handleNavbarScroll() {
  if (!navbar) return;
  navbar.classList.toggle('scrolled', window.scrollY > 8);
}

window.addEventListener('scroll', handleNavbarScroll, { passive: true });
handleNavbarScroll();

document.addEventListener('keydown', (event) => {
  if (
    event.key === '/' &&
    document.activeElement !== searchInput &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
  ) {
    event.preventDefault();
    searchInput.focus();
  } else if (event.key === 'Escape' && document.activeElement === searchInput) {
    searchInput.blur();
  }
});

function getPosterUrl(anime) {
  return (
    anime.images?.webp?.large_image_url ||
    anime.images?.jpg?.large_image_url ||
    anime.images?.jpg?.image_url ||
    ''
  );
}

function getReleaseYear(anime) {
  return anime.year || anime.aired?.prop?.from?.year || 'TBA';
}

function formatEpisodesShort(episodes) {
  return typeof episodes === 'number' && episodes > 0 ? `${episodes} EPS` : 'ONGOING';
}

function renderFeaturedHero(anime) {
  if (!featuredHero) return;
  const shouldShow = !state.query.trim() && !state.genreId && state.mode === 'top' && anime;

  if (!shouldShow) {
    featuredHero.classList.add('hidden');
    featuredHero.replaceChildren();
    return;
  }

  const detailUrl = `/detail.html?id=${encodeURIComponent(anime.mal_id)}`;
  const displayTitle = anime.title_english || anime.title || 'Untitled';

  const posterLink = document.createElement('a');
  posterLink.href = detailUrl;
  posterLink.className = 'featured-poster-link';
  const posterImg = document.createElement('img');
  posterImg.src = getPosterUrl(anime);
  posterImg.alt = displayTitle;
  posterImg.className = 'featured-poster';
  posterLink.appendChild(posterImg);

  const copy = document.createElement('div');
  copy.className = 'featured-copy';

  const kicker = document.createElement('span');
  kicker.className = 'featured-kicker';
  kicker.textContent = 'NO. 01 SPOTLIGHT';

  const title = document.createElement('h1');
  title.className = 'featured-title';
  title.textContent = displayTitle;

  const meta = document.createElement('div');
  meta.className = 'featured-meta';

  const scoreSpan = document.createElement('span');
  scoreSpan.className = 'score-accent';
  scoreSpan.textContent = anime.score ? `SCORE ${Number(anime.score).toFixed(2)}` : 'SCORE N/A';

  const restMeta = document.createTextNode(
    ` • ${anime.type || 'TV'} • ${formatEpisodesShort(anime.episodes)} • ${getReleaseYear(anime)}`
  );
  meta.appendChild(scoreSpan);
  meta.appendChild(restMeta);

  const synopsis = document.createElement('p');
  synopsis.className = 'featured-synopsis';
  synopsis.textContent = anime.synopsis || 'Sinopsis tersedia di halaman detail.';

  const actions = document.createElement('div');
  actions.className = 'featured-actions';
  const cta = document.createElement('a');
  cta.href = detailUrl;
  cta.className = 'btn-primary';
  cta.textContent = 'Lihat Detail';
  actions.appendChild(cta);

  copy.appendChild(kicker);
  copy.appendChild(title);
  copy.appendChild(meta);
  copy.appendChild(synopsis);
  copy.appendChild(actions);

  featuredHero.replaceChildren(posterLink, copy);
  featuredHero.classList.remove('hidden');
}

function createAnimeCard(anime) {
  const card = document.createElement('a');
  card.className = 'anime-card';
  card.href = `/detail.html?id=${encodeURIComponent(anime.mal_id)}`;

  const posterWrap = document.createElement('div');
  posterWrap.className = 'card-poster-wrap';

  const img = document.createElement('img');
  img.className = 'card-poster';
  img.loading = 'lazy';
  img.src = getPosterUrl(anime);
  img.alt = anime.title || 'Poster Anime';
  posterWrap.appendChild(img);

  const body = document.createElement('div');
  body.className = 'card-body';

  const title = document.createElement('h2');
  title.className = 'card-title';
  title.textContent = anime.title_english || anime.title || 'Tanpa Judul';

  const meta = document.createElement('div');
  meta.className = 'card-meta';

  const prefixText = document.createTextNode(
    `${getReleaseYear(anime)} • ${formatEpisodesShort(anime.episodes)} • `
  );
  const scoreSpan = document.createElement('span');
  scoreSpan.className = 'score-accent';
  scoreSpan.textContent = anime.score ? Number(anime.score).toFixed(2) : 'N/A';

  meta.appendChild(prefixText);
  meta.appendChild(scoreSpan);

  body.appendChild(title);
  body.appendChild(meta);

  card.appendChild(posterWrap);
  card.appendChild(body);
  return card;
}

function renderSkeletons(count = 12) {
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const card = document.createElement('div');
    card.className = 'skeleton-card';

    const poster = document.createElement('div');
    poster.className = 'skeleton-poster skeleton-shimmer';

    const line1 = document.createElement('div');
    line1.className = 'skeleton-line w-85 skeleton-shimmer';
    const line2 = document.createElement('div');
    line2.className = 'skeleton-line w-65 skeleton-shimmer';

    card.appendChild(poster);
    card.appendChild(line1);
    card.appendChild(line2);
    fragment.appendChild(card);
  }
  animeGrid.replaceChildren(fragment);
}

function showStateMessage(title, description, { showRetry = false } = {}) {
  stateMessage.replaceChildren();

  const heading = document.createElement('h2');
  heading.textContent = title;
  const text = document.createElement('p');
  text.textContent = description;

  stateMessage.appendChild(heading);
  stateMessage.appendChild(text);

  if (showRetry) {
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn-primary';
    retryBtn.textContent = 'Coba Lagi';
    retryBtn.addEventListener('click', () => loadCatalog({ append: state.page > 1 }));
    stateMessage.appendChild(retryBtn);
  }

  stateMessage.classList.remove('hidden');
}

function hideStateMessage() {
  stateMessage.classList.add('hidden');
  stateMessage.replaceChildren();
}

function updateControlsUI() {
  const hasSearchText = Boolean(searchInput.value.trim());
  const hasFilter = Boolean(state.query.trim() || state.genreId);

  clearSearchBtn.classList.toggle('hidden', !hasSearchText);
  if (searchShortcut) {
    searchShortcut.classList.toggle('hidden', hasSearchText);
  }
  resetFiltersBtn.classList.toggle('hidden', !hasFilter);

  tabButtons.forEach((btn) => {
    const isActive = !hasFilter && btn.dataset.mode === state.mode;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  if (hasFilter) {
    const parts = [];
    if (state.query.trim()) {
      parts.push(`QUERY "${state.query.trim().toUpperCase()}"`);
    }
    if (state.genreId) {
      const selectedOption = genreSelect.options[genreSelect.selectedIndex];
      parts.push(`GENRE ${selectedOption?.text.toUpperCase() || state.genreId}`);
    }
    activeStatusEl.textContent = `FILTER AKTIF: ${parts.join(' / ')}`;
    activeStatusEl.classList.remove('hidden');
  } else {
    activeStatusEl.classList.add('hidden');
  }
}

function updatePaginationUI() {
  resultCountEl.textContent = `${state.items.length} TITLES`;

  if (state.items.length === 0) {
    paginationWrap.classList.add('hidden');
    return;
  }

  paginationWrap.classList.remove('hidden');
  paginationInfo.textContent = `PAGE ${state.page} OF ${state.lastVisiblePage || state.page} • ${state.items.length} LOADED`;
  loadMoreBtn.classList.toggle('hidden', !state.hasNextPage);
  loadMoreBtn.disabled = state.isLoading;
  loadMoreBtn.querySelector('span').textContent = state.isLoading
    ? 'Memuat...'
    : 'Muat Lebih Banyak';
}

async function loadCatalog({ append = false } = {}) {
  if (activeController) {
    activeController.abort();
  }
  activeController = new AbortController();

  if (!append) {
    state.page = 1;
    state.items = [];
    state.seenIds.clear();
    hideStateMessage();
    paginationWrap.classList.add('hidden');
    renderFeaturedHero(null);
    renderSkeletons(12);
  }

  state.isLoading = true;
  updateControlsUI();
  updatePaginationUI();

  try {
    const response = await fetchAnimeCatalog({
      mode: state.mode,
      query: state.query,
      genreId: state.genreId,
      page: state.page,
      limit: 24,
      signal: activeController.signal
    });

    const incoming = Array.isArray(response?.data) ? response.data : [];
    const pagination = response?.pagination || {};

    if (dataSourceEl) {
      dataSourceEl.textContent =
        response?._source === 'anilist' ? 'ANILIST FALLBACK' : 'JIKAN V4';
    }

    state.hasNextPage = Boolean(pagination.has_next_page);
    state.lastVisiblePage = Number(pagination.last_visible_page || state.page);

    const newCards = [];
    for (const item of incoming) {
      if (!state.seenIds.has(item.mal_id)) {
        state.seenIds.add(item.mal_id);
        state.items.push(item);
        newCards.push(createAnimeCard(item));
      }
    }

    if (!append) {
      renderFeaturedHero(state.items[0]);
      animeGrid.replaceChildren(...newCards);
    } else {
      const fragment = document.createDocumentFragment();
      newCards.forEach((card) => fragment.appendChild(card));
      animeGrid.appendChild(fragment);
    }

    if (state.items.length === 0) {
      showStateMessage(
        'Data Tidak Ditemukan',
        'Tidak ada judul yang cocok dengan pencarian atau filter genre saat ini.'
      );
    } else {
      hideStateMessage();
    }
  } catch (error) {
    if (error.name === 'AbortError') {
      return;
    }
    if (!append) {
      animeGrid.replaceChildren();
    }
    showStateMessage(
      'Gagal Memuat Katalog',
      error.message || 'Terjadi gangguan saat mengambil data dari API.',
      { showRetry: true }
    );
  } finally {
    state.isLoading = false;
    updatePaginationUI();
  }
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mode = btn.dataset.mode;
    state.query = '';
    state.genreId = '';
    searchInput.value = '';
    genreSelect.value = '';
    loadCatalog({ append: false });
  });
});

genreSelect.addEventListener('change', () => {
  state.genreId = genreSelect.value;
  loadCatalog({ append: false });
});

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(searchDebounceTimer);
  state.query = searchInput.value.trim();
  loadCatalog({ append: false });
});

searchInput.addEventListener('input', () => {
  updateControlsUI();
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    const nextQuery = searchInput.value.trim();
    if (nextQuery !== state.query) {
      state.query = nextQuery;
      loadCatalog({ append: false });
    }
  }, 450);
});

clearSearchBtn.addEventListener('click', () => {
  clearTimeout(searchDebounceTimer);
  searchInput.value = '';
  state.query = '';
  searchInput.focus();
  loadCatalog({ append: false });
});

resetFiltersBtn.addEventListener('click', () => {
  clearTimeout(searchDebounceTimer);
  searchInput.value = '';
  genreSelect.value = '';
  state.query = '';
  state.genreId = '';
  loadCatalog({ append: false });
});

loadMoreBtn.addEventListener('click', () => {
  if (state.isLoading || !state.hasNextPage) return;
  state.page += 1;
  loadCatalog({ append: true });
});

loadCatalog({ append: false });
