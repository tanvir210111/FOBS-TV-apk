/**
 * Universal Batch Subtitle Sync & Verification Script
 * Scans all uploaded movies & series episodes, matches Bangla subtitles against
 * MovieBox / official English reference cues using consensus RANSAC alignment,
 * and saves verified offsets to MongoDB/Cloud via dbService.saveSubtitleOffset.
 */
const fs = require('fs');
const path = require('path');
const adminService = require('../services/adminService');
const subtitleService = require('../services/subtitleService');
const movieboxService = require('../services/movieboxService');
const dbService = require('../services/dbService');

(async () => {
  const startedAt = Date.now();
  try {
    if (typeof dbService.initDb === 'function') await dbService.initDb();
    else if (typeof dbService.connect === 'function') await dbService.connect();
  } catch (_) {}

  const content = adminService.readContent();
  const customSubsPath = path.join(__dirname, '..', 'data', 'custom_subtitles.local.json');
  const customSubsMap = fs.existsSync(customSubsPath) ? JSON.parse(fs.readFileSync(customSubsPath, 'utf8')) : {};

  let checked = 0;
  let synced = 0;
  let skipped = 0;

  const syncOne = async ({ item, se = 0, ep = 0 }) => {
    checked++;
    const mediaId = String(item.id || '');
    const subjectId = String(item.subjectId || mediaId.replace(/^mb-[sm]-/, ''));
    const detailPath = item.detailPath || '';
    const title = item.title || '';

    try {
      // Skip if already synced in cloud with non-zero or verified offset
      const existing = await dbService.getSubtitleOffset(mediaId, se, ep).catch(() => 0);
      if (existing && Math.abs(existing) > 0.05) {
        skipped++;
        return;
      }

      // 1. Get reference English cues from MovieBox
      let esubCues = [];
      if (subjectId) {
        const mb = await movieboxService.resolveMedia(subjectId, detailPath, se, ep, { requireCaptions: true }).catch(() => null);
        const enCap = (mb?.captions || []).find(c => (c.language || c.lan || '').toLowerCase().startsWith('en') && c.url)
          || (mb?.captions || []).find(c => (c.language || c.lan || c.lanName || '').toLowerCase().includes('en') && c.url);
        if (enCap && enCap.url) {
          const dl = await subtitleService.downloadSubtitle(enCap.url).catch(() => null);
          esubCues = dl?.cues || [];
        }
      }
      if (esubCues.length < 5) {
        const online = await subtitleService.searchOnlineSubtitles({ title, season: se, episode: ep, year: item.year, type: se > 0 ? 'series' : 'movie' }).catch(() => null);
        const enSub = (online?.english || [])[0];
        if (enSub && enSub.downloadUrl) {
          const dl = await subtitleService.downloadSubtitle(enSub.downloadUrl).catch(() => null);
          esubCues = dl?.cues || [];
        }
      }
      if (esubCues.length < 5) {
        skipped++;
        return;
      }

      // 2. Get Bangla subtitle cues (custom uploaded first, then SubSource/local)
      let bsubCues = [];
      const cList = (customSubsMap[mediaId] || []).filter(s => Number(s.season || 0) === se && Number(s.episode || 0) === ep);
      if (cList.length > 0 && cList[0].url) {
        const localFile = path.join(__dirname, '..', 'public', cList[0].url.replace(/^\/+/, ''));
        if (fs.existsSync(localFile)) {
          bsubCues = subtitleService.parseCues(fs.readFileSync(localFile, 'utf8'));
        }
      }
      if (bsubCues.length < 5) {
        const subs = await subtitleService.getSubtitles({ itemId: mediaId, subjectId, detailPath, title, season: se, episode: ep, year: item.year, type: se > 0 ? 'series' : 'movie' }).catch(() => []);
        const bn = (subs || []).find(s => s && s.langCode === 'bn' && !s.isAi && (s.url || s.downloadUrl));
        if (bn) {
          const u = bn.url || bn.downloadUrl;
          if (u.startsWith('/subtitles/')) {
            const fp = path.join(__dirname, '..', 'public', u.replace(/^\/+/, ''));
            if (fs.existsSync(fp)) bsubCues = subtitleService.parseCues(fs.readFileSync(fp, 'utf8'));
          } else {
            const dl = await subtitleService.downloadSubtitle(u).catch(() => null);
            bsubCues = dl?.cues || [];
          }
        }
      }
      if (bsubCues.length < 5) {
        skipped++;
        return;
      }

      const nonCreditB = bsubCues.filter(c => c && c.text && !subtitleService.isCreditOrNonDialogue(c.text));
      const sampleB = [];
      if (nonCreditB.length <= 60) sampleB.push(...nonCreditB);
      else {
        const step = nonCreditB.length / 60;
        for (let k = 0; k < 60; k++) sampleB.push(nonCreditB[Math.floor(k * step)]);
      }

      const bsubEnLines = await subtitleService.translateBnBatchToEn(sampleB.map(c => c.text));
      const match = subtitleService.findBestSemanticSyncOffset(esubCues, sampleB, bsubEnLines);
      if (match && match.score >= 0.25 && Math.abs(match.offset) <= 600) {
        const finalOffset = Number(match.offset.toFixed(2));
        await dbService.saveSubtitleOffset(mediaId, se, ep, finalOffset);
        synced++;
        console.log(`[SYNCED] ${title} (S${se}E${ep}) -> ${finalOffset}s (score=${match.score.toFixed(2)}, hits=${match.hits || 1})`);
      } else {
        skipped++;
      }
    } catch (_) {
      skipped++;
    }
  };

  for (const m of (content.movies || [])) {
    await syncOne({ item: m, se: 0, ep: 0 });
  }
  for (const s of (content.series || [])) {
    for (const seObj of (s.seasons || [])) {
      const seNum = Number(seObj.seasonNumber || seObj.season || 1);
      for (const epObj of (seObj.episodes || [])) {
        const epNum = Number(epObj.episode || epObj.episodeNumber || epObj.number || 1);
        await syncOne({ item: s, se: seNum, ep: epNum });
      }
    }
  }

  console.log(`UNIVERSAL_SUB_SYNC_DONE checked=${checked} synced=${synced} skipped=${skipped} elapsedMs=${Date.now() - startedAt}`);
  process.exit(0);
})();
