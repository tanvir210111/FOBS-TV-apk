const fs = require('fs');
const path = require('path');
const mb = require('../services/movieboxService');

(async () => {
  const contentPath = path.join(__dirname, '..', 'data', 'content.json');
  const backupPath = path.join(__dirname, '..', 'data', 'content.backup.json');
  const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));

  // 1. Add Alice (Korean Drama Series - 16 Episodes)
  const aliceSeriesSubjectId = '3469402542222757000';
  const aliceSeriesDetailPath = 'aelliseu-6nWJHkPTh84';

  const s1Episodes = [];
  console.log('Resolving Alice Korean Drama episodes (1 to 16)...');
  for (let ep = 1; ep <= 16; ep++) {
    const streamUrl = `/api/moviebox/stream?id=${aliceSeriesSubjectId}&path=${aliceSeriesDetailPath}&se=1&ep=${ep}`;
    // Resolve direct stream for ep 1
    let directUrl = '';
    if (ep === 1) {
      try {
        const r1 = await mb.resolveMedia(aliceSeriesSubjectId, aliceSeriesDetailPath, 1, 1);
        directUrl = r1?.streamUrl || '';
      } catch (_) {}
    }
    s1Episodes.push({
      id: `mb-s-${aliceSeriesSubjectId}_s1_e${ep}`,
      episode: ep,
      episodeNumber: ep,
      season: 1,
      seasonNumber: 1,
      title: `Episode ${ep}`,
      duration: '65m',
      streamUrl: streamUrl,
      directStreamUrl: directUrl || streamUrl,
      servers: [
        { name: 'Server 1 (Direct Fast CDN 1080p)', url: directUrl || streamUrl, quality: '1080p', audio: 'Korean + Bangla Sub', isDirect: true },
        { name: 'Server 2 (Auto-Renewing 1080p)', url: streamUrl, quality: '1080p', audio: 'Korean (Original)', isDirect: true }
      ]
    });
  }

  const aliceSeries = {
    id: `mb-s-${aliceSeriesSubjectId}`,
    subjectId: aliceSeriesSubjectId,
    detailPath: aliceSeriesDetailPath,
    title: 'Alice (앨리스)',
    nativeTitle: '앨리스 / Aelliseu',
    year: '2020',
    rating: '7.1',
    imdbRating: '7.1',
    poster: 'https://pbcdnw.aoneroom.com/image/2022/12/01/5fda9d2dc1e8dd267afd22b2d8c879ff.jpg',
    backdrop: 'https://pbcdnw.aoneroom.com/image/2022/12/01/076d79214acf5940a93038bf83acf7cf.jpg',
    cover: 'https://pbcdnw.aoneroom.com/image/2022/12/01/5fda9d2dc1e8dd267afd22b2d8c879ff.jpg',
    genre: 'Drama, Fantasy, Mystery, Sci-Fi',
    category: 'Korean Series',
    industry: 'Korean',
    language: 'Korean',
    dubLanguage: 'Original Audio + Bangla Subtitle',
    hasBanglaSub: true,
    episodesCount: 16,
    seasonsCount: 1,
    description: 'The story of detective Park Jin Gyeom who comes to know about the existence of time travelers while investigating a mysterious murder case. Starring Joo Won and Kim Hee-sun.',
    badgeLeft: 'Trending K-Drama',
    badgeRight: 'Bangla Sub',
    views: 4520,
    streamUrl: `/api/moviebox/stream?id=${aliceSeriesSubjectId}&path=${aliceSeriesDetailPath}&se=1&ep=1`,
    directStreamUrl: s1Episodes[0].directStreamUrl,
    addedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    seasons: [
      {
        season: 1,
        seasonNumber: 1,
        title: 'Season 1',
        name: 'Season 1',
        episodesCount: 16,
        episodes: s1Episodes
      }
    ],
    episodes: s1Episodes,
    isCustom: true,
    type: 'series'
  };

  // 2. Add Alice (2022 Movie)
  const aliceMovieSubjectId = '8922850033385488856';
  const aliceMovieDetailPath = 'alice-sodJQBmK8Da';
  let movieDirectUrl = '';
  try {
    const rMovie = await mb.resolveMedia(aliceMovieSubjectId, aliceMovieDetailPath, 0, 0);
    movieDirectUrl = rMovie?.streamUrl || '';
  } catch (_) {}

  const aliceMovie = {
    id: `mb-m-${aliceMovieSubjectId}`,
    subjectId: aliceMovieSubjectId,
    detailPath: aliceMovieDetailPath,
    title: 'Alice (2022)',
    year: '2022',
    rating: '5.7',
    imdbRating: '5.7',
    poster: 'https://pbcdnw.aoneroom.com/image/2026/01/26/8298ca3a4dcd6a9af743c8958502a4f6.jpg',
    backdrop: 'https://pbcdnw.aoneroom.com/image/2023/03/23/93e52d0848dd3b525a75b8a26ffd76df.jpg',
    cover: 'https://pbcdnw.aoneroom.com/image/2026/01/26/8298ca3a4dcd6a9af743c8958502a4f6.jpg',
    genre: 'Crime, Drama, Thriller',
    duration: '1h 40m',
    category: 'Hollywood Movies',
    industry: 'Hollywood',
    language: 'English',
    dubLanguage: 'English + Bangla Subtitle',
    hasBanglaSub: true,
    description: 'A slave in the antebellum South escapes her secluded plantation only to discover a shocking reality that lies beyond the tree line.',
    badgeLeft: 'Hollywood',
    badgeRight: 'Bangla Sub',
    views: 2980,
    streamUrl: `/api/moviebox/stream?id=${aliceMovieSubjectId}&path=${aliceMovieDetailPath}&se=0&ep=0`,
    directStreamUrl: movieDirectUrl || `/api/moviebox/stream?id=${aliceMovieSubjectId}&path=${aliceMovieDetailPath}&se=0&ep=0`,
    servers: [
      { name: 'Server 1 (Direct Fast CDN 1080p)', url: movieDirectUrl || `/api/moviebox/stream?id=${aliceMovieSubjectId}&path=${aliceMovieDetailPath}&se=0&ep=0`, quality: '1080p', audio: 'English', isDirect: true },
      { name: 'Server 2 (Auto-Renewing 1080p)', url: `/api/moviebox/stream?id=${aliceMovieSubjectId}&path=${aliceMovieDetailPath}&se=0&ep=0`, quality: '1080p', audio: 'English', isDirect: true }
    ],
    addedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    isCustom: true,
    type: 'movie'
  };

  // Remove any old duplicates
  content.series = (content.series || []).filter(s => s.id !== aliceSeries.id && s.subjectId !== aliceSeriesSubjectId);
  content.series.unshift(aliceSeries); // add to top of series

  content.movies = (content.movies || []).filter(m => m.id !== aliceMovie.id && m.subjectId !== aliceMovieSubjectId);
  content.movies.unshift(aliceMovie); // add to top of movies

  fs.writeFileSync(contentPath, JSON.stringify(content, null, 2));
  fs.writeFileSync(backupPath, JSON.stringify(content, null, 2));

  console.log('Successfully added Alice series (16 eps) and Alice movie to content.json!');
})();
