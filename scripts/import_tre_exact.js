const fs = require('fs');
const path = require('path');

const map = {
  1: 'TRE/The.Remarried.Empress.S01E01.DSNP.x264.Bangla Subtitle by FOBS.srt',
  2: 'TRE/The.Remarried.Empress.S01E02.DSNP.x264.Bangla Subtitle by FOBS.srt',
  3: 'TRE/The.Remarried.Empress.S01E03.DSNP.x264.Bangla Subtitle by FOBS.srt',
  4: 'TRE/The.Remarried.Empress.S01E04.DSNP.x264.Bangla Subtitle by FOBS.srt',
  5: 'TRE/The.Remarried.Empress.S01E05.DSNP.x264.Bangla Subtitle by FOBS.srt',
  6: 'TRE/The.Remarried.Empress.S01E06.DSNP.x264.Bangla Subtitle by FOBS.srt',
  7: 'TRE/The.Remarried.Empress.S01E07.BSUB.srt',
  8: 'TRE/The.Remarried.Empress.S01E08.BSUB.srt',
  9: 'TRE/The.Remarried.Empress.S01E09.BSUB.srt',
  10: 'TRE/THE REMARRIED EMPRESS S01E10.srt'
};

function srtToVtt(srt) {
  // Strip UTF-8 BOM if present
  let clean = srt.replace(/^\uFEFF/, '').trim();
  // Standard WebVTT conversion: change comma to dot in timestamp line only
  clean = clean.replace(/\r\n|\r/g, '\n');
  clean = clean.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return 'WEBVTT\n\n' + clean + '\n';
}

for (let ep = 1; ep <= 10; ep++) {
  const src = map[ep];
  if (!fs.existsSync(src)) {
    console.error(`Missing source file: ${src}`);
    process.exit(1);
  }
  const rawSrt = fs.readFileSync(src, 'utf8');
  const vtt = srtToVtt(rawSrt);

  const destSrt = path.join('public', 'subtitles', `the_remarried_empress_s1_ep${ep}_fobs.srt`);
  const destVtt = path.join('public', 'subtitles', `the_remarried_empress_s1_ep${ep}_fobs.vtt`);

  fs.writeFileSync(destSrt, rawSrt, 'utf8');
  fs.writeFileSync(destVtt, vtt, 'utf8');

  console.log(`✅ Ep ${ep}: Copied exact raw SRT (${rawSrt.length} chars) & generated VTT (${vtt.length} chars)`);
}
