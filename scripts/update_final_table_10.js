const fs = require('fs');
const path = require('path');
const mb = require('../services/movieboxService');

(async () => {
  const contentPath = path.join(__dirname, '..', 'data', 'content.json');
  const backupPath = path.join(__dirname, '..', 'data', 'content.backup.json');
  const content = JSON.parse(fs.readFileSync(contentPath, 'utf8'));

  const ftHindi = (content.series || []).find(s => String(s.subjectId) === '3292762350108954536' || String(s.id).includes('3292762350108954536'));

  if (ftHindi) {
    if (!ftHindi.seasons || ftHindi.seasons.length === 0) {
      ftHindi.seasons = [{ seasonNumber: 1, season: 1, title: 'Season 1', episodesCount: 10, episodes: [] }];
    }
    const s1 = ftHindi.seasons[0];
    s1.episodesCount = 10;
    ftHindi.episodesCount = 10;

    for (let ep = 1; ep <= 10; ep++) {
      let existingEp = (s1.episodes || []).find(e => (e.episodeNumber || e.episode) === ep);
      console.log('Resolving Ep ' + ep + ' ...');
      const r = await mb.resolveMedia('3292762350108954536', 'final-table-hindi-OjBf6HXSeV3', 1, ep, { forceRefresh: true });
      const streamUrl = '/api/moviebox/stream?id=3292762350108954536&path=final-table-hindi-OjBf6HXSeV3&se=1&ep=' + ep;
      const directUrl = r?.streamUrl || '';

      if (!existingEp) {
        existingEp = {
          id: 'mb-s-3292762350108954536_s1_e' + ep,
          episode: ep,
          episodeNumber: ep,
          season: 1,
          seasonNumber: 1,
          title: 'Episode ' + ep,
          streamUrl: streamUrl,
          directStreamUrl: directUrl,
          duration: '55m',
          servers: [
            { name: 'Server 1 (Direct Fast CDN)', url: directUrl, quality: '1080p', audio: 'Hindi', isDirect: true },
            { name: 'Server 2 (Auto-Renewing 1080p)', url: streamUrl, quality: '1080p', audio: 'Hindi', isDirect: true }
          ]
        };
        s1.episodes.push(existingEp);
      } else {
        existingEp.streamUrl = streamUrl;
        if (directUrl) existingEp.directStreamUrl = directUrl;
        if (!existingEp.servers || existingEp.servers.length === 0) {
          existingEp.servers = [
            { name: 'Server 1 (Direct Fast CDN)', url: directUrl, quality: '1080p', audio: 'Hindi', isDirect: true },
            { name: 'Server 2 (Auto-Renewing 1080p)', url: streamUrl, quality: '1080p', audio: 'Hindi', isDirect: true }
          ];
        }
      }
    }
    s1.episodes.sort((a, b) => (a.episode || a.episodeNumber) - (b.episode || b.episodeNumber));
    ftHindi.episodes = s1.episodes;
    console.log('Final Table Hindi now has episodes:', s1.episodes.length);
  }

  fs.writeFileSync(contentPath, JSON.stringify(content, null, 2));
  fs.writeFileSync(backupPath, JSON.stringify(content, null, 2));
  console.log('Saved to content.json and content.backup.json successfully!');
})();
