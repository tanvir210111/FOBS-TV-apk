const fs = require('fs');
const path = require('path');

const srcSrt = path.join(__dirname, '..', 'TRE', 'THE REMARRIED EMPRESS S01E10.srt');
const rawText = fs.readFileSync(srcSrt, 'utf8').replace(/^\uFEFF/, '').trim();

// Normalize line endings
const lines = rawText.replace(/\r\n|\r/g, '\n').split('\n');

// Convert SRT timestamp format (00:00:38,413) to WebVTT timestamp format (00:00:38.413)
const vttLines = ['WEBVTT', ''];
for (let line of lines) {
  if (line.includes('-->')) {
    // replace commas with periods in timestamps
    vttLines.push(line.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'));
  } else {
    vttLines.push(line);
  }
}
const vttContent = vttLines.join('\n');

// Write to all target locations
const targets = [
  path.join(__dirname, '..', 'public', 'subtitles', 'the_remarried_empress_s1_ep10_fobs.srt'),
  path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'public', 'subtitles', 'the_remarried_empress_s1_ep10_fobs.srt')
];
for (let t of targets) {
  fs.writeFileSync(t, rawText, 'utf8');
}

const vttTargets = [
  path.join(__dirname, '..', 'public', 'subtitles', 'the_remarried_empress_s1_ep10_fobs.vtt'),
  path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'assets', 'public', 'subtitles', 'the_remarried_empress_s1_ep10_fobs.vtt')
];
for (let t of vttTargets) {
  fs.writeFileSync(t, vttContent, 'utf8');
}

console.log('Successfully generated clean Episode 10 SRT and VTT!');
console.log('Sample VTT output:');
console.log(vttLines.slice(0, 15).join('\n'));
