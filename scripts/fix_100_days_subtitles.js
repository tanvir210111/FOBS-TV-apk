const fs = require('fs');
const path = require('path');
const moviebox = require('../services/movieboxService');

function srtToVtt(srt) {
  if (!srt) return '';
  let vtt = srt.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Convert 00:00:00,000 to 00:00:00.000
  vtt = vtt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  if (!vtt.startsWith('WEBVTT')) {
    vtt = 'WEBVTT\n\n' + vtt.trim();
  }
  return vtt;
}

async function fetchSubtitleText(url) {
  if (!url) return '';
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'Referer': 'https://movieboxapp.in/',
        'Origin': 'https://movieboxapp.in'
      }
    });
    if (!res.ok) return '';
    return await res.text();
  } catch (e) {
    console.error('Fetch error:', e.message);
    return '';
  }
}

async function main() {
  const subjectId = '5844444070034161864';
  const detailPath = '100-days-of-deception-Mw4TijbCJX6';
  const publicSubDir = path.join(__dirname, '..', 'public', 'subtitles');
  const androidSubDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'public', 'subtitles');

  if (!fs.existsSync(publicSubDir)) fs.mkdirSync(publicSubDir, { recursive: true });
  if (!fs.existsSync(androidSubDir)) fs.mkdirSync(androidSubDir, { recursive: true });

  console.log('Starting subtitle download & proper conversion for 100 Days of Deception (16 episodes)...');

  for (let ep = 1; ep <= 16; ep++) {
    console.log(`\n--- Processing Episode ${ep} ---`);
    const media = await moviebox.resolveMedia(subjectId, detailPath, 1, ep, { requireCaptions: true });
    const captions = media?.captions || [];
    console.log(`Ep ${ep}: found ${captions.length} captions in MovieBox`);

    // Find Bengali
    const bnCap = captions.find(c => {
      const l = (c.lan || c.language || '').toLowerCase();
      const n = (c.lanName || '').toLowerCase();
      return l.includes('bn') || n.includes('বাংলা') || n.includes('bangla') || l.includes('bangla');
    });

    // Find English
    const enCap = captions.find(c => {
      const l = (c.lan || c.language || '').toLowerCase();
      const n = (c.lanName || '').toLowerCase();
      return l.includes('en') || n.includes('english');
    });

    if (bnCap && bnCap.url) {
      console.log(`Ep ${ep} BN URL: ${bnCap.url.substring(0, 60)}...`);
      const rawBn = await fetchSubtitleText(bnCap.url);
      if (rawBn && rawBn.includes('-->')) {
        const vttBn = srtToVtt(rawBn);
        const p1 = path.join(publicSubDir, `100_days_of_deception_s1_ep${ep}_bn.vtt`);
        const p2 = path.join(androidSubDir, `100_days_of_deception_s1_ep${ep}_bn.vtt`);
        fs.writeFileSync(p1, vttBn, 'utf8');
        fs.writeFileSync(p2, vttBn, 'utf8');
        console.log(`Saved Ep ${ep} BN VTT (${vttBn.length} bytes, has dots: ${vttBn.includes('. --> .')})`);
      } else {
        console.warn(`Ep ${ep} BN raw content invalid or missing!`);
      }
    } else {
      console.warn(`Ep ${ep} BN caption NOT found in MovieBox!`);
    }

    if (enCap && enCap.url) {
      console.log(`Ep ${ep} EN URL: ${enCap.url.substring(0, 60)}...`);
      const rawEn = await fetchSubtitleText(enCap.url);
      if (rawEn && rawEn.includes('-->')) {
        const vttEn = srtToVtt(rawEn);
        const p1 = path.join(publicSubDir, `100_days_of_deception_s1_ep${ep}_en.vtt`);
        const p2 = path.join(androidSubDir, `100_days_of_deception_s1_ep${ep}_en.vtt`);
        fs.writeFileSync(p1, vttEn, 'utf8');
        fs.writeFileSync(p2, vttEn, 'utf8');
        console.log(`Saved Ep ${ep} EN VTT (${vttEn.length} bytes, has dots: ${vttEn.includes('. --> .')})`);
      } else {
        console.warn(`Ep ${ep} EN raw content invalid or missing!`);
      }
    } else {
      console.warn(`Ep ${ep} EN caption NOT found in MovieBox!`);
    }
  }

  console.log('\nAll 16 episodes processed successfully!');
}

main().catch(console.error);
