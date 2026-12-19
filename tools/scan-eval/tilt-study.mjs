// How good is the model's guess at a photo's tilt? Asked several times per receipt and set beside what
// the on-device text reader measures (exact: it comes from the baselines of the print itself).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { b64, callClaude, extractJson, loadCases, prepared, TILT_PROMPT } from './run.mjs';
import { layout } from './variants.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const LOOKS = 6;
const out = [];
const cases = loadCases('mine');
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (next < cases.length) {
    const c = cases[next++];
    const ocr = JSON.parse(execFileSync(join(HERE, 'work', 'ocr'), [prepared(c.path, c.id, 4032, 0.9)], { encoding: 'utf8', maxBuffer: 1 << 26 }));
    const measured = layout(ocr).tilt;
    const image = b64(prepared(c.path, c.id));
    const looks = await Promise.all(Array.from({ length: LOOKS }, async () => {
      const r = await callClaude({ system: TILT_PROMPT, image, text: 'How many degrees clockwise?', effort: 'low', maxTokens: 4000 });
      return Number(extractJson(r.text)?.rotate);
    }));
    // The reader's tilt is how far the print slopes; the turn that levels it is the opposite.
    out.push({ id: c.id, needs: Math.round(-measured * 10) / 10, looks });
    console.log(c.id, 'needs', (-measured).toFixed(1).padStart(6), ' model says', looks.join(' '));
  }
}));
writeFileSync(join(HERE, 'results', 'tilt-study.json'), JSON.stringify(out, null, 1));
