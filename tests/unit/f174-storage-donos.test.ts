/**
 * FASE 174 — o `storage:reconcile` só apaga o que tem dono conhecido e não tem mais referência.
 *
 * O defeito que a fase corrige: a versão anterior apagava todo objeto fora de uma lista de
 * referências, e a lista não tinha a foto de pessoa, a imagem da página da instituição, o
 * `.svg` irmão do certificado — e procurava a arte do modelo de certificado no bucket errado.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  classifyStorageObject,
  reconcileStorageInventory,
  type StorageBucketObject,
} from '@/domain/storage/storage-reconciliation-rules';

const BUCKETS = { submissions: 'submissions', certificates: 'certificates', assets: 'assets' };
const T = '0a1b2c3d-0000-4000-8000-000000000001';
const E = '0a1b2c3d-0000-4000-8000-000000000002';
const C = '0a1b2c3d-0000-4000-8000-000000000003';
const U = '0a1b2c3d-0000-4000-8000-000000000004';
const SUMIDO = '0a1b2c3d-0000-4000-8000-0000000000ff';
const ANTIGO = new Date('2020-01-01');

const objeto = (bucket: string, key: string): StorageBucketObject => ({
  bucket,
  key,
  sizeBytes: 10,
  lastModified: ANTIGO,
});

describe('F174 · a quem pertence cada objeto', () => {
  const casos: [string, string, unknown][] = [
    ['submissions', `tenants/${T}/eventos/${E}/submissoes/s/paper/v1/a.pdf`, { kind: 'referenced' }],
    ['submissions', `tenants/${T}/eventos/${E}/palestrantes/a/slides.pdf`, { kind: 'referenced' }],
    ['certificates', `tenants/${T}/events/${E}/certificates/${C}/certificado.pdf`, { kind: 'referenced' }],
    [
      'certificates',
      `tenants/${T}/events/${E}/certificates/${C}/certificado.svg`,
      { kind: 'referenced', refKey: `tenants/${T}/events/${E}/certificates/${C}/certificado.pdf` },
    ],
    ['certificates', `tenants/${T}/certificate-templates/x/fundo.jpg`, { kind: 'referenced' }],
    [
      'assets',
      `tenants/${T}/eventos/${E}/assets/cover/u-capa@1920x1080.w480.webp`,
      { kind: 'referenced', refKey: `tenants/${T}/eventos/${E}/assets/cover/u-capa@1920x1080.webp` },
    ],
    [
      'assets',
      `thumbs/tenants/${T}/eventos/${E}/assets/cover/u-capa.webp.webp`,
      { kind: 'referenced', refKey: `tenants/${T}/eventos/${E}/assets/cover/u-capa.webp` },
    ],
    ['assets', `tenants/${T}/pagina/logo/u-logo.webp`, { kind: 'owner', owner: 'tenant', id: T }],
    ['assets', `users/${U}/avatar/u.webp`, { kind: 'owner', owner: 'user', id: U }],
    ['assets', 'prova/qualquer-coisa.txt', { kind: 'unknown' }],
    // O padrão vale no bucket do gravador: a mesma chave em outro bucket é de outra coisa.
    ['assets', `tenants/${T}/certificate-templates/x/fundo.jpg`, { kind: 'unknown' }],
    ['certificates', `users/${U}/avatar/u.webp`, { kind: 'unknown' }],
  ];

  it.each(casos)('%s/%s', (bucket, key, esperado) => {
    expect(classifyStorageObject({ bucket, key }, BUCKETS)).toMatchObject(esperado as object);
  });
});

describe('F174 · o que pode ser apagado', () => {
  const owners = { tenantIds: new Set([T]), userIds: new Set([U]) };
  const pdf = `tenants/${T}/events/${E}/certificates/${C}/certificado.pdf`;
  const arte = `tenants/${T}/certificate-templates/x/fundo.jpg`;

  const relatorio = reconcileStorageInventory({
    buckets: BUCKETS,
    owners,
    now: new Date('2026-12-01'),
    dbRefs: [
      { bucket: 'certificates', key: pdf, source: 'certificate' },
      { bucket: 'certificates', key: arte, source: 'certificate_template' },
    ],
    bucketObjects: [
      objeto('certificates', pdf),
      objeto('certificates', pdf.replace('.pdf', '.svg')),
      objeto('certificates', arte),
      objeto('assets', `users/${U}/avatar/u.webp`),
      objeto('assets', `tenants/${T}/pagina/logo/u-logo.webp`),
      objeto('assets', 'prova/f170.txt'),
      objeto('assets', `users/${SUMIDO}/avatar/u.webp`),
      objeto('assets', `tenants/${SUMIDO}/pagina/logo/u-logo.webp`),
      objeto('certificates', `tenants/${T}/events/${E}/certificates/outro/certificado.svg`),
    ],
  });
  const orfaos = relatorio.orphansInBucket.map((o) => o.key);

  it('a foto de quem existe, a página de quem existe, o .svg do PDF vivo e a arte do modelo ficam', () => {
    expect(orfaos).not.toContain(`users/${U}/avatar/u.webp`);
    expect(orfaos).not.toContain(`tenants/${T}/pagina/logo/u-logo.webp`);
    expect(orfaos).not.toContain(pdf.replace('.pdf', '.svg'));
    expect(orfaos).not.toContain(arte);
  });

  it('a foto e a página de quem não existe mais, e o .svg sem PDF, são órfãos', () => {
    expect(orfaos.sort()).toEqual(
      [
        `users/${SUMIDO}/avatar/u.webp`,
        `tenants/${SUMIDO}/pagina/logo/u-logo.webp`,
        `tenants/${T}/events/${E}/certificates/outro/certificado.svg`,
      ].sort(),
    );
  });

  it('prefixo desconhecido é relatado e nunca entra nos órfãos, por mais antigo que seja', () => {
    expect(relatorio.unclassified.map((o) => o.key)).toEqual(['prova/f170.txt']);
    expect(orfaos).not.toContain('prova/f170.txt');
  });
});

// ─── A catraca. Quem passa a gravar no storage precisa entrar nesta lista — e, com ela, a
// pergunta "a quem pertence o que eu gravo?" precisa ter resposta na regra de domínio. Sem
// resposta, o objeto cai em `unknown` e só é relatado: o esquecimento não apaga nada, mas a
// lista obriga a decidir.
const GRAVADORES: Record<string, string> = {
  'src/app/api/t/[tenantSlug]/midia/[assetId]/miniatura/route.ts': 'thumbs/… (derivado da mídia)',
  'src/lib/admin/asset-service.ts': 'tenants/…/eventos/…/assets/ (media_assets)',
  'src/lib/auth/user-avatar-service.ts': 'users/…/avatar/ (dono: a pessoa)',
  'src/lib/certificates/certificate-service.ts': 'tenants/…/events/…/certificates/… (.pdf e .svg)',
  'src/lib/certificates/certificate-template-service.ts': 'tenants/…/certificate-templates/ (bucket de certificados)',
  'src/lib/review/submission-service.ts': 'tenants/…/eventos/…/submissoes/',
  'src/lib/speakers/material-service.ts': 'tenants/…/eventos/…/palestrantes/',
  'src/lib/storage/stored-image.ts': 'a imagem convertida e seus tamanhos, na chave de quem chamou',
  'src/lib/tenancy/tenant-page-asset-service.ts': 'tenants/…/pagina/ (dono: a instituição)',
};

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = path.join(dir, nome);
    if (statSync(caminho).isDirectory()) return nome === 'generated' ? [] : arquivos(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}

describe('F174 · catraca dos gravadores', () => {
  it('todo arquivo que grava no storage está classificado', () => {
    const raiz = path.resolve(__dirname, '../..');
    const gravadores = arquivos(path.join(raiz, 'src'))
      .map((arquivo) => path.relative(raiz, arquivo).replaceAll('\\', '/'))
      .filter((relativo) => relativo !== 'src/lib/storage/s3-client.ts')
      .filter((relativo) =>
        /\b(putObjectBuffer|createUploadUrl)\s*\(/.test(readFileSync(path.join(raiz, relativo), 'utf8')),
      )
      .sort();

    expect(gravadores).toEqual(Object.keys(GRAVADORES).sort());
  });
});
