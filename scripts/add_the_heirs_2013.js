/**
 * FOBS TV - The Heirs (상속자들, 2013) Dual-Audio K-Drama Ingestion
 * Adds BOTH Hindi Dubbed & Original Korean Audio paired entries:
 * - Hindi Dubbed:   mb-s-5214192941694075712 (heirs-hindi-SjqXkLE3bd6) -> Korean (Dubbed) Series
 * - Original Audio: mb-s-4436604491957420880 (heirs-uRbYZ28HJh5)       -> Korean Series
 * Persists via adminService.writeContent + dbService.bulkUpsertCatalogMongo (MongoDB + custom_catalog + content.json).
 */

const axios = require('axios');
const movieboxService = require('../services/movieboxService');
const adminService = require('../services/adminService');
const dbService = require('../services/dbService');

const TMDB_API_KEY = '6e766190399843a3e1d85b68eaa3de69';
const TMDB_TV_ID = 48462;

const HINDI_SUBJECT_ID = '5214192941694075712';
const HINDI_DETAIL_PATH = 'heirs-hindi-SjqXkLE3bd6';

const ORIG_SUBJECT_ID = '4436604491957420880';
const ORIG_DETAIL_PATH = 'heirs-uRbYZ28HJh5';

const delay = ms => new Promise(r => setTimeout(r, ms));

function formatCaptions(rawCaptions, seNum, epNum) {
  return (Array.isArray(rawCaptions) ? rawCaptions : []).map((c, idx) => {
    const rawLang = (c.language || c.lan || 'en').toLowerCase();
    const label = rawLang === 'en'
      ? 'English'
      : (rawLang === 'hi'
        ? 'Hindi (हिन्दी)'
        : (rawLang === 'bn' ? 'Bangla (বাংলা)' : (c.lanName || c.language || rawLang.toUpperCase())));
    return {
      id: `heirs_s${seNum}ep${epNum}_sub_${rawLang}_${idx}`,
      label,
      language: rawLang,
      srclang: rawLang,
      src: c.url,
      url: c.url,
      format: c.url && c.url.includes('.srt') ? 'srt' : 'vtt'
    };
  });
}

async function resolveWithRetry(subjectId, detailPath, se, ep, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await movieboxService.resolveMedia(subjectId, detailPath, se, ep);
      if (res && res.streamUrl) return res;
    } catch (_) {}
    if (i < retries - 1) await delay(400 * (i + 1));
  }
  return null;
}

async function run() {
  console.log('====================================================');
  console.log('The Heirs (2013) - Dual Audio (Hindi + Original) Ingestion');
  console.log('====================================================');

  // 1. Fetch TMDB TV + Season 1 + External IDs
  const [tvRes, s1Res] = await Promise.all([
    axios.get(`https://api.themoviedb.org/3/tv/${TMDB_TV_ID}`, {
      params: { api_key: TMDB_API_KEY, append_to_response: 'credits,external_ids' },
      timeout: 10000
    }),
    axios.get(`https://api.themoviedb.org/3/tv/${TMDB_TV_ID}/season/1`, {
      params: { api_key: TMDB_API_KEY },
      timeout: 10000
    })
  ]);

  const tv = tvRes.data;
  const tmdbEpisodes = s1Res.data?.episodes || [];
  const totalEps = Math.max(tmdbEpisodes.length, 20);
  const imdbId = tv.external_ids?.imdb_id || 'tt3243098';

  const poster = tv.poster_path
    ? `https://image.tmdb.org/t/p/w500${tv.poster_path}`
    : 'https://image.tmdb.org/t/p/w500/n4RX9QVXjHbMB31TDWqqRLjshgu.jpg';
  const backdrop = tv.backdrop_path
    ? `https://image.tmdb.org/t/p/original${tv.backdrop_path}`
    : 'https://image.tmdb.org/t/p/original/asVatKAwDD1N5cx3v3GZkzdeVh0.jpg';
  const rating = tv.vote_average ? tv.vote_average.toFixed(1) : '7.8';
  const votes = String(tv.vote_count || '450');
  const genres = (tv.genres || []).map(g => g.name).join(', ') || 'Drama, Romance';
  const director = (tv.created_by || []).map(c => c.name).join(', ') || 'Kang Shin-hyo, Kim Eun-sook';
  const cast = (tv.credits?.cast || []).slice(0, 12).map(c => ({
    name: c.name,
    character: c.character,
    photo: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : ''
  }));
  const overview = tv.overview || 'A group of privileged high school students, groomed to take over their families\' business empires, navigate love, friendship, and fierce rivalry.';

  const hindiEpisodes = [];
  const origEpisodes = [];
  let cachedOrigCaptions = [];

  for (let epNum = 1; epNum <= totalEps; epNum++) {
    const tmdbEp = tmdbEpisodes[epNum - 1] || {};
    const epTitle = tmdbEp.name || `Episode ${epNum}`;
    const epDuration = tmdbEp.runtime ? `${tmdbEp.runtime} min` : '60 min';
    const epOverview = tmdbEp.overview || `Episode ${epNum} of The Heirs (2013).`;
    const epStill = tmdbEp.still_path ? `https://image.tmdb.org/t/p/w500${tmdbEp.still_path}` : backdrop;

    const [mbHindi, mbOrig] = await Promise.all([
      resolveWithRetry(HINDI_SUBJECT_ID, HINDI_DETAIL_PATH, 1, epNum),
      resolveWithRetry(ORIG_SUBJECT_ID, ORIG_DETAIL_PATH, 1, epNum)
    ]);

    if (mbOrig && Array.isArray(mbOrig.captions) && mbOrig.captions.length > 0) {
      cachedOrigCaptions = mbOrig.captions;
    }

    const captions = formatCaptions(
      (mbOrig && Array.isArray(mbOrig.captions) && mbOrig.captions.length > 0)
        ? mbOrig.captions
        : cachedOrigCaptions,
      1,
      epNum
    );

    const hindiAutoUrl = `/api/moviebox/stream?id=${HINDI_SUBJECT_ID}&path=${encodeURIComponent(HINDI_DETAIL_PATH)}&se=1&ep=${epNum}`;
    const origAutoUrl = `/api/moviebox/stream?id=${ORIG_SUBJECT_ID}&path=${encodeURIComponent(ORIG_DETAIL_PATH)}&se=1&ep=${epNum}`;

    const hiQuals = Array.isArray(mbHindi?.qualities) ? mbHindi.qualities : [];
    const hiBestRes = hiQuals[0]?.resolution || mbHindi?.resolution || 720;
    const origQuals = Array.isArray(mbOrig?.qualities) ? mbOrig.qualities : [];
    const origBestRes = origQuals[0]?.resolution || mbOrig?.resolution || 1080;

    const hindiServers = [
      {
        name: `Server 1 (Hindi Dub - Auto-Renewing ${hiBestRes}p)`,
        url: hindiAutoUrl,
        quality: `${hiBestRes}p`,
        audio: 'Hindi dub',
        isDirect: true
      }
    ];
    if (mbHindi?.streamUrl) {
      hindiServers.push({
        name: `Server 2 (Hindi Direct CDN ${hiBestRes}p)`,
        url: mbHindi.streamUrl,
        quality: `${hiBestRes}p`,
        audio: 'Hindi dub',
        isDirect: true
      });
    }
    hindiServers.push({
      name: `Server ${hindiServers.length + 1} (Original Korean Audio - ${origBestRes}p)`,
      url: origAutoUrl,
      quality: `${origBestRes}p`,
      audio: 'Original Audio',
      isDirect: true
    });

    const origServers = [
      {
        name: `Server 1 (Original Korean Audio - Auto-Renewing ${origBestRes}p)`,
        url: origAutoUrl,
        quality: `${origBestRes}p`,
        audio: 'Original Audio',
        isDirect: true
      }
    ];
    if (mbOrig?.streamUrl) {
      origServers.push({
        name: `Server 2 (Original Direct CDN ${origBestRes}p)`,
        url: mbOrig.streamUrl,
        quality: `${origBestRes}p`,
        audio: 'Original Audio',
        isDirect: true
      });
    }
    origServers.push({
      name: `Server ${origServers.length + 1} (Hindi Dub Audio - ${hiBestRes}p)`,
      url: hindiAutoUrl,
      quality: `${hiBestRes}p`,
      audio: 'Hindi dub',
      isDirect: true
    });

    const baseEp = {
      number: String(epNum).padStart(2, '0'),
      episode: epNum,
      episodeNumber: epNum,
      season: 1,
      title: epTitle,
      duration: epDuration,
      overview: epOverview,
      still: epStill,
      stillPath: epStill,
      captions,
      subtitles: captions
    };

    hindiEpisodes.push({
      ...baseEp,
      streamUrl: hindiAutoUrl,
      servers: hindiServers,
      audioTracks: ['Hindi dub', 'Original Audio']
    });

    origEpisodes.push({
      ...baseEp,
      streamUrl: origAutoUrl,
      servers: origServers,
      audioTracks: ['Original Audio', 'Hindi dub']
    });

    console.log(`  ✓ Ep ${epNum}/${totalEps} "${epTitle}" | Hindi: ${hiQuals.map(q => q.resolution + 'p').join('/') || 'auto'} | Original: ${origQuals.map(q => q.resolution + 'p').join('/') || 'auto'} | Subs: ${captions.length}`);
    await delay(120);
  }

  const now = new Date().toISOString();
  const baseSeries = {
    tmdbId: TMDB_TV_ID,
    imdbId,
    originalTitle: tv.original_name || '상속자들',
    year: '2013',
    releaseDate: now,
    originalReleaseDate: tv.first_air_date || '2013-10-09',
    addedAt: now,
    updatedAt: now,
    lastEpisodeAddedAt: now,
    createdAt: now,
    rating,
    imdbRating: rating,
    votes,
    duration: `1 Season (${totalEps} Episodes)`,
    episodesCount: totalEps,
    seasonsCount: 1,
    industry: 'Korean',
    country: 'Korea',
    poster,
    backdrop,
    cover: backdrop,
    overview,
    description: overview,
    genres,
    genre: genres,
    director,
    cast,
    views: 1500,
    isCustom: true
  };

  const hindiSeries = {
    ...baseSeries,
    id: `mb-s-${HINDI_SUBJECT_ID}`,
    subjectId: HINDI_SUBJECT_ID,
    detailPath: HINDI_DETAIL_PATH,
    title: 'The Heirs [Hindi]',
    category: 'Korean (Dubbed) Series',
    isHindi: true,
    audioVariant: 'hindi',
    language: 'Hindi',
    dubLanguage: 'Hindi',
    audioTracks: ['Hindi dub', 'Original Audio'],
    selectedAudio: 'Hindi dub',
    badgeLeft: 'K-Drama',
    badgeRight: 'Hindi Dub',
    streamUrl: hindiEpisodes[0].streamUrl,
    servers: hindiEpisodes[0].servers,
    episodes: hindiEpisodes,
    seasons: [{
      seasonNumber: 1,
      title: 'Season 1',
      name: 'Season 1',
      year: '2013',
      poster,
      episodesCount: hindiEpisodes.length,
      episodes: hindiEpisodes
    }]
  };

  const origSeries = {
    ...baseSeries,
    id: `mb-s-${ORIG_SUBJECT_ID}`,
    subjectId: ORIG_SUBJECT_ID,
    detailPath: ORIG_DETAIL_PATH,
    title: 'The Heirs [Original Audio]',
    category: 'Korean Series',
    isHindi: false,
    audioVariant: 'original',
    language: 'Korean',
    dubLanguage: 'Original',
    audioTracks: ['Original Audio', 'Hindi dub'],
    selectedAudio: 'Original Audio',
    badgeLeft: 'K-Drama',
    badgeRight: 'Original',
    streamUrl: origEpisodes[0].streamUrl,
    servers: origEpisodes[0].servers,
    episodes: origEpisodes,
    seasons: [{
      seasonNumber: 1,
      title: 'Season 1',
      name: 'Season 1',
      year: '2013',
      poster,
      episodesCount: origEpisodes.length,
      episodes: origEpisodes
    }]
  };

  // Wait up to 5s for dbService MongoDB connection
  for (let w = 0; w < 25; w++) {
    if (typeof dbService.isMongoConnected === 'function' && dbService.isMongoConnected()) break;
    await delay(200);
  }

  const content = adminService.readContent();
  content.series = (content.series || []).filter(s =>
    s.id !== hindiSeries.id &&
    s.id !== origSeries.id &&
    s.subjectId !== HINDI_SUBJECT_ID &&
    s.subjectId !== ORIG_SUBJECT_ID
  );
  // Insert both at top
  content.series.unshift(origSeries);
  content.series.unshift(hindiSeries);

  adminService.writeContent(content);

  try {
    if (typeof dbService.bulkUpsertCatalogMongo === 'function') {
      const mRes = await dbService.bulkUpsertCatalogMongo({ movies: [], series: [hindiSeries, origSeries] });
      console.log('✓ MongoDB bulkUpsert result:', JSON.stringify(mRes));
    }
  } catch (e) {
    console.warn('MongoDB upsert warning:', e.message);
  }

  console.log('\n✅ Successfully added The Heirs (2013) - Hindi Dubbed & Original Audio!');
}

run()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Ingestion failed:', err);
    process.exit(1);
  });
