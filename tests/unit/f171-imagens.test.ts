/** FASE 171 — tamanhos menores da imagem, a partir do nome do objeto. */
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { MediaImage } from '../../src/components/ui/media-image';
import { reconcileStorageInventory } from '../../src/domain/storage/storage-reconciliation-rules';
import {
  baseKeyOfVariant,
  describeResponsiveImage,
  isResponsiveTarget,
  markedKey,
  ownedKeys,
  variantWidths,
} from '../../src/domain/media/responsive-image-rules';
import { sanitizeFileName } from '../../src/lib/storage/s3-client';

const TENANT = '0a1b2c3d-0000-4000-8000-000000000001';
const base = `tenants/${TENANT}/eventos/e/assets/cover/uuid-capa.webp`;
const key = markedKey(base, 1920, 1080);
const url = `http://localhost:9000/assets/${key}`;

describe('marca de medida no nome', () => {
  it('descreve medida e variantes só com a URL', () => {
    const image = describeResponsiveImage(url)!;
    expect([image.width, image.height]).toEqual([1920, 1080]);
    expect(image.srcSet!.split(', ')).toEqual([
      `${url.replace('.webp', '.w480.webp')} 480w`,
      `${url.replace('.webp', '.w960.webp')} 960w`,
      `${url.replace('.webp', '.w1440.webp')} 1440w`,
      `${url} 1920w`,
    ]);
  });

  it.each([
    'http://localhost:9000/assets/tenants/x/capa.webp',
    `http://localhost:9000/assets/${base}`,
    'https://site.de.fora/foto@1920x1080.webp',
    `${url}?v=1`,
    url.replace('.webp', '.png'),
    url.replace('1920x1080', '0x0'),
  ])('sem marca do acervo não inventa variante: %s', (value) => {
    expect(describeResponsiveImage(value)).toBeNull();
  });

  it('o nome do arquivo enviado não fabrica a marca', () => {
    expect(sanitizeFileName('foto@1920x1080.webp')).not.toContain('@');
  });

  it('imagem pequena não ganha variante, e variante quase igual não é gerada', () => {
    expect(variantWidths(500)).toEqual([]);
    expect(variantWidths(1000)).toEqual([480]);
    expect(variantWidths(1920)).toEqual([480, 960, 1440]);
  });

  it('logotipo e avatar ficam de fora', () => {
    expect(['COVER', 'GALLERY', 'TENANT_COVER'].every(isResponsiveTarget)).toBe(true);
    expect(['LOGO', 'SPONSOR_LOGO', 'SPEAKER_AVATAR', 'USER_AVATAR'].some(isResponsiveTarget)).toBe(false);
  });

  it('as chaves de uma imagem e o caminho de volta fecham', () => {
    const [main, ...variants] = ownedKeys(key);
    expect(main).toBe(key);
    expect(variants).toHaveLength(3);
    expect(variants.every((variant) => baseKeyOfVariant(variant) === key)).toBe(true);
    expect(ownedKeys(base)).toEqual([base]);
  });
});

describe('MediaImage', () => {
  const html = (src: string, props = {}) => renderToStaticMarkup(createElement(MediaImage, { src, alt: '', ...props }));

  it('usa os tamanhos e reserva o espaço', () => {
    const markup = html(url, { sizes: '50vw' });
    expect(markup).toContain('480w');
    expect(markup).toContain('sizes="50vw"');
    expect(markup).toContain('width="1920"');
  });

  it('a imagem antiga continua com um `src` só', () => {
    const markup = html(`http://localhost:9000/assets/${base}`);
    expect(markup).not.toMatch(/srcset|sizes|width=/i);
  });

  it('a capa é prioridade', () => {
    expect(html(url, { priority: true })).toContain('fetchPriority="high"');
  });
});

describe('reconciliação do bucket', () => {
  const variants = ownedKeys(key).slice(1);
  const objects = [key, ...variants].map((item) => ({
    bucket: 'b', key: item, sizeBytes: 1, lastModified: new Date('2020-01-01'),
  }));
  const contexto = {
    buckets: { submissions: 's', certificates: 'c', assets: 'b' },
    owners: { tenantIds: new Set<string>(), userIds: new Set<string>() },
  };

  it('variante de imagem viva não é órfã; sem a imagem, é', () => {
    const alive = reconcileStorageInventory({ ...contexto, dbRefs: [{ bucket: 'b', key, source: 'media' }], bucketObjects: objects });
    expect(alive.orphansInBucket).toEqual([]);
    expect(alive.missingInBucket).toEqual([]);
    const gone = reconcileStorageInventory({ ...contexto, dbRefs: [], bucketObjects: objects });
    expect(gone.orphansInBucket).toHaveLength(4);
  });
});
