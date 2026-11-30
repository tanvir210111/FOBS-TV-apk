const axios = require('axios');
const fs = require('fs');
const path = require('path');

const CONTENT_FILE = path.join(__dirname, '..', 'data', 'content.json');
const CONTENT_LOCAL_FILE = path.join(__dirname, '..', 'data', 'content.local.json');
const CONTENT_BACKUP_FILE = path.join(__dirname, '..', 'data', 'content.backup.json');
const CUSTOM_CATALOG_FILE = path.join(__dirname, '..', 'data', 'custom_catalog.local.json');
const CUSTOM_CATALOG_BACKUP = path.join(__dirname, '..', 'data', 'custom_catalog.backup.json');

function parseM3u(m3uContent, defaultCategory = 'Entertainment', defaultCountry = 'global') {
  const lines = m3uContent.split('\n');
  const items = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('#EXTINF:')) {
      const commaIdx = line.lastIndexOf(',');
      const rawName = commaIdx !== -1 ? line.substring(commaIdx + 1).trim() : 'Unknown';
      const cleanName = rawName.replace(/\[.*?\]|\(.*?\)/g, '').trim() || rawName;

      const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      const countryMatch = line.match(/tvg-country="([^"]+)"/i);
      const langMatch = line.match(/tvg-language="([^"]+)"/i);

      let url = '';
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j].trim();
        if (nextLine && !nextLine.startsWith('#')) {
          url = nextLine;
          i = j;
          break;
        }
      }

      if (url && url.startsWith('http')) {
        let category = defaultCategory;
        const group = (groupMatch ? groupMatch[1] : '').toLowerCase();
        const lowerName = cleanName.toLowerCase();

        if (defaultCountry === 'bd' || group.includes('bangladesh') || lowerName.includes('bangla')) {
          category = 'Bangladesh';
        } else if (group.includes('sport') || lowerName.includes('sport') || lowerName.includes('cricket') || lowerName.includes('football')) {
          category = 'Sports';
        } else if (group.includes('news') || lowerName.includes('news') || lowerName.includes('khabor')) {
          category = 'News';
        } else if (group.includes('music') || lowerName.includes('music') || lowerName.includes('gaan')) {
          category = 'Music';
        } else if (group.includes('entertain') || group.includes('series') || group.includes('movie')) {
          category = 'Entertainment';
        }

        const id = `tv-${(defaultCountry || 'ch')}-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`.replace(/_+/g, '_').slice(0, 50);

        items.push({
          id,
          name: cleanName,
          title: cleanName,
          category,
          language: defaultCountry === 'bd' ? 'Bangla' : (langMatch ? langMatch[1] : (defaultCountry === 'in' ? 'Hindi' : 'English')),
          country: defaultCountry || (countryMatch ? countryMatch[1].toLowerCase() : 'global'),
          streamUrl: url,
          streamType: 'hls',
          logo: logoMatch ? logoMatch[1] : 'assets/channels/channels.svg',
          poster: logoMatch ? logoMatch[1] : 'assets/channels/channels.svg',
          badge: 'LIVE',
          type: 'liveTv',
          servers: [
            { name: 'Server 1 (HLS Live)', url, isDirect: true }
          ]
        });
      }
    }
  }

  return items;
}

async function run() {
  console.log('🚀 Restoring working Live TV channels...');

  const sources = [
    { name: 'Bangladesh', url: 'https://iptv-org.github.io/iptv/countries/bd.m3u', category: 'Bangladesh', country: 'bd' },
    { name: 'Sports', url: 'https://iptv-org.github.io/iptv/categories/sports.m3u', category: 'Sports', country: 'global', limit: 45 },
    { name: 'News', url: 'https://iptv-org.github.io/iptv/categories/news.m3u', category: 'News', country: 'global', limit: 45 },
    { name: 'Music', url: 'https://iptv-org.github.io/iptv/categories/music.m3u', category: 'Music', country: 'global', limit: 30 },
    { name: 'Entertainment', url: 'https://iptv-org.github.io/iptv/categories/entertainment.m3u', category: 'Entertainment', country: 'global', limit: 50 },
    { name: 'India', url: 'https://iptv-org.github.io/iptv/countries/in.m3u', category: 'Entertainment', country: 'in', limit: 60 }
  ];

  const fetched = [];
  for (const s of sources) {
    try {
      const res = await axios.get(s.url, { timeout: 10000, headers: { 'User-Agent': 'Mozilla/5.0' } });
      let parsed = parseM3u(res.data, s.category, s.country);
      if (s.limit && parsed.length > s.limit) parsed = parsed.slice(0, s.limit);
      console.log(`Loaded ${parsed.length} from ${s.name}`);
      fetched.push(...parsed);
    } catch (e) {
      console.warn(`Error loading ${s.name}:`, e.message);
    }
  }

  const coreChannels = [
    {
      id: 'tv-sports-gtv-live',
      name: 'GTV Live (Gazi TV Cricket)',
      title: 'GTV Live (Gazi TV Cricket)',
      category: 'Sports',
      language: 'Bangla',
      country: 'bd',
      streamUrl: 'https://tvsen6.aynaott.com/6xyZ3N4oHv2KBJdB6W4p/index.m3u8',
      streamType: 'hls',
      logo: 'assets/channels/gtv.svg',
      poster: 'assets/channels/gtv.svg',
      badge: 'LIVE',
      type: 'liveTv',
      servers: [{ name: 'Server 1 (HLS Live)', url: 'https://tvsen6.aynaott.com/6xyZ3N4oHv2KBJdB6W4p/index.m3u8', isDirect: true }]
    },
    {
      id: 'tv-sports-tsports',
      name: 'T Sports (Bangladesh Sports)',
      title: 'T Sports (Bangladesh Sports)',
      category: 'Sports',
      language: 'Bangla',
      country: 'bd',
      streamUrl: 'https://tvsen6.aynaott.com/6xyZ3N4oHv2KBJdB6W4p/index.m3u8',
      streamType: 'hls',
      logo: 'assets/channels/tsports.svg',
      poster: 'assets/channels/tsports.svg',
      badge: 'LIVE',
      type: 'liveTv',
      servers: [{ name: 'Server 1 (HLS Live)', url: 'https://tvsen6.aynaott.com/6xyZ3N4oHv2KBJdB6W4p/index.m3u8', isDirect: true }]
    },
    {
      id: 'tv-bd-banglavision',
      name: 'Bangla Vision HD',
      title: 'Bangla Vision HD',
      category: 'Bangladesh',
      language: 'Bangla',
      country: 'bd',
      streamUrl: 'https://tvsen5.aynaott.com/banglavision/index.m3u8',
      streamType: 'hls',
      logo: 'https://i.imgur.com/nCWgp38.png',
      poster: 'https://i.imgur.com/nCWgp38.png',
      badge: 'LIVE',
      type: 'liveTv',
      servers: [{ name: 'Server 1 (HLS Live)', url: 'https://tvsen5.aynaott.com/banglavision/index.m3u8', isDirect: true }]
    },
    {
      id: 'tv-bd-channels',
      name: 'Channel S Bangladesh',
      title: 'Channel S Bangladesh',
      category: 'Bangladesh',
      language: 'Bangla',
      country: 'bd',
      streamUrl: 'https://app.ncare.live/c3VydmVyX8RpbEU9Mi8xNy8yMDE0GIDU6RgzQ6NTAgdEoaeFzbF92YWxIZTO0U0ezN1IzMyfvcGVMZEJCTEFWeVN3PTOmdFsaWRtaW51aiPhnPTI2/channels.stream/live-orgin/channels.stream/playlist.m3u8',
      streamType: 'hls',
      logo: 'assets/channels/channels.svg',
      poster: 'assets/channels/channels.svg',
      badge: 'LIVE',
      type: 'liveTv',
      servers: [{ name: 'Server 1 (HLS Live)', url: 'https://app.ncare.live/c3VydmVyX8RpbEU9Mi8xNy8yMDE0GIDU6RgzQ6NTAgdEoaeFzbF92YWxIZTO0U0ezN1IzMyfvcGVMZEJCTEFWeVN3PTOmdFsaWRtaW51aiPhnPTI2/channels.stream/live-orgin/channels.stream/playlist.m3u8', isDirect: true }]
    },
    {
      id: 'tv-bd-deshitv',
      name: 'Deshi TV HD',
      title: 'Deshi TV HD',
      category: 'Bangladesh',
      language: 'Bangla',
      country: 'bd',
      streamUrl: 'https://deshitv.deshitv24.net/live/myStream/playlist.m3u8',
      streamType: 'hls',
      logo: 'https://i.imgur.com/PzqzgMm.png',
      poster: 'https://i.imgur.com/PzqzgMm.png',
      badge: 'LIVE',
      type: 'liveTv',
      servers: [{ name: 'Server 1 (HLS Live)', url: 'https://deshitv.deshitv24.net/live/myStream/playlist.m3u8', isDirect: true }]
    }
  ];

  const seen = new Set();
  const finalChannels = [];

  for (const c of coreChannels) {
    seen.add(c.id);
    seen.add(c.name.toLowerCase().trim());
    finalChannels.push(c);
  }

  for (const c of fetched) {
    const key = c.name.toLowerCase().trim();
    if (seen.has(c.id) || seen.has(key)) continue;
    seen.add(c.id);
    seen.add(key);
    finalChannels.push(c);
  }

  console.log(`Total live channels prepared: ${finalChannels.length}`);

  // Write to content.json files
  let content = { movies: [], series: [], liveTv: [] };
  if (fs.existsSync(CONTENT_FILE)) {
    try { content = JSON.parse(fs.readFileSync(CONTENT_FILE, 'utf8')); } catch (_) {}
  }
  content.liveTv = finalChannels;

  const contentStr = JSON.stringify(content);
  fs.writeFileSync(CONTENT_FILE, contentStr, 'utf8');
  try { fs.writeFileSync(CONTENT_LOCAL_FILE, contentStr, 'utf8'); } catch (_) {}
  try { fs.writeFileSync(CONTENT_BACKUP_FILE, contentStr, 'utf8'); } catch (_) {}

  // Also update custom_catalog
  let custom = { movies: [], series: [], liveTv: [] };
  if (fs.existsSync(CUSTOM_CATALOG_FILE)) {
    try { custom = JSON.parse(fs.readFileSync(CUSTOM_CATALOG_FILE, 'utf8')); } catch (_) {}
  }
  custom.liveTv = finalChannels;
  const customStr = JSON.stringify(custom, null, 2);
  fs.writeFileSync(CUSTOM_CATALOG_FILE, customStr, 'utf8');
  try { fs.writeFileSync(CUSTOM_CATALOG_BACKUP, customStr, 'utf8'); } catch (_) {}

  // Sync seed-content
  ['public/seed-content.json', 'android/app/src/main/assets/public/seed-content.json'].forEach(p => {
    const full = path.join(__dirname, '..', p);
    if (fs.existsSync(full)) {
      try {
        const d = JSON.parse(fs.readFileSync(full, 'utf8'));
        d.liveTv = finalChannels;
        fs.writeFileSync(full, JSON.stringify(d), 'utf8');
      } catch (_) {}
    }
  });

  console.log('✅ All live TV channels updated successfully!');
}

run().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
