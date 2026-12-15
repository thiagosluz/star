/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CAPTURAS DA CENTRAL DE AJUDA (FASE 189 · ADR-685)
 *
 *    npm run ajuda:capturas                 # todas
 *    npm run ajuda:capturas -- eventos-novo # só as que começam com o prefixo
 *
 *  Lê `conteudo/ajuda/capturas.json`, entra com as contas de teste (`db:seed:dev`,
 *  senha de `SEED_TEST_PASSWORD`) e fotografa cada tela em 1280 × 800, tema claro,
 *  com os DESTAQUES numerados desenhados por cima — o "clique no botão (1)" do texto
 *  aponta para um número que está na imagem.
 *
 *  A captura é gerada, não desenhada à mão: quando a tela muda, roda-se o script de
 *  novo e a imagem acompanha. A catraca (`catracas-de-codigo.test.ts`) confere que
 *  toda captura citada num artigo está no registro E tem arquivo.
 *
 *  Precisa da aplicação no ar (BASE, padrão http://localhost:3000) com o seed de
 *  desenvolvimento. Recusa rodar em produção: as contas de teste não existem lá.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

if (process.env.NODE_ENV === 'production') {
  console.error('  ✗ ajuda:capturas não roda com NODE_ENV=production.');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const base = process.env.BASE ?? 'http://localhost:3000';
const tenant = process.env.AJUDA_TENANT ?? 'ufba-demo';
const password = process.env.SEED_TEST_PASSWORD;
const outDir = path.join(root, 'public', 'ajuda', 'capturas');
const registry = JSON.parse(readFileSync(path.join(root, 'conteudo', 'ajuda', 'capturas.json'), 'utf8'));
const prefix = process.argv[2] ?? '';

if (!password) {
  console.error('  ✗ SEED_TEST_PASSWORD ausente no .env (rode `npm run db:seed:dev`).');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();

async function contextFor(conta) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    baseURL: base,
    colorScheme: 'light',
    reducedMotion: 'reduce',
    locale: 'pt-BR',
    timezoneId: 'America/Bahia',
  });
  if (conta) {
    const response = await ctx.request.post('/api/auth/sign-in/email', {
      headers: { origin: base },
      data: { email: `${conta}@eventflow.test`, password },
    });
    if (!response.ok()) throw new Error(`login de ${conta} falhou (${response.status()})`);
  }
  return ctx;
}

/** O evento das capturas: o primeiro da lista da instituição, achado pela tela. */
async function resolveEvent() {
  const ctx = await contextFor('owner');
  const page = await ctx.newPage();
  await page.goto(`/t/${tenant}/administracao/eventos`, { waitUntil: 'networkidle' });
  const href = await page
    .locator('a[href*="/administracao/eventos/"]')
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')).find((value) => /\/administracao\/eventos\/[0-9a-f-]{36}$/.test(value ?? '')),
    );
  await ctx.close();
  if (!href) throw new Error('nenhum evento na instituição para fotografar');
  return href.split('/').at(-1);
}

// O guia dos 4 passos só existe em evento fora do ar, e o seed tem um evento em andamento:
// `AJUDA_EVENTO=<id de um rascunho>` troca o evento das capturas (ex.: `-- abrir-inscricoes`).
const evento = process.env.AJUDA_EVENTO ?? (await resolveEvent());
const wanted = registry.filter((entry) => entry.id.startsWith(prefix));
const byAccount = new Map();
for (const entry of wanted) {
  const list = byAccount.get(entry.conta ?? '') ?? [];
  list.push(entry);
  byAccount.set(entry.conta ?? '', list);
}

let ok = 0;
const failures = [];
for (const [conta, entries] of byAccount) {
  const ctx = await contextFor(conta || null);
  const page = await ctx.newPage();
  for (const entry of entries) {
    const route = entry.rota.replaceAll('{tenant}', tenant).replaceAll('{evento}', evento);
    try {
      // Telas com conexão aberta (o palco do sorteio, o ranking ao vivo) nunca ficam
      // "ociosas" na rede: a entrada declara `"espera": "load"` e ganha um respiro.
      await page.goto(route, { waitUntil: entry.espera ?? 'networkidle' });
      if (entry.espera === 'load') await page.waitForTimeout(800);
      // O aviso de cookies e o indicador de desenvolvimento não são a tela que o guia explica.
      await page.addStyleTag({
        content: '[data-testid="cookie-consent-banner"], nextjs-portal { display: none !important; }',
      });
      if (entry.rolar) await page.locator(entry.rolar).first().scrollIntoViewIfNeeded();
      if (entry.clicar) {
        await page.locator(entry.clicar).first().click();
        // O clique pode navegar (abrir o cartão da demanda): espera a tela nova assentar.
        await page.waitForLoadState(entry.espera ?? 'networkidle');
        await page.waitForTimeout(300);
      }

      const boxes = [];
      for (const destaque of entry.destaques ?? []) {
        const target = page.locator(destaque).first();
        await target.waitFor({ state: 'visible', timeout: 5000 });
        const box = await target.boundingBox();
        if (!box) throw new Error(`destaque sem caixa: ${destaque}`);
        boxes.push(box);
      }

      await page.evaluate((list) => {
        list.forEach((box, index) => {
          const ring = document.createElement('div');
          ring.setAttribute('data-ajuda-destaque', String(index + 1));
          Object.assign(ring.style, {
            position: 'fixed',
            left: `${box.x - 4}px`,
            top: `${box.y - 4}px`,
            width: `${box.width + 8}px`,
            height: `${box.height + 8}px`,
            border: '3px solid #e11d48',
            borderRadius: '8px',
            zIndex: '2147483646',
            pointerEvents: 'none',
          });
          const badge = document.createElement('div');
          badge.textContent = String(index + 1);
          Object.assign(badge.style, {
            position: 'fixed',
            left: `${Math.max(2, box.x - 14)}px`,
            top: `${Math.max(2, box.y - 14)}px`,
            width: '26px',
            height: '26px',
            borderRadius: '9999px',
            background: '#e11d48',
            color: '#ffffff',
            font: '700 14px/26px system-ui, sans-serif',
            textAlign: 'center',
            boxShadow: '0 1px 3px rgb(0 0 0 / 0.35)',
            zIndex: '2147483647',
            pointerEvents: 'none',
          });
          document.body.append(ring, badge);
        });
      }, boxes);

      await page.screenshot({ path: path.join(outDir, `${entry.id}.jpg`), type: 'jpeg', quality: 78 });
      ok += 1;
      console.log(`  ✓ ${entry.id} (${conta || 'sem conta'}) ${route}`);
    } catch (error) {
      failures.push(entry.id);
      console.error(`  ✗ ${entry.id} (${conta || 'sem conta'}) ${route}: ${error.message}`);
    }
  }
  await ctx.close();
}

await browser.close();
console.log(`\n  ${ok} captura(s) geradas em public/ajuda/capturas · ${failures.length} falha(s)`);
if (failures.length) process.exit(1);
