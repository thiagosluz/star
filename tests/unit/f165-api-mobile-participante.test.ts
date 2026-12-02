/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UNITÁRIO + CATRACA ESTRUTURAL — API Mobile v1 do Participante (FASE 165)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  buildMobileCertificateDownloadPath,
  mapCredentialErrorToMobileCode,
  parseMobileEventIdParam,
  parseMobileLimitParam,
  parseMobilePageParam,
  parseMobileRequiredEventIdParam,
} from '@/domain/mobile/mobile-participant-rules';

const PARTICIPANT_ROUTES = [
  'src/app/api/mobile/v1/t/[tenantSlug]/eventos/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/minhas-inscricoes/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/minha-agenda/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/meu-cracha/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/certificados/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/minhas-mensagens/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/minhas-mensagens/[messageId]/ler/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/gamificacao/route.ts',
] as const;

describe('FASE 165 — Regras puras da API Mobile v1 do Participante', () => {
  it('parseMobileEventIdParam aceita vazio como null e rejeita não-UUID', () => {
    expect(parseMobileEventIdParam(null)).toEqual({ ok: true, eventId: null });
    expect(parseMobileEventIdParam('   ')).toEqual({ ok: true, eventId: null });

    const validId = '0195a3d4-7e12-7000-8000-000000000001';
    expect(parseMobileEventIdParam(` ${validId} `)).toEqual({ ok: true, eventId: validId });

    const bad = parseMobileEventIdParam('nao-e-uuid');
    expect(bad.ok).toBe(false);
  });

  it('parseMobileRequiredEventIdParam exige UUID válido', () => {
    expect(parseMobileRequiredEventIdParam(null).ok).toBe(false);
    expect(parseMobileRequiredEventIdParam('').ok).toBe(false);
    expect(parseMobileRequiredEventIdParam('abc').ok).toBe(false);

    const validId = '0195a3d4-7e12-7000-8000-000000000002';
    expect(parseMobileRequiredEventIdParam(validId)).toEqual({ ok: true, eventId: validId });
  });

  it('parseMobileLimitParam e parseMobilePageParam aplicam limites seguros', () => {
    expect(parseMobileLimitParam(null, 20, 50)).toBe(20);
    expect(parseMobileLimitParam('0', 20, 50)).toBe(20);
    expect(parseMobileLimitParam('-5', 20, 50)).toBe(20);
    expect(parseMobileLimitParam('999', 20, 50)).toBe(50);
    expect(parseMobileLimitParam('12', 20, 50)).toBe(12);

    expect(parseMobilePageParam(null)).toBe(1);
    expect(parseMobilePageParam('0')).toBe(1);
    expect(parseMobilePageParam('-2')).toBe(1);
    expect(parseMobilePageParam('3')).toBe(3);
  });

  it('mapCredentialErrorToMobileCode mapeia códigos do serviço de crachás', () => {
    expect(mapCredentialErrorToMobileCode('NOT_FOUND')).toBe('NOT_FOUND');
    expect(mapCredentialErrorToMobileCode('NO_ELIGIBLE')).toBe('FORBIDDEN');
    expect(mapCredentialErrorToMobileCode('INVALID_INPUT')).toBe('INVALID_INPUT');
    expect(mapCredentialErrorToMobileCode('INTERNAL')).toBe('INTERNAL_ERROR');
  });

  it('buildMobileCertificateDownloadPath codifica código de validação', () => {
    expect(buildMobileCertificateDownloadPath('KOV-2026-ABCD')).toBe(
      '/api/certificados/KOV-2026-ABCD/arquivo',
    );
  });
});

describe('FASE 165 — Catraca estrutural das 8 rotas REST do Participante', () => {
  it.each(PARTICIPANT_ROUTES)(
    '%s usa force-dynamic, guardMobileTenantRoute e envelope padronizado',
    (relativePath) => {
      const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
      expect(source).toContain("export const dynamic = 'force-dynamic'");
      expect(source).toContain('guardMobileTenantRoute');
      expect(source).toContain('mobileJsonOk');
    },
  );

  it('minha-agenda não vaza URLs brutas de sala online no payload JSON (ADR-577)', () => {
    const agendaSource = readFileSync(
      join(process.cwd(), 'src/app/api/mobile/v1/t/[tenantSlug]/minha-agenda/route.ts'),
      'utf8',
    );
    expect(agendaSource).not.toContain('onlineRooms:');
    expect(agendaSource).not.toContain('eventOnlineUrl:');
  });
});
