const fs = require('fs');
const path = require('path');

const contentFiles = [
  path.join(__dirname, '..', 'data', 'content.json'),
  path.join(__dirname, '..', 'data', 'content.backup.json')
];

const ALL_EPS = [
  { id: 'mb-s-579116273137862480_s1_e1', episode: 1, season: 1, title: 'Episode 1', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=1' },
  { id: 'mb-s-579116273137862480_s1_e2', episode: 2, season: 1, title: 'Episode 2', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=2' },
  { id: 'mb-s-579116273137862480_s1_e3', episode: 3, season: 1, title: 'Episode 3', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=3' },
  { id: 'mb-s-579116273137862480_s1_e4', episode: 4, season: 1, title: 'Episode 4', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=4' },
  { id: 'mb-s-579116273137862480_s1_e5', episode: 5, season: 1, title: 'Episode 5', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=5' },
  { id: 'mb-s-579116273137862480_s1_e6', episode: 6, season: 1, title: 'Episode 6', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=6' },
  { id: 'mb-s-579116273137862480_s1_e7', episode: 7, season: 1, title: 'Episode 7', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=7' },
  { id: 'mb-s-579116273137862480_s1_e8', episode: 8, season: 1, title: 'Episode 8', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=8' },
  { id: 'mb-s-579116273137862480_s1_e9', episode: 9, season: 1, title: 'Episode 9', streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=9' }
];

for (const cPath of contentFiles) {
  if (!fs.existsSync(cPath)) continue;
  const content = JSON.parse(fs.readFileSync(cPath, 'utf8'));
  const tre = (content.series || []).find(s => s.id === 'mb-s-579116273137862480');
  if (tre) {
    tre.episodes = ALL_EPS;
    tre.episodesCount = 9;
    tre.totalEpisodes = 9;
    tre.duration = '9 Episodes';
    tre.badgeBottom = '9 Episodes';
    if (!tre.seasons || !tre.seasons[0]) {
      tre.seasons = [{
        seasonNumber: 1,
        season: 1,
        title: 'Season 1',
        name: 'Season 1',
        year: '2026',
        episodesCount: 9,
        episodes: ALL_EPS
      }];
    } else {
      tre.seasons[0].episodes = ALL_EPS;
      tre.seasons[0].episodesCount = 9;
    }
  }
  if (content.featured && (content.featured.id === 'mb-s-579116273137862480' || (content.featured.title && content.featured.title.toLowerCase().includes('remarried empress') && !content.featured.title.includes('Hindi')))) {
    content.featured = JSON.parse(JSON.stringify(tre));
  }
  fs.writeFileSync(cPath, JSON.stringify(content, null, 2), 'utf8');
  console.log(`Updated all 9 episodes in ${cPath}`);
}
