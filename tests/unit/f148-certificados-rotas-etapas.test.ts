import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  buildTemplateCreateHref,
  buildTemplateEditHref,
  buildTemplateGalleryHref,
  resolveLegacyTemplateQueryRedirect,
} from '@/domain/certificates/certificate-studio-rules';

const ROOT = process.cwd();

describe('FASE 148 · Estúdio de certificados em rotas dedicadas e fluxo em 2 etapas', () => {
  it('monta rotas canônicas da galeria, etapa 1 (/novo) e etapa 2 (/[id]/editar)', () => {
    const base = '/t/ufba/administracao/eventos/ev-1/certificados/modelos';

    expect(buildTemplateGalleryHref(base)).toBe(base);
    expect(buildTemplateCreateHref(base)).toBe(`${base}/novo`);
    expect(buildTemplateCreateHref(base, 'faixa-lateral')).toBe(`${base}/novo?preset=faixa-lateral`);
    expect(buildTemplateEditHref(base, 'tpl-1')).toBe(`${base}/tpl-1/editar`);
    expect(buildTemplateEditHref(base, 'tpl-1', { saved: true })).toBe(`${base}/tpl-1/editar?salvo=1`);
  });

  it('resolve redirecionamento de compatibilidade para ?modelo= e ?novo= com precedência para ?modelo=', () => {
    const base = '/t/ufba/administracao/certificados/modelos';

    expect(
      resolveLegacyTemplateQueryRedirect({
        basePath: base,
        validTemplateId: 'tpl-1',
        validPresetId: 'minimalista',
        saved: true,
      }),
    ).toBe(`${base}/tpl-1/editar?salvo=1`);

    expect(
      resolveLegacyTemplateQueryRedirect({
        basePath: base,
        validTemplateId: null,
        validPresetId: 'minimalista',
        saved: false,
      }),
    ).toBe(`${base}/novo?preset=minimalista`);

    expect(
      resolveLegacyTemplateQueryRedirect({
        basePath: base,
        validTemplateId: null,
        validPresetId: null,
        saved: false,
      }),
    ).toBeNull();
  });

  it('ordena a galeria com Modelos do evento → Começar de um modelo pronto → Herdados da instituição', () => {
    const src = readFileSync(
      join(ROOT, 'src/components/admin/certificate-templates-screen.tsx'),
      'utf8',
    );
    const idxOwn = src.indexOf('aria-labelledby="modelos"');
    const idxPresets = src.indexOf('aria-labelledby="prontos"');
    const idxInherited = src.indexOf('aria-labelledby="herdados"');

    expect(idxOwn).toBeGreaterThan(-1);
    expect(idxPresets).toBeGreaterThan(idxOwn);
    expect(idxInherited).toBeGreaterThan(idxPresets);
  });

  it('remove jargão técnico "bucket" do painel de arte de fundo e posiciona arte/prévia no workbench', () => {
    const bgSrc = readFileSync(
      join(ROOT, 'src/components/admin/certificate-template/background-asset-panel.tsx'),
      'utf8',
    );
    const workbenchSrc = readFileSync(
      join(ROOT, 'src/components/admin/certificate-template/template-workbench.tsx'),
      'utf8',
    );

    expect(bgSrc.toLowerCase()).not.toContain('bucket');
    expect(workbenchSrc.indexOf('{backgroundSlot}')).toBeLessThan(
      workbenchSrc.indexOf('Palco ao vivo'),
    );
    expect(workbenchSrc.indexOf('<StudioToolbar')).toBeGreaterThan(
      workbenchSrc.indexOf('Palco ao vivo'),
    );
    expect(workbenchSrc.indexOf('{refreshPreviewSlot}')).toBeGreaterThan(
      workbenchSrc.indexOf('Palco ao vivo'),
    );
  });
});
