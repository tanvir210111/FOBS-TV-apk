const fs = require('fs');
const path = require('path');
const https = require('https');

function srtToVtt(srt) {
  return 'WEBVTT\n\n' + srt.trim()
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
}

function downloadUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return downloadUrl(res.headers.location).then(resolve).catch(reject);
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

async function main() {
  console.log('=== Step 1: Processing Subtitle for The Remarried Empress Ep 9 ===');
  const sourceSrtPath = path.join(__dirname, '..', 'TRE', 'The.Remarried.Empress.S01E09.BSUB.srt');
  if (!fs.existsSync(sourceSrtPath)) {
    throw new Error(`Source SRT not found at: ${sourceSrtPath}`);
  }

  const srtContent = fs.readFileSync(sourceSrtPath, 'utf8');
  const vttContent = srtToVtt(srtContent);

  const targets = [
    { dir: path.join(__dirname, '..', 'public', 'subtitles'), srt: 'the_remarried_empress_s1_ep9_fobs.srt', vtt: 'the_remarried_empress_s1_ep9_fobs.vtt' },
    { dir: path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'public', 'subtitles'), srt: 'the_remarried_empress_s1_ep9_fobs.srt', vtt: 'the_remarried_empress_s1_ep9_fobs.vtt' }
  ];

  for (const t of targets) {
    if (!fs.existsSync(t.dir)) fs.mkdirSync(t.dir, { recursive: true });
    fs.writeFileSync(path.join(t.dir, t.srt), srtContent, 'utf8');
    fs.writeFileSync(path.join(t.dir, t.vtt), vttContent, 'utf8');
    console.log(`Saved FOBS Bangla sub to: ${path.join(t.dir, t.vtt)}`);
  }

  console.log('=== Step 2: Fetching English Subtitle for Ep 9 ===');
  const enSubUrl = 'https://cacdn.hakunaymatata.com/subtitle/0b851ecf8215b73fc74eb5f1bb9e75bf.srt?Policy=eyJTdGF0ZW1lbnQiOlt7IlJlc291cmNlIjoiaHR0cHM6Ly9jYWNkbi5oYWt1bmF5bWF0YXRhLmNvbS9zdWJ0aXRsZS8qIiwiQ29uZGl0aW9uIjp7IkRhdGVMZXNzVGhhbiI6eyJBV1M6RXBvY2hUaW1lIjoxNzk2MjMyNjUwfX19XX0_&Signature=izh7LVb5G5oA22UM6UybMQOAxXM8dmdqB0qFu71-mDKYn6o3iRvC6ctMMkGitJ9Koq-v-lQsBhAIAD96ItMzoW1-G6-mEG9Y84DrHhItNYz54ZqHXv0hyDMdDSovV3jWm-hAQMzvCun8Ms11Tb4tXlSU6qfeYI~zbjfUrI4pjzvtunGHdEfzWC-C~Wt2dOE16cUSPLB7en0KYKypdCIcBWYtg-ohPrO1KaoS4K-P0NAKsYhINWNFJXDo7vzINWp1RFU17rHTSAUqV3pPCt3ol-kbV8Uys9drAdNG4fN-m5D5k~w2J006rY9Xg2lWZCEu~siDjj31K8sF4RO~tidWcg__&Key-Pair-Id=KMHN1LQ1HEUPL';
  
  try {
    const enSrt = await downloadUrl(enSubUrl);
    if (enSrt && enSrt.includes('-->')) {
      const enVtt = srtToVtt(enSrt);
      for (const t of targets) {
        fs.writeFileSync(path.join(t.dir, 'the_remarried_empress_s1_ep9_en.vtt'), enVtt, 'utf8');
        console.log(`Saved English sub to: ${path.join(t.dir, 'the_remarried_empress_s1_ep9_en.vtt')}`);
      }
    }
  } catch (err) {
    console.warn('Could not fetch EN sub from Moviebox, will generate fallback:', err.message);
  }

  console.log('=== Step 3: Updating data/content.json & data/content.backup.json ===');
  const ep9 = {
    id: 'mb-s-579116273137862480_s1_e9',
    episode: 9,
    season: 1,
    title: 'Episode 9',
    streamUrl: '/api/moviebox/stream?id=579116273137862480&path=the-remarried-empress-aVOAhKemMG&se=1&ep=9'
  };

  const contentFiles = [
    path.join(__dirname, '..', 'data', 'content.json'),
    path.join(__dirname, '..', 'data', 'content.backup.json')
  ];

  for (const cPath of contentFiles) {
    if (!fs.existsSync(cPath)) continue;
    const content = JSON.parse(fs.readFileSync(cPath, 'utf8'));
    const treSeries = (content.series || []).find(s => s.id === 'mb-s-579116273137862480');
    if (treSeries) {
      if (!treSeries.episodes) treSeries.episodes = [];
      const existingIdx = treSeries.episodes.findIndex(e => e.episode === 9);
      if (existingIdx !== -1) {
        treSeries.episodes[existingIdx] = ep9;
      } else {
        treSeries.episodes.push(ep9);
      }
      treSeries.episodes.sort((a, b) => a.episode - b.episode);
      treSeries.episodesCount = treSeries.episodes.length;
      treSeries.totalEpisodes = treSeries.episodes.length;
      treSeries.duration = `${treSeries.episodes.length} Episodes`;
      treSeries.badgeBottom = `${treSeries.episodes.length} Episodes`;

      if (treSeries.seasons && treSeries.seasons[0]) {
        if (!treSeries.seasons[0].episodes) treSeries.seasons[0].episodes = [];
        const sExisting = treSeries.seasons[0].episodes.findIndex(e => e.episode === 9);
        if (sExisting !== -1) {
          treSeries.seasons[0].episodes[sExisting] = ep9;
        } else {
          treSeries.seasons[0].episodes.push(ep9);
        }
        treSeries.seasons[0].episodes.sort((a, b) => a.episode - b.episode);
        treSeries.seasons[0].episodesCount = treSeries.seasons[0].episodes.length;
      }
    }

    if (content.featured && content.featured.id === 'mb-s-579116273137862480') {
      content.featured = JSON.parse(JSON.stringify(treSeries));
    }

    fs.writeFileSync(cPath, JSON.stringify(content, null, 2), 'utf8');
    console.log(`Updated episodes in ${cPath}`);
  }

  console.log('=== Step 4: Updating data/ongoing.json & backup ===');
  const ongoingFiles = [
    path.join(__dirname, '..', 'data', 'ongoing.json'),
    path.join(__dirname, '..', 'data', 'ongoing.backup.json')
  ];

  for (const ogPath of ongoingFiles) {
    if (!fs.existsSync(ogPath)) continue;
    const ogList = JSON.parse(fs.readFileSync(ogPath, 'utf8'));
    const item = ogList.find(x => x.id === 'mb-s-579116273137862480');
    if (item) {
      item.badgeBottom = '9 Episodes';
      item.badgeLeft = 'Ongoing';
      item.badgeRight = 'Original Audio + Bangla Subtitle';
      fs.writeFileSync(ogPath, JSON.stringify(ogList, null, 2), 'utf8');
      console.log(`Updated ${ogPath} badgeBottom to 9 Episodes`);
    }
  }

  console.log('=== All files updated successfully! ===');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
