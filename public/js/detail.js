import { fetchAnimeCharacters, fetchAnimeDetail } from './api.js';

const navbar = document.getElementById('navbar');
const loadingEl = document.getElementById('detail-loading');
const errorEl = document.getElementById('detail-error');
const contentEl = document.getElementById('detail-content');

function handleNavbarScroll() {
  if (!navbar) return;
  navbar.classList.toggle('scrolled', window.scrollY > 8);
}

window.addEventListener('scroll', handleNavbarScroll, { passive: true });
handleNavbarScroll();

function showError(title, description) {
  loadingEl.classList.add('hidden');
  contentEl.classList.add('hidden');
  errorEl.replaceChildren();

  const heading = document.createElement('h2');
  heading.textContent = title;
  const text = document.createElement('p');
  text.textContent = description;

  const backLink = document.createElement('a');
  backLink.href = '/';
  backLink.className = 'btn-primary';
  backLink.textContent = 'Kembali ke Katalog';

  errorEl.appendChild(heading);
  errorEl.appendChild(text);
  errorEl.appendChild(backLink);
  errorEl.classList.remove('hidden');
}

function getYoutubeEmbedUrl(trailer) {
  if (!trailer) return null;
  if (trailer.youtube_id) {
    return `https://www.youtube.com/embed/${encodeURIComponent(trailer.youtube_id)}?rel=0`;
  }
  if (trailer.embed_url) {
    try {
      const url = new URL(trailer.embed_url);
      url.searchParams.set('autoplay', '0');
      url.searchParams.set('rel', '0');
      return url.toString();
    } catch {
      return null;
    }
  }
  return null;
}

function createSpecRow(label, value, isAccent = false) {
  const row = document.createElement('div');
  row.className = 'spec-row';

  const dt = document.createElement('dt');
  dt.textContent = label;

  const dd = document.createElement('dd');
  if (isAccent) {
    dd.className = 'score-accent';
  }
  dd.textContent = value || '-';

  row.appendChild(dt);
  row.appendChild(dd);
  return row;
}

function pickMainCharacters(characters) {
  const mainOnly = characters.filter((item) => item.role === 'Main');
  const list = mainOnly.length >= 4 ? mainOnly : characters;
  return list.slice(0, 12);
}

function renderCharactersSection(characters) {
  const section = document.createElement('section');
  section.className = 'detail-section';

  const heading = document.createElement('h2');
  heading.className = 'section-label';
  heading.textContent = 'Karakter Utama';
  section.appendChild(heading);

  const selected = pickMainCharacters(characters);
  if (selected.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'trailer-empty';
    empty.textContent = 'Data karakter belum tersedia untuk anime ini.';
    section.appendChild(empty);
    return section;
  }

  const strip = document.createElement('div');
  strip.className = 'characters-strip';

  for (const item of selected) {
    const char = item.character || {};
    const jpVa = (item.voice_actors || []).find((va) => va.language === 'Japanese');

    const card = document.createElement('div');
    card.className = 'character-card';

    const avatar = document.createElement('img');
    avatar.className = 'character-avatar';
    avatar.loading = 'lazy';
    avatar.src =
      char.images?.webp?.image_url ||
      char.images?.jpg?.image_url ||
      '';
    avatar.alt = char.name || 'Karakter';

    const info = document.createElement('div');
    info.className = 'character-info';

    const name = document.createElement('h3');
    name.textContent = char.name || 'Tanpa Nama';

    const role = document.createElement('span');
    role.className = 'character-role';
    role.textContent = item.role || 'Character';

    const va = document.createElement('p');
    va.className = 'character-va';
    va.textContent = jpVa?.person?.name ? jpVa.person.name : '-';

    info.appendChild(name);
    info.appendChild(role);
    info.appendChild(va);

    card.appendChild(avatar);
    card.appendChild(info);
    strip.appendChild(card);
  }

  section.appendChild(strip);
  return section;
}

function renderDetail(anime, characters) {
  const displayTitle = anime.title_english || anime.title || 'Detail Anime';
  document.title = `${displayTitle} — ANICATALOG | Budi Priyonggo (2518026)`;

  const posterUrl =
    anime.images?.webp?.large_image_url ||
    anime.images?.jpg?.large_image_url ||
    anime.images?.jpg?.image_url ||
    '';

  const layout = document.createElement('div');
  layout.className = 'detail-layout';

  /* Left Column: Sticky Poster + Technical Spec Table */
  const sidebar = document.createElement('aside');
  sidebar.className = 'detail-sidebar';

  const posterWrap = document.createElement('div');
  posterWrap.className = 'detail-poster-wrap';
  const posterImg = document.createElement('img');
  posterImg.className = 'detail-poster';
  posterImg.src = posterUrl;
  posterImg.alt = displayTitle;
  posterWrap.appendChild(posterImg);

  const studios = (anime.studios || []).map((s) => s.name).join(', ') || '-';
  const specTable = document.createElement('dl');
  specTable.className = 'spec-table';
  specTable.appendChild(
    createSpecRow('Score', anime.score ? `${Number(anime.score).toFixed(2)} / 10` : 'N/A', true)
  );
  specTable.appendChild(createSpecRow('Rank', anime.rank ? `#${anime.rank}` : 'N/A'));
  specTable.appendChild(createSpecRow('Popularity', anime.popularity ? `#${anime.popularity}` : 'N/A'));
  specTable.appendChild(createSpecRow('Type', anime.type || '-'));
  specTable.appendChild(createSpecRow('Episodes', anime.episodes ? `${anime.episodes} Eps` : 'Ongoing'));
  specTable.appendChild(createSpecRow('Status', anime.status || '-'));
  specTable.appendChild(createSpecRow('Studio', studios));
  specTable.appendChild(createSpecRow('Aired', anime.aired?.string || '-'));
  specTable.appendChild(createSpecRow('Duration', anime.duration || '-'));
  specTable.appendChild(createSpecRow('Rating', anime.rating || '-'));

  sidebar.appendChild(posterWrap);
  sidebar.appendChild(specTable);

  /* Right Column: Editorial Content */
  const body = document.createElement('div');
  body.className = 'detail-body';

  const header = document.createElement('header');
  header.className = 'detail-header';

  const kicker = document.createElement('span');
  kicker.className = 'detail-kicker';
  kicker.textContent = `MAL ID #${anime.mal_id}`;
  header.appendChild(kicker);

  const titleEl = document.createElement('h1');
  titleEl.className = 'detail-title';
  titleEl.textContent = displayTitle;
  header.appendChild(titleEl);

  const subParts = [anime.title, anime.title_japanese].filter(
    (val, index, arr) => val && val !== displayTitle && arr.indexOf(val) === index
  );
  if (subParts.length > 0) {
    const subtitleEl = document.createElement('p');
    subtitleEl.className = 'detail-subtitle';
    subtitleEl.textContent = subParts.join(' • ');
    header.appendChild(subtitleEl);
  }

  const allGenres = [...(anime.genres || []), ...(anime.themes || [])];
  if (allGenres.length > 0) {
    const genreList = document.createElement('div');
    genreList.className = 'genre-list';
    allGenres.slice(0, 10).forEach((genre) => {
      const chip = document.createElement('span');
      chip.className = 'genre-tag';
      chip.textContent = genre.name;
      genreList.appendChild(chip);
    });
    header.appendChild(genreList);
  }

  body.appendChild(header);

  const synSection = document.createElement('section');
  synSection.className = 'detail-section';
  const synLabel = document.createElement('h2');
  synLabel.className = 'section-label';
  synLabel.textContent = 'Sinopsis';
  const synBody = document.createElement('p');
  synBody.className = 'detail-synopsis';
  synBody.textContent = anime.synopsis || 'Sinopsis belum tersedia.';
  synSection.appendChild(synLabel);
  synSection.appendChild(synBody);
  body.appendChild(synSection);

  const trailerSection = document.createElement('section');
  trailerSection.className = 'detail-section';
  const trailerHeading = document.createElement('h2');
  trailerHeading.className = 'section-label';
  trailerHeading.textContent = 'Trailer Resmi';
  trailerSection.appendChild(trailerHeading);

  const embedUrl = getYoutubeEmbedUrl(anime.trailer);
  if (embedUrl) {
    const frameWrap = document.createElement('div');
    frameWrap.className = 'trailer-frame-wrap';
    const iframe = document.createElement('iframe');
    iframe.src = embedUrl;
    iframe.title = `Trailer ${displayTitle}`;
    iframe.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    frameWrap.appendChild(iframe);
    trailerSection.appendChild(frameWrap);
  } else {
    const emptyTrailer = document.createElement('div');
    emptyTrailer.className = 'trailer-empty';
    emptyTrailer.textContent = 'Trailer YouTube tidak tersedia untuk judul anime ini.';
    trailerSection.appendChild(emptyTrailer);
  }
  body.appendChild(trailerSection);

  body.appendChild(renderCharactersSection(characters));

  layout.appendChild(sidebar);
  layout.appendChild(body);

  contentEl.replaceChildren(layout);
  loadingEl.classList.add('hidden');
  contentEl.classList.remove('hidden');
}

async function initDetailPage() {
  const params = new URLSearchParams(window.location.search);
  const animeId = params.get('id');

  if (!animeId || !/^\d+$/.test(animeId)) {
    showError('ID Anime Tidak Valid', 'Silakan pilih anime dari halaman katalog utama.');
    return;
  }

  try {
    const detailRes = await fetchAnimeDetail(animeId);
    const anime = detailRes?.data;
    if (!anime) {
      showError('Anime Tidak Ditemukan', 'Data anime tidak tersedia di API.');
      return;
    }

    let characters = [];
    try {
      const charRes = await fetchAnimeCharacters(animeId);
      characters = Array.isArray(charRes?.data) ? charRes.data : [];
    } catch {
      characters = [];
    }

    renderDetail(anime, characters);
  } catch (error) {
    showError('Gagal Memuat Detail Anime', error.message || 'Terjadi kesalahan saat memuat data.');
  }
}

initDetailPage();
