// Builds app/src/main/assets/wrf_companion.html, the one file phones download, from web/.
//
//   node scripts/build_page.mjs           write the page
//   node scripts/build_page.mjs --check   fail when the committed page is out of date
//
// web/page.html is the shell. A line holding only /* @include path */ is replaced by that file,
// indented like the line itself. {{ENGINE_VERSION}} becomes the contents of web/engine-version.txt.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'web');
export const PAGE = path.join(ROOT, 'app/src/main/assets/wrf_companion.html');
const INCLUDE = /^( *)\/\* @include (\S+) \*\/$/;

const readWeb = (name) => readFileSync(path.join(WEB, name), 'utf8');

/** Paths of the included files, in page order. */
export function includedFiles() {
  return readWeb('page.html').split('\n').map(line => line.match(INCLUDE)?.[2]).filter(Boolean);
}

export function buildPage() {
  const version = readWeb('engine-version.txt').trim();
  return readWeb('page.html').split('\n').map(line => {
    const m = line.match(INCLUDE);
    if (!m) return line;
    return readWeb(m[2]).replace(/\n$/, '').split('\n').map(l => (l ? m[1] + l : l)).join('\n');
  }).join('\n').replaceAll('{{ENGINE_VERSION}}', version);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = buildPage();
  if (!process.argv.includes('--check')) {
    writeFileSync(PAGE, page);
    console.log(`Built ${path.relative(ROOT, PAGE)} (${page.length} characters)`);
  } else if (readFileSync(PAGE, 'utf8') !== page) {
    console.error('The page is out of date. Edit web/, then run: node scripts/build_page.mjs');
    process.exit(1);
  }
}
