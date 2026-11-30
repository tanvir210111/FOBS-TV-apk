const fs = require('fs');
const path = require('path');

let allOk = true;
for (let ep = 1; ep <= 16; ep++) {
  const pBn = path.join(__dirname, '..', 'public', 'subtitles', `100_days_of_deception_s1_ep${ep}_bn.vtt`);
  const pEn = path.join(__dirname, '..', 'public', 'subtitles', `100_days_of_deception_s1_ep${ep}_en.vtt`);

  if (!fs.existsSync(pBn)) {
    console.error(`MISSING: ${pBn}`);
    allOk = false;
    continue;
  }
  if (!fs.existsSync(pEn)) {
    console.error(`MISSING: ${pEn}`);
    allOk = false;
    continue;
  }

  const bn = fs.readFileSync(pBn, 'utf8');
  const en = fs.readFileSync(pEn, 'utf8');

  const bnHasDots = bn.includes('. --> .');
  const enHasDots = en.includes('. --> .');
  const bnHasArrow = bn.includes('-->');
  const enHasArrow = en.includes('-->');
  const bnHasBangla = /[\u0980-\u09FF]/.test(bn);

  if (bnHasDots || !bnHasArrow || !bnHasBangla) {
    console.error(`INVALID BN: Ep ${ep} (hasDots: ${bnHasDots}, hasArrow: ${bnHasArrow}, hasBangla: ${bnHasBangla})`);
    allOk = false;
  } else {
    console.log(`OK: Ep ${ep} BN (${bn.length} bytes, cues: ${bn.split('-->').length - 1})`);
  }

  if (enHasDots || !enHasArrow) {
    console.error(`INVALID EN: Ep ${ep} (hasDots: ${enHasDots}, hasArrow: ${enHasArrow})`);
    allOk = false;
  } else {
    console.log(`OK: Ep ${ep} EN (${en.length} bytes, cues: ${en.split('-->').length - 1})`);
  }
}

if (allOk) {
  console.log('\n🎉 ALL 16 EPISODES (BN & EN) ARE 100% VALID AND COMPLETE!');
} else {
  console.error('\n❌ SOME FILES FAILED VALIDATION!');
  process.exit(1);
}
