/**
 * FASE 202 — desempenho, SEO e manutenção: as regras puras (as varreduras de código moram em catracas-de-codigo).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { auditFieldLabel } from '../../src/domain/admin/audit-presentation-rules';
import { backgroundViewPath } from '../../src/domain/certificates/background-upload-rules';
import {
  isPasswordBreachCheckEnabled,
  isSuffixBreached,
  splitPasswordHash,
} from '../../src/domain/identity/password-breach-rules';
import {
  SITEMAP_STATIC_PAGES,
  robotsDisallowList,
} from '../../src/domain/platform/crawl-rules';
import {
  DEFAULT_SHARE_IMAGE,
  listCanonicalPath,
  publicPageMetadata,
  shareDescription,
} from '../../src/domain/platform/public-metadata-rules';
import { isPasswordBreached } from '../../src/lib/auth/password-breach';
import { templateBackgroundHref } from '../../src/lib/certificates/certificate-template-service';

describe('robots.txt pelo efeito (ADR-730)', () => {
  /** Regra de robots casa por prefixo: conferimos o efeito, e não o texto. */
  it('o que é público continua legível', () => {
    const bloqueado = (path: string) =>
      robotsDisallowList().some((rule) =>
        new RegExp(`^${rule.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}`).test(path),
      );
    expect(bloqueado('/t/x/administracao/eventos')).toBe(true);
    expect(bloqueado('/t/x/palestrante')).toBe(true);
    expect(bloqueado('/conta/seguranca')).toBe(true);
    for (const path of [
      '/',
      '/eventos',
      '/t/x',
      '/t/x/eventos/y/palestrantes/z',
      '/t/x/eventos/certificados-digitais',
      '/api/oai',
      '/api/t/x/eventos/y/oai',
      ...SITEMAP_STATIC_PAGES.map((page) => page.path || '/'),
    ]) {
      expect(bloqueado(path), path).toBe(false);
    }
  });
});

describe('metadados das páginas públicas (ADR-729)', () => {
  it('canônico, imagem e texto saem juntos, com imagem padrão quando não há capa', () => {
    const meta = publicPageMetadata({ title: 'Simpósio', description: ' Três\n dias ', path: '/t/x/eventos/y' });
    expect(meta.alternates).toEqual({ canonical: '/t/x/eventos/y' });
    expect(meta.openGraph).toMatchObject({
      siteName: 'Koveno',
      locale: 'pt_BR',
      description: 'Três dias',
      images: [DEFAULT_SHARE_IMAGE],
    });
    expect(meta.twitter).toMatchObject({ card: 'summary_large_image', images: [DEFAULT_SHARE_IMAGE.url] });
    expect(
      publicPageMetadata({ title: 'S', path: '/', imageUrl: 'https://cdn.test/c.webp' }).openGraph?.images,
    ).toEqual([{ url: 'https://cdn.test/c.webp', alt: 'S' }]);
  });

  it('a imagem padrão existe e tem a medida anunciada', () => {
    const png = readFileSync(join(process.cwd(), 'public', DEFAULT_SHARE_IMAGE.url));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([DEFAULT_SHARE_IMAGE.width, DEFAULT_SHARE_IMAGE.height]);
  });

  it('a descrição corta em palavra inteira, e vazia não vira texto', () => {
    const curta = shareDescription('palavra '.repeat(60));
    expect(curta).toMatch(/palavra…$/);
    expect(curta!.length).toBeLessThanOrEqual(201);
    expect(shareDescription('   ')).toBeUndefined();
  });

  it('o canônico da lista guarda a aba e a página, e ignora o resto', () => {
    expect(listCanonicalPath('/eventos', { page: '1' })).toBe('/eventos');
    expect(listCanonicalPath('/eventos', { page: 'abc' })).toBe('/eventos');
    expect(listCanonicalPath('/eventos', { tab: 'instituicoes', page: '3' })).toBe('/eventos?aba=instituicoes&pagina=3');
  });
});

describe('senha que já vazou (ADR-731)', () => {
  // SHA-1 de "password": 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8.
  const SUFIXO = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';
  const env = { BREACH_CHECK_ENABLED: 'true' };
  const responde = (body: string, status = 200) => vi.fn(async () => new Response(body, { status }));
  beforeEach(() => vi.restoreAllMocks());

  it('só liga com declaração explícita', () => {
    expect(isPasswordBreachCheckEnabled({})).toBe(false);
    expect(isPasswordBreachCheckEnabled({ BREACH_CHECK_ENABLED: '1' })).toBe(false);
    expect(isPasswordBreachCheckEnabled(env)).toBe(true);
  });

  it('sai do servidor apenas o começo do resumo', async () => {
    const fetcher = responde(`0000000000000000000000000000000000A:4\r\n${SUFIXO}:9\r\n`);
    expect(await isPasswordBreached('password', { env, fetcher: fetcher as never })).toBe(true);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.pwnedpasswords.com/range/5BAA6');
    expect(JSON.stringify([url, init])).not.toContain(SUFIXO);
    expect(JSON.stringify([url, init])).not.toMatch(/koveno|eventflow/i);
  });

  it('contagem zero é enchimento, e final ausente não é vazamento', () => {
    expect(splitPasswordHash('abcde12345')).toEqual({ prefix: 'ABCDE', suffix: '12345' });
    expect(isSuffixBreached(`${SUFIXO}:0`, SUFIXO)).toBe(false);
    expect(isSuffixBreached('OUTRO:3', SUFIXO)).toBe(false);
  });

  it('serviço fora do ar não impede a senha, e desligado não há consulta', async () => {
    const cai = vi.fn(async () => Promise.reject(new Error('sem rede')));
    expect(await isPasswordBreached('password', { env, fetcher: cai as never })).toBe(false);
    expect(await isPasswordBreached('password', { env, fetcher: responde('', 503) as never })).toBe(false);
    const fetcher = responde('');
    expect(await isPasswordBreached('password', { env: {}, fetcher: fetcher as never })).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('arte do certificado por endereço (ADR-735)', () => {
  it('trocar a arte muda o endereço, mesmo com a mesma chave de objeto', () => {
    const modelo = (checksum: string) =>
      ({ id: 'm1', layout: { background: { objectKey: 'k/fundo.jpg', checksum } } }) as never;
    const antes = templateBackgroundHref('x', modelo('a'.repeat(64)));
    expect(antes).toBe(backgroundViewPath('x', 'm1', 'a'.repeat(16)));
    expect(templateBackgroundHref('x', modelo('b'.repeat(64)))).not.toBe(antes);
    expect(templateBackgroundHref('x', { id: 'm1', layout: { background: null } } as never)).toBeNull();
  });
});

describe('auditoria', () => {
  it('a auditoria chama a impressão da chave pelo nome', () => {
    expect(auditFieldLabel('chaveHash')).toBe('Impressão da chave');
  });
});
