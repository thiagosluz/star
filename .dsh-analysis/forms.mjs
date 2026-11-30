import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const out = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else if (full.endsWith('.tsx')) analyze(full);
  }
}

function stripComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    if (two === '/*') {
      const end = src.indexOf('*/', i + 2);
      if (end === -1) break;
      // preserva quebras de linha para não deslocar a linha reportada
      out += src.slice(i, end + 2).replace(/[^\n]/g, ' ');
      i = end + 2;
      continue;
    }
    if (two === '//') {
      const end = src.indexOf('\n', i);
      if (end === -1) { i = src.length; break; }
      out += ' '.repeat(end - i);
      i = end;
      continue;
    }
    out += src[i];
    i += 1;
  }
  return out;
}

function analyze(file) {
  const src = stripComments(readFileSync(file, 'utf8'));
  // encontra <form ...> e o </form> correspondente (sem nesting de form)
  const re = /<form\b[^>]*>/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index;
    const end = src.indexOf('</form>', start);
    if (end === -1) continue;
    const block = src.slice(start, end);
    const names = new Set();
    const hidden = new Set();
    for (const nm of block.matchAll(/\bname="([^"]+)"/g)) names.add(nm[1]);
    let exprNames = 0;
    for (const nm of block.matchAll(/\bname=\{[^}]+\}/g)) {
      exprNames += 1;
      names.add('expr#' + exprNames);
    }
    for (const nm of block.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"|<input[^>]*name="([^"]+)"[^>]*type="hidden"/g)) {
      hidden.add(nm[1] ?? nm[2]);
    }
    const visible = [...names].filter((n) => !hidden.has(n));
    const line = src.slice(0, start).split('\n').length;
    out.push({
      file: relative(ROOT, file).replaceAll('\\', '/'),
      line,
      fields: names.size,
      visiveis: visible.length,
      hidden: [...hidden],
      inputs: (block.match(/<(Input|input|Select|select|Textarea|textarea|Checkbox)\b/g) ?? []).length,
      names: [...names],
    });
  }
}

walk(join(ROOT, 'src'));
out.sort((a, b) => b.visiveis - a.visiveis);
console.log('TOTAL_FORMULARIOS=' + out.length);
for (const f of out.slice(0, 12)) {
  console.log(`${f.visiveis} visiveis / ${f.fields} totais\t${f.file}:${f.line}`);
}
const hist = {};
for (const f of out) {
  const b = f.visiveis === 0 ? '0' : f.visiveis <= 3 ? '1-3' : f.visiveis <= 6 ? '4-6' : f.visiveis <= 10 ? '7-10' : f.visiveis <= 15 ? '11-15' : '16+';
  hist[b] = (hist[b] ?? 0) + 1;
}
console.log('HIST_VISIVEIS=' + JSON.stringify(hist));
const maxima = out.filter((f) => f.visiveis >= 8).length;
console.log('FORM_COM_8_OU_MAIS_VISIVEIS=' + maxima);
