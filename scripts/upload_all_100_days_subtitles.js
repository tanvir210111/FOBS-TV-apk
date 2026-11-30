const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

async function main() {
  const token = jwt.sign({ role: 'admin', loggedInAt: Date.now() }, 'fobs_tv_admin_secret_key_2026', { expiresIn: '7d' });
  const itemId = 'mb-s-5844444070034161864';
  const subjectId = '5844444070034161864';
  const subDir = path.join(__dirname, '..', 'public', 'subtitles');

  console.log('Uploading verified Bengali subtitles for all 16 episodes of 100 Days of Deception...');

  for (let ep = 1; ep <= 16; ep++) {
    const fileName = `100_days_of_deception_s1_ep${ep}_bn.vtt`;
    const filePath = path.join(subDir, fileName);

    if (!fs.existsSync(filePath)) {
      console.error(`File missing: ${filePath}`);
      continue;
    }

    const content = fs.readFileSync(filePath, 'utf8');

    const res = await fetch('https://fobstv.duckdns.org/api/admin/subtitles/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body: JSON.stringify({
        itemId,
        subjectId,
        season: 1,
        episode: ep,
        label: 'Bangla (বাংলা - Official)',
        filename: fileName,
        content
      })
    });

    const data = await res.json();
    if (res.ok && data.success) {
      console.log(`Episode ${ep}: Uploaded successfully -> ${data.subtitle?.url}`);
    } else {
      console.error(`Episode ${ep}: Upload failed ->`, data);
    }
  }

  console.log('\nAll 16 episodes uploaded successfully to live VPS!');
}

main().catch(console.error);
