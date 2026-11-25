const fs = require('fs');

const content = JSON.parse(fs.readFileSync('data/content.json', 'utf8'));

const subjectId = '7573592610930312192';
const detailPath = 'mousetrap-hindi-CXwu23l8t19';

const episodes = [];
for (let i = 1; i <= 10; i++) {
  episodes.push({
    id: `mb-s-${subjectId}_s1_e${i}`,
    number: String(i).padStart(2, '0'),
    episode: i,
    season: 1,
    title: `Episode ${i}`,
    duration: '56 min',
    still: 'https://image.tmdb.org/t/p/w500/2mwgHfOyrFrmvozjFoEXHRdfGhv.jpg',
    stillPath: 'https://image.tmdb.org/t/p/w500/2mwgHfOyrFrmvozjFoEXHRdfGhv.jpg',
    streamUrl: `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath)}&se=1&ep=${i}`,
    servers: [
      {
        name: 'Server 1 (Hindi Dub - Auto-Renewing 1080p)',
        url: `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath)}&se=1&ep=${i}`,
        quality: '1080p',
        audio: 'Hindi dub'
      }
    ]
  });
}

const seriesObj = {
  id: `mb-s-${subjectId}`,
  subjectId: subjectId,
  detailPath: detailPath,
  title: 'Mousetrap [Hindi]',
  originalTitle: '들쥐',
  year: '2026',
  rating: '8.2',
  imdbRating: '8.2',
  poster: 'https://image.tmdb.org/t/p/w500/2mwgHfOyrFrmvozjFoEXHRdfGhv.jpg',
  cover: 'https://image.tmdb.org/t/p/w1280/3bHz9dYSZ5XDxY0zDaBpYgUOhE2.jpg',
  backdrop: 'https://image.tmdb.org/t/p/w1280/3bHz9dYSZ5XDxY0zDaBpYgUOhE2.jpg',
  genre: 'Crime, Drama, Mystery',
  industry: 'Korean',
  category: 'K-Drama (Hindi Dubbed)',
  language: 'Hindi',
  dubLanguage: 'Hindi Dubbed',
  audioTracks: ['Hindi dub'],
  selectedAudio: 'Hindi dub',
  hasBanglaSub: false,
  totalEpisodes: 10,
  episodesCount: 10,
  seasonsCount: 1,
  streamUrl: `/api/moviebox/stream?id=${subjectId}&path=${encodeURIComponent(detailPath)}&se=1&ep=1`,
  seasons: [
    {
      seasonNumber: 1,
      title: 'Season 1',
      name: 'Season 1',
      year: '2026',
      episodesCount: 10,
      episodes: episodes
    }
  ],
  episodes: episodes,
  addedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  lastEpisodeAddedAt: new Date().toISOString(),
  description: 'A reclusive writer wakes to find his identity stolen — and must ally with a ruthless loan shark to reclaim his life from a man known as The Rat.',
  badgeLeft: '1080p FHD',
  badgeRight: 'Hindi Dub',
  isHindi: true,
  isCustom: true
};

content.series = (content.series || []).filter(s => s.id !== seriesObj.id && String(s.subjectId) !== String(subjectId));
content.series.unshift(seriesObj);

// Also remove any movie entry with that id
content.movies = (content.movies || []).filter(m => m.id !== `mb-m-${subjectId}` && String(m.subjectId) !== String(subjectId));

fs.writeFileSync('data/content.json', JSON.stringify(content, null, 2));
console.log('Mousetrap series saved with', seriesObj.episodes.length, 'episodes in data/content.json');
