const fs = require('fs');

const fireflyObj = {
  "id": "mb-s-1919791573009582696",
  "subjectId": "1919791573009582696",
  "detailPath": "",
  "title": "Firefly Wedding [Hindi]",
  "year": "2026",
  "rating": "8.9",
  "imdbRating": "8.9",
  "poster": "https://image.tmdb.org/t/p/w500/954dt0dTqoUhIW0EvMFZ0KvVQmk.jpg",
  "backdrop": "https://image.tmdb.org/t/p/original/3zmB6PLnjf7rNNC2lnvinQtlJMx.jpg",
  "cover": "https://image.tmdb.org/t/p/original/3zmB6PLnjf7rNNC2lnvinQtlJMx.jpg",
  "duration": "12 Episodes",
  "streamUrl": "/api/moviebox/stream?id=1919791573009582696&path=&se=1&ep=1",
  "servers": [
    {
      "name": "Server 1 (Hindi Dub)",
      "url": "/api/moviebox/stream?id=1919791573009582696&path=&se=1&ep=1",
      "quality": "1080p",
      "isDirect": true
    }
  ],
  "episodesCount": 12,
  "category": "Anime Series (Hindi Dub)",
  "industry": "Anime",
  "language": "Hindi",
  "dubLanguage": "Hindi",
  "isHindi": true,
  "audioTracks": [
    "Hindi dub",
    "Original Audio"
  ],
  "selectedAudio": "Hindi dub",
  "seasonsCount": 1,
  "addedAt": "2026-11-26T01:24:00.930Z",
  "updatedAt": "2026-11-26T01:22:54.302Z",
  "lastEpisodeAddedAt": "2026-11-26T01:22:54.302Z",
  "createdAt": "2026-11-26T01:24:00.930Z",
  "releaseDate": "2026-01-01",
  "originalReleaseDate": "2026-01-01",
  "badgeLeft": "Anime",
  "badgeRight": "Hindi Dub",
  "views": 1250,
  "description": "Firefly Wedding [Hindi] - 12 Episodes streaming in HD on FOBS TV with Hindi Dub.",
  "isCustom": true,
  "genre": "Anime, Romance, Drama",
  "overview": "Firefly Wedding [Hindi] - 12 Episodes streaming in HD on FOBS TV with Hindi Dub.",
  "type": "series"
};

const ffEps = Array.from({ length: 12 }, (_, i) => ({
  id: `mb-s-1919791573009582696_s1_e${i + 1}`,
  number: String(i + 1).padStart(2, '0'),
  episode: i + 1,
  season: 1,
  title: `Episode ${i + 1}`,
  duration: '45 min',
  still: 'https://image.tmdb.org/t/p/w500/954dt0dTqoUhIW0EvMFZ0KvVQmk.jpg',
  streamUrl: i === 0 
    ? 'https://bcdnxw.hakunaymatata.com/bt/9bc7fa71f44bfced4975806bc6ff341b.mp4?sign=8663b958ce0649544f5d4b4e34df9712&t=1795653671'
    : `/api/moviebox/stream?id=1919791573009582696&path=&se=1&ep=${i + 1}`
}));
fireflyObj.episodes = ffEps;
fireflyObj.seasons = [{
  seasonNumber: 1,
  season: 1,
  name: 'Season 1',
  title: 'Season 1',
  year: '2026',
  episodesCount: 12,
  episodes: ffEps
}];

function applyUpdates(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);
  const isArray = Array.isArray(data);
  const seriesList = isArray ? data : (data.series || data.items || []);

  // Update or insert Firefly
  const ffIdx = seriesList.findIndex(s => s.id === fireflyObj.id || /firefly wedding/i.test(s.title));
  if (ffIdx >= 0) {
    seriesList[ffIdx] = { ...seriesList[ffIdx], ...fireflyObj };
    console.log(`Updated Firefly Wedding in ${filePath}`);
  } else {
    seriesList.unshift(fireflyObj);
    console.log(`Added Firefly Wedding to ${filePath}`);
  }

  // Update Mouse
  const mouse = seriesList.find(s => s.id === 'mb-s-7573592610930312192' || /mouse \(mousetrap\)/i.test(s.title));
  if (mouse) {
    mouse.title = 'Mouse (Mousetrap) [Hindi]';
    mouse.dubLanguage = 'Hindi';
    mouse.isHindi = true;
    mouse.selectedAudio = 'Hindi dub';
    mouse.badgeRight = 'Hindi Dub';
    mouse.subjectId = '7573592610930312192';
    mouse.detailPath = 'mousetrap-hindi-CXwu23l8t19';
    mouse.audioTracks = ['Hindi dub', 'Original Audio'];
    const mouseEps = Array.from({ length: 20 }, (_, i) => ({
      id: `mb-s-7573592610930312192_s1_e${i + 1}`,
      number: String(i + 1).padStart(2, '0'),
      episode: i + 1,
      season: 1,
      title: `Episode ${i + 1}`,
      streamUrl: `/api/moviebox/stream?id=7573592610930312192&path=mousetrap-hindi-CXwu23l8t19&se=1&ep=${i + 1}`
    }));
    mouse.episodes = mouseEps;
    mouse.episodesCount = 20;
    mouse.totalEpisodes = 20;
    mouse.seasons = [{
      seasonNumber: 1,
      season: 1,
      name: 'Season 1',
      title: 'Season 1',
      year: '2021',
      episodesCount: 20,
      episodes: mouseEps
    }];
    console.log(`Updated Mouse in ${filePath}`);
  }

  // Update Remarried Empress
  const tre = seriesList.find(s => s.id === 'mb-s-579116273137862480' || (s.title && s.title.toLowerCase().includes('remarried empress') && !s.title.toLowerCase().includes('hindi')));
  if (tre) {
    const treEps = [
      { id: 'mb-s-579116273137862480_s1_e1', episode: 1, season: 1, title: 'Episode 1', number: '01', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=1' },
      { id: 'mb-s-579116273137862480_s1_e2', episode: 2, season: 1, title: 'Episode 2', number: '02', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=2' },
      { id: 'mb-s-579116273137862480_s1_e3', episode: 3, season: 1, title: 'Episode 3', number: '03', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=3' },
      { id: 'mb-s-579116273137862480_s1_e4', episode: 4, season: 1, title: 'Episode 4', number: '04', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=4' },
      { id: 'mb-s-579116273137862480_s1_e5', episode: 5, season: 1, title: 'Episode 5', number: '05', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=5' },
      { id: 'mb-s-579116273137862480_s1_e6', episode: 6, season: 1, title: 'Episode 6', number: '06', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=6' },
      { id: 'mb-s-579116273137862480_s1_e7', episode: 7, season: 1, title: 'Episode 7', number: '07', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=7' },
      { id: 'mb-s-579116273137862480_s1_e8', episode: 8, season: 1, title: 'Episode 8', number: '08', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=8' },
      { id: 'mb-s-579116273137862480_s1_e9', episode: 9, season: 1, title: 'Episode 9', number: '09', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=9' },
      { id: 'mb-s-579116273137862480_s1_e10', episode: 10, season: 1, title: 'Episode 10', number: '10', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=10' }
    ];
    tre.episodes = treEps;
    tre.episodesCount = 10;
    tre.totalEpisodes = 10;
    tre.seasons = [{
      seasonNumber: 1,
      season: 1,
      name: 'Season 1',
      title: 'Season 1',
      year: '2026',
      episodesCount: 10,
      episodes: treEps
    }];
    console.log(`Updated Remarried Empress in ${filePath}`);
  }

  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

applyUpdates('data/content.json');
applyUpdates('data/custom_catalog.local.json');
console.log('Finished updating local catalogs successfully.');
