/**
 * FOBS TV - Dedicated M3U Live TV Importer & Official Logo Resolver
 * Replaces all old Live TV channels with filex.m3u (13,650+ channels)
 * Resolves official logos via IPTV-ORG database, local SVG assets, and curated network logos.
 */

const axios = require('axios');
const fs = require('fs');
const path = require('path');

const M3U_URL = 'https://raw.githubusercontent.com/iptvmaxmupro/Iptvmaxm3upro/refs/heads/main/filex.m3u';

const CONTENT_FILE = path.join(__dirname, '..', 'data', 'content.json');
const CONTENT_LOCAL_FILE = path.join(__dirname, '..', 'data', 'content.local.json');
const CONTENT_BACKUP_FILE = path.join(__dirname, '..', 'data', 'content.backup.json');
const CUSTOM_CATALOG_FILE = path.join(__dirname, '..', 'data', 'custom_catalog.local.json');
const CUSTOM_CATALOG_BACKUP = path.join(__dirname, '..', 'data', 'custom_catalog.backup.json');

const CURATED_LOGOS = {
  // Sports
  'starsports': 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d3/Star_Sports_logo_2013.svg/320px-Star_Sports_logo_2013.svg.png',
  'starsports1': 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d3/Star_Sports_logo_2013.svg/320px-Star_Sports_logo_2013.svg.png',
  'sonysports': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Sony_Sports_Network_logo.svg/320px-Sony_Sports_Network_logo.svg.png',
  'sonyten': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Sony_Sports_Network_logo.svg/320px-Sony_Sports_Network_logo.svg.png',
  'tsports': 'assets/channels/tsports.svg',
  'gtv': 'assets/channels/gtv.svg',
  'gazitv': 'assets/channels/gtv.svg',
  'espn': 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/ESPN_wordmark.svg/320px-ESPN_wordmark.svg.png',
  'skysports': 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/30/Sky_Sports_logo_2020.svg/320px-Sky_Sports_logo_2020.svg.png',
  'beinsports': 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e0/BeIN_Sports_logo.svg/320px-BeIN_Sports_logo.svg.png',
  'dazn': 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/DAZN_Logo.svg/320px-DAZN_Logo.svg.png',
  'willow': 'https://upload.wikimedia.org/wikipedia/en/thumb/0/0b/Willow_TV_logo.svg/320px-Willow_TV_logo.svg.png',
  'eurosport': 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f7/Eurosport_2015_logo.svg/320px-Eurosport_2015_logo.svg.png',
  'tntsports': 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/90/TNT_Sports_%28UK%29_logo.svg/320px-TNT_Sports_%28UK%29_logo.svg.png',
  'ptvsports': 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/52/PTV_Sports_logo.svg/320px-PTV_Sports_logo.svg.png',
  'astrocricket': 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/20/Astro_Cricket_logo.svg/320px-Astro_Cricket_logo.svg.png',

  // Entertainment / Movies
  'hbo': 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/de/HBO_logo.svg/320px-HBO_logo.svg.png',
  'cinemax': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/10/Cinemax_2011_logo.svg/320px-Cinemax_2011_logo.svg.png',
  'paramount': 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/75/Paramount_Plus_logo.svg/320px-Paramount_Plus_logo.svg.png',
  'zeecinema': 'https://upload.wikimedia.org/wikipedia/en/thumb/b/b8/Zee_Cinema_logo.svg/320px-Zee_Cinema_logo.svg.png',
  'zeetv': 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a2/Zee_TV_logo_2017.svg/320px-Zee_TV_logo_2017.svg.png',
  'colors': 'https://upload.wikimedia.org/wikipedia/en/thumb/0/00/Colors_TV_logo.svg/320px-Colors_TV_logo.svg.png',
  'colorstv': 'https://upload.wikimedia.org/wikipedia/en/thumb/0/00/Colors_TV_logo.svg/320px-Colors_TV_logo.svg.png',
  'sony': 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/ca/Sony_Entertainment_Television_logo.svg/320px-Sony_Entertainment_Television_logo.svg.png',
  'sonytv': 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/ca/Sony_Entertainment_Television_logo.svg/320px-Sony_Entertainment_Television_logo.svg.png',
  'starplus': 'https://upload.wikimedia.org/wikipedia/en/thumb/e/e0/Star_Plus_logo_2018.svg/320px-Star_Plus_logo_2018.svg.png',
  'starjalsha': 'https://upload.wikimedia.org/wikipedia/en/thumb/6/6b/Star_Jalsha_logo.svg/320px-Star_Jalsha_logo.svg.png',
  'zeebangla': 'https://upload.wikimedia.org/wikipedia/en/thumb/3/36/Zee_Bangla_logo.svg/320px-Zee_Bangla_logo.svg.png',
  'sonyaath': 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/23/Sony_Aath_logo.svg/320px-Sony_Aath_logo.svg.png',
  'sabtv': 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/Sony_SAB_logo.svg/320px-Sony_SAB_logo.svg.png',

  // News
  'somoy': 'assets/channels/somoy.svg',
  'somoytv': 'assets/channels/somoy.svg',
  'ekattor': 'assets/channels/ekattor.svg',
  'ekattortv': 'assets/channels/ekattor.svg',
  'jamuna': 'assets/channels/jamuna.svg',
  'jamunatv': 'assets/channels/jamuna.svg',
  'channel24': 'assets/channels/channel24.svg',
  'dbc': 'assets/channels/dbc.svg',
  'dbctv': 'assets/channels/dbc.svg',
  'independent': 'assets/channels/independent.svg',
  'independenttv': 'assets/channels/independent.svg',
  'aajtak': 'assets/channels/aajtak.svg',
  'abpnews': 'assets/channels/abpnews.svg',
  'abpananda': 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/ABP_Ananda_logo.svg/320px-ABP_Ananda_logo.svg.png',
  'bbc': 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/BBC_Logo_2021.svg/320px-BBC_Logo_2021.svg.png',
  'cnn': 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b1/CNN.svg/320px-CNN.svg.png',
  'aljazeera': 'https://upload.wikimedia.org/wikipedia/en/thumb/f/f2/Al_Jazeera_English_logo.svg/320px-Al_Jazeera_English_logo.svg.png',
  'ndtv': 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/NDTV_logo.svg/320px-NDTV_logo.svg.png',

  // Kids
  'cartoonnetwork': 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/80/Cartoon_Network_2010_logo.svg/320px-Cartoon_Network_2010_logo.svg.png',
  'pogo': 'https://upload.wikimedia.org/wikipedia/en/thumb/2/2f/Pogo_TV_logo.svg/320px-Pogo_TV_logo.svg.png',
  'nickelodeon': 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/72/Nickelodeon_2009_logo.svg/320px-Nickelodeon_2009_logo.svg.png',
  'nick': 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/72/Nickelodeon_2009_logo.svg/320px-Nickelodeon_2009_logo.svg.png',
  'disney': 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d2/Disney_Channel_logo.svg/320px-Disney_Channel_logo.svg.png',
  'duronto': 'assets/channels/duronto.svg',
  'durontotv': 'assets/channels/duronto.svg',

  // Documentary / Infotainment
  'discovery': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1b/Discovery_Channel_2019.svg/320px-Discovery_Channel_2019.svg.png',
  'nationalgeographic': 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6a/National_Geographic_logo.svg/320px-National_Geographic_logo.svg.png',
  'natgeo': 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6a/National_Geographic_logo.svg/320px-National_Geographic_logo.svg.png',
  'animalplanet': 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/7b/Animal_Planet_2018_logo.svg/320px-Animal_Planet_2018_logo.svg.png',
  'history': 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f5/History_Logo.svg/320px-History_Logo.svg.png'
};

function detectCategoryAndCountry(group, name) {
  const g = (group || '').toLowerCase();
  const n = (name || '').toLowerCase();

  // 1. Bangladesh
  if (g.includes('bangladesh') || g.startsWith('bd ') || g.includes('bd |') || g.includes('bangla') || n.includes('bangladesh') || n.startsWith('ban |') || n.startsWith('ban ||')) {
    if (g.includes('sports') || n.includes('t sports') || n.includes('gtv') || n.includes('gazi tv')) {
      return { category: 'Sports', country: 'bd', language: 'Bangla' };
    }
    return { category: 'Bangladesh', country: 'bd', language: 'Bangla' };
  }

  // 2. Sports
  if (g.includes('sport') || g.includes('soccer') || g.includes('football') || g.includes('cricket') ||
      g.includes('dazn') || g.includes('ufc') || g.includes('wwe') || g.includes('formula') ||
      g.includes('racing') || g.includes('espn') || g.includes('ncaaf') || g.includes('tnt') ||
      n.includes('sports') || n.includes('cricket') || n.includes('espn') || n.includes('ten sports')) {
    return { category: 'Sports', country: 'global', language: 'English' };
  }

  // 3. News
  if (g.includes('news') || n.includes('news') || n.includes('samachar') || n.includes('khabar')) {
    if (g.includes('ind') || g.includes('india')) return { category: 'News', country: 'in', language: 'Hindi' };
    if (g.includes('usa') || g.includes('us')) return { category: 'News', country: 'us', language: 'English' };
    if (g.includes('uk')) return { category: 'News', country: 'uk', language: 'English' };
    return { category: 'News', country: 'global', language: 'English' };
  }

  // 4. India
  if (g.includes('ind |') || g.includes('india') || g.includes('hindi') || g.includes('bollywood') ||
      g.includes('punjabi') || g.includes('telugu') || g.includes('tamil') || g.includes('malayalam') ||
      g.includes('kannada') || g.includes('marathi') || g.includes('bengali') || g.includes('gujarati')) {
    if (g.includes('music') || n.includes('music') || n.includes('gana') || n.includes('song')) {
      return { category: 'Music', country: 'in', language: 'Hindi' };
    }
    if (g.includes('movie') || g.includes('cinema') || n.includes('cinema') || n.includes('movies')) {
      return { category: 'Entertainment', country: 'in', language: 'Hindi' };
    }
    return { category: 'India', country: 'in', language: 'Hindi' };
  }

  // 5. Music
  if (g.includes('music') || n.includes('music') || g.includes('singers') || g.includes('mtv')) {
    return { category: 'Music', country: 'global', language: 'English' };
  }

  // 6. Kids / Animation
  if (g.includes('kids') || g.includes('cartoon') || g.includes('animation') || g.includes('disney') || n.includes('cartoon') || n.includes('pogo') || n.includes('nick')) {
    return { category: 'Kids', country: 'global', language: 'English' };
  }

  // 7. Movies / Entertainment
  if (g.includes('movie') || g.includes('cinema') || g.includes('hbo') || g.includes('paramount') || g.includes('drama') || g.includes('entertainment')) {
    return { category: 'Entertainment', country: 'global', language: 'English' };
  }

  // 8. Islamic / Religious
  if (g.includes('islamic') || g.includes('quran') || g.includes('makkah') || g.includes('madina') || n.includes('quran') || n.includes('islamic') || n.includes('madani')) {
    return { category: 'Islamic', country: 'sa', language: 'Arabic' };
  }

  // 9. USA / UK
  if (g.includes('usa') || g.includes('nbc') || g.includes('cbs') || g.includes('abc') || g.includes('fox')) {
    return { category: 'USA', country: 'us', language: 'English' };
  }
  if (g.includes('uk')) {
    return { category: 'UK', country: 'uk', language: 'English' };
  }

  const cleanGroup = group.replace(/[^a-zA-Z0-9\s]/g, '').trim() || 'International';
  return { category: cleanGroup, country: 'global', language: 'English' };
}

async function run() {
  console.log('🚀 Step 1: Loading official IPTV-ORG logos & channels...');
  const [logosRes, channelsRes] = await Promise.all([
    axios.get('https://iptv-org.github.io/api/logos.json', { timeout: 15000 }).catch(() => ({ data: [] })),
    axios.get('https://iptv-org.github.io/api/channels.json', { timeout: 15000 }).catch(() => ({ data: [] }))
  ]);

  const logos = logosRes.data || [];
  const iptvChannels = channelsRes.data || [];
  const idToLogo = new Map();
  for (const l of logos) {
    if (l.channel && l.url && !idToLogo.has(l.channel)) {
      idToLogo.set(l.channel.toLowerCase(), l.url);
    }
  }

  const nameToLogo = new Map();
  for (const c of iptvChannels) {
    const lUrl = idToLogo.get(c.id.toLowerCase());
    if (lUrl) {
      if (c.name) {
        const norm = c.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (norm && !nameToLogo.has(norm)) nameToLogo.set(norm, lUrl);
      }
      if (Array.isArray(c.alt_names)) {
        for (const alt of c.alt_names) {
          const norm = alt.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (norm && !nameToLogo.has(norm)) nameToLogo.set(norm, lUrl);
        }
      }
    }
  }
  console.log(`✓ Indexed ${nameToLogo.size} official logos from IPTV-ORG.`);

  console.log('🚀 Step 2: Fetching M3U playlist from source...');
  const m3uRes = await axios.get(M3U_URL, { timeout: 45000 });
  const lines = m3uRes.data.split('\n');
  console.log(`✓ Downloaded ${lines.length} lines.`);

  const rawChannels = [];
  let current = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('#EXTINF:')) {
      current = {};
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      current.rawLogo = logoMatch ? logoMatch[1].trim() : '';

      const groupMatch = line.match(/group-title="([^"]*)"/i);
      current.group = groupMatch ? groupMatch[1].trim() : 'General';

      const comma = line.lastIndexOf(',');
      current.rawName = comma !== -1 ? line.substring(comma + 1).trim() : 'Channel';
    } else if (line && !line.startsWith('#') && current) {
      current.tsUrl = line;
      if (!/^[\*\=\-\_\#\s]+$/.test(current.rawName)) {
        rawChannels.push(current);
      }
      current = null;
    }
  }
  console.log(`✓ Parsed ${rawChannels.length} active channels.`);

  console.log('🚀 Step 3: Resolving official logos and building liveTv channel list...');
  const finalChannels = [];
  let idCounter = 1;

  for (const c of rawChannels) {
    const rawN = c.rawName;
    const cleanTitle = rawN
      .replace(/^(us|uk|in|pk|bd|ban|ind|ar|sg|ca|au|la|af)\s*[:|▎\|\-]+\s*/i, '')
      .replace(/\s*[\|:]+\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || rawN;

    const normKey = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '');

    // Resolve Official Logo
    let officialLogo = '';
    if (c.rawLogo && c.rawLogo.startsWith('http') && !c.rawLogo.includes('blank-icon.png')) {
      officialLogo = c.rawLogo;
    } else {
      // 1. Check curated logos
      for (const [k, v] of Object.entries(CURATED_LOGOS)) {
        if (normKey.includes(k)) {
          officialLogo = v;
          break;
        }
      }
      // 2. Check IPTV-ORG DB
      if (!officialLogo && nameToLogo.has(normKey)) {
        officialLogo = nameToLogo.get(normKey);
      }
      // 3. Fallback to clean channel icon
      if (!officialLogo) {
        officialLogo = 'assets/channels/channels.svg';
      }
    }

    const { category, country, language } = detectCategoryAndCountry(c.group, cleanTitle);
    const m3u8Url = c.tsUrl.replace(/\.ts$/i, '.m3u8');
    const channelId = `tv-${country}-${normKey.slice(0, 30) || idCounter++}-${idCounter++}`;

    finalChannels.push({
      id: channelId,
      name: cleanTitle,
      title: cleanTitle,
      category,
      language: language || 'HD',
      country,
      streamUrl: m3u8Url,
      streamType: 'hls',
      logo: officialLogo,
      poster: officialLogo,
      badge: 'LIVE',
      type: 'liveTv',
      groupTitle: c.group,
      servers: [
        { name: 'Server 1 (HLS Live Stream)', url: m3u8Url, isDirect: true },
        { name: 'Server 2 (MPEG-TS Live Stream)', url: c.tsUrl, isDirect: true }
      ]
    });
  }

  console.log(`✓ Formatted ${finalChannels.length} Live TV channels.`);

  console.log('🚀 Step 4: Replacing Live TV in content.json & custom catalogs (Discarding old ones)...');

  // 1. Main content.json
  let content = { movies: [], series: [], liveTv: [] };
  if (fs.existsSync(CONTENT_FILE)) {
    try { content = JSON.parse(fs.readFileSync(CONTENT_FILE, 'utf8')); } catch (_) { }
  }
  content.liveTv = finalChannels;

  const contentStr = JSON.stringify(content);
  fs.writeFileSync(CONTENT_FILE, contentStr, 'utf8');
  console.log(`✓ Updated ${CONTENT_FILE}`);

  try {
    fs.writeFileSync(CONTENT_LOCAL_FILE, contentStr, 'utf8');
    fs.writeFileSync(CONTENT_BACKUP_FILE, contentStr, 'utf8');
    console.log(`✓ Updated content.local.json and content.backup.json`);
  } catch (e) { }

  // 2. Custom Catalog
  let custom = { movies: [], series: [], liveTv: [] };
  if (fs.existsSync(CUSTOM_CATALOG_FILE)) {
    try { custom = JSON.parse(fs.readFileSync(CUSTOM_CATALOG_FILE, 'utf8')); } catch (_) { }
  }
  custom.liveTv = finalChannels;
  const customStr = JSON.stringify(custom, null, 2);
  fs.writeFileSync(CUSTOM_CATALOG_FILE, customStr, 'utf8');
  try { fs.writeFileSync(CUSTOM_CATALOG_BACKUP, customStr, 'utf8'); } catch (_) { }
  console.log(`✓ Updated custom_catalog.local.json and custom_catalog.backup.json`);

  // 3. MongoDB Sync
  try {
    const dbService = require('../services/dbService');
    console.log('🚀 Step 5: Connecting to MongoDB and syncing catalog...');
    for (let i = 0; i < 15; i++) {
      if (typeof dbService.isMongoConnected === 'function' && dbService.isMongoConnected()) break;
      await new Promise(r => setTimeout(r, 500));
    }
    if (typeof dbService.bulkUpsertCatalogMongo === 'function') {
      const res = await dbService.bulkUpsertCatalogMongo(content);
      console.log('✓ MongoDB bulk upsert result:', res);
    }
  } catch (err) {
    console.warn('MongoDB sync warning (will sync on server startup):', err.message);
  }

  console.log(`\n🎉 SUCCESS! All ${finalChannels.length} channels from filex.m3u imported with official logos!`);
}

run().then(() => process.exit(0)).catch(err => {
  console.error('Fatal error during import:', err);
  process.exit(1);
});
