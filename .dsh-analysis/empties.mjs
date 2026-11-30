import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const out = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else if (full.endsWith('.tsx')) scan(full);
  }
}

function scan(file) {
  const src = readFileSync(file, 'utf8');
  const re = /<EmptyState\b/g;
  let m;
  while ((m = re.exec(src))) {
    // procura o fecho do elemento: "/>" ou "</EmptyState>"
    const rest = src.slice(m.index, m.index + 4000);
    const close = Math.min(
      ...['/>', '</EmptyState>']
        .map((t) => rest.indexOf(t))
        .filter((i) => i > 0),
    );
    const block = rest.slice(0, Number.isFinite(close) ? close : 800);
    const title = /title=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(block);
    out.push({
      file: relative(ROOT, file).replaceAll('\\', '/'),
      line: src.slice(0, m.index).split('\n').length,
      title: title ? title[1] ?? title[2] : '(sem title literal)',
      cta: /\baction=/.test(block),
    });
  }
}

walk(join(ROOT, 'src'));
for (const e of out) {
  console.log(`${e.cta ? 'CTA ' : '--- '} ${e.file}:${e.line}  ${e.title}`);
}
console.log('TOTAL=' + out.length);
console.log('COM_CTA=' + out.filter((e) => e.cta).length);
