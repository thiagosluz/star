import { describe, expect, it } from 'vitest';

import {
  buildSponsorSlugFromCompany,
  defaultMediaKitContent,
  hexToPdfRgb,
  isMediaKitInquiryStatus,
  isMediaKitPdfFormat,
  mediaKitPdfDimensions,
} from '@/domain/sponsors/media-kit-rules';
import {
  improveMediaKitBioLocal,
  isMediaKitBioTone,
} from '@/domain/sponsors/media-kit-assist-rules';
import { renderMediaKitPdf } from '@/lib/sponsors/media-kit-pdf';

describe('FASE 152 — Mídia Kit PDF vetorial, assistente de bio e conversão de propostas', () => {
  it('valida formatos de PDF, dimensões e conversão hex → RGB normalizado', () => {
    expect(isMediaKitPdfFormat('a4')).toBe(true);
    expect(isMediaKitPdfFormat('presentation')).toBe(true);
    expect(isMediaKitPdfFormat('letter')).toBe(false);

    expect(mediaKitPdfDimensions('a4')).toEqual({
      widthPt: 595.28,
      heightPt: 841.89,
      label: 'A4 retrato',
    });
    expect(mediaKitPdfDimensions('presentation')).toEqual({
      widthPt: 960,
      heightPt: 540,
      label: 'Apresentação 16:9',
    });

    expect(hexToPdfRgb('#2563eb')).toEqual([0.145, 0.388, 0.922]);
    // Cor inválida cai no fallback seguro
    expect(hexToPdfRgb('javascript:alert(1)', '#0f766e')).toEqual([0.059, 0.463, 0.431]);
  });

  it('gera PDF vetorial A4 (2 páginas) válido, determinístico e com WinAnsi', () => {
    const content = defaultMediaKitContent({
      brandName: 'Congresso de Inovação & Educação',
      location: 'Salvador, BA',
      eventPeriodLabel: '14 a 16 de dezembro de 2026',
    });
    const fixedDate = new Date('2026-12-01T12:00:00.000Z');

    const pdfA = renderMediaKitPdf({
      format: 'a4',
      layout: 'CORPORATE',
      primaryColor: '#2563eb',
      secondaryColor: '#0f766e',
      tenantName: 'UFBA Demo',
      publicUrl: 'http://localhost:3000/t/ufba-demo/eventos/congresso-2026/midiakit',
      content,
      generatedAt: fixedDate,
    });

    const pdfB = renderMediaKitPdf({
      format: 'a4',
      layout: 'CORPORATE',
      primaryColor: '#2563eb',
      secondaryColor: '#0f766e',
      tenantName: 'UFBA Demo',
      publicUrl: 'http://localhost:3000/t/ufba-demo/eventos/congresso-2026/midiakit',
      content,
      generatedAt: fixedDate,
    });

    expect(pdfA.equals(pdfB)).toBe(true);
    const latin1 = pdfA.toString('latin1');
    expect(latin1.startsWith('%PDF-1.4\n')).toBe(true);
    expect(latin1.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(latin1).toContain('/Count 2');
    expect(latin1).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(latin1).toContain('/Encoding /WinAnsiEncoding');
    expect(latin1).toContain('Congresso de Inova');
  });

  it('gera PDF vetorial Apresentação 16:9 (4 slides) com QR Code vetorial', () => {
    const content = defaultMediaKitContent({ brandName: 'Summit Tech 2026' });
    const pdf = renderMediaKitPdf({
      format: 'presentation',
      layout: 'CREATIVE',
      primaryColor: '#7c3aed',
      secondaryColor: '#ec4899',
      tenantName: 'Instituto Tech',
      publicUrl: 'http://localhost:3000/t/inst/eventos/summit/midiakit',
      content,
    });

    const latin1 = pdf.toString('latin1');
    expect(latin1.startsWith('%PDF-1.4\n')).toBe(true);
    expect(latin1).toContain('/Count 4');
    expect(latin1).toContain('/MediaBox [0 0 960 540]');
    expect(latin1).toContain('COTAS COMERCIAIS E CONTATO');
  });

  it('aprimora a bio nos 3 tons usando indicadores reais do evento', () => {
    expect(isMediaKitBioTone('EXECUTIVE')).toBe(true);
    expect(isMediaKitBioTone('IMPACT')).toBe(true);
    expect(isMediaKitBioTone('INVITING')).toBe(true);
    expect(isMediaKitBioTone('UNKNOWN')).toBe(false);

    const base = {
      brandName: 'Semana Acadêmica 2026',
      niche: 'Computação e Dados',
      location: 'Salvador, BA',
      eventPeriodLabel: '10 a 12 de novembro',
      currentBio: 'Um encontro anual para trocar experiências práticas.',
      expectedAudience: 1200,
      averageReach: 35000,
      engagementRate: 7.5,
      contentHours: 24,
      pastEditions: 5,
    };

    const exec = improveMediaKitBioLocal({ ...base, tone: 'EXECUTIVE' });
    const impact = improveMediaKitBioLocal({ ...base, tone: 'IMPACT' });
    const inviting = improveMediaKitBioLocal({ ...base, tone: 'INVITING' });

    expect(exec).toContain('Semana Acadêmica 2026');
    expect(exec).toContain('1.200 participantes');
    expect(exec).toContain('35 mil pessoas');
    expect(impact).toContain('Patrocine');
    expect(inviting).toContain('Conheça o Semana Acadêmica 2026');
    expect(exec).not.toBe(impact);
    expect(impact).not.toBe(inviting);
  });

  it('valida status de proposta e gera slug seguro ao converter empresa em patrocinador', () => {
    expect(isMediaKitInquiryStatus('NEW')).toBe(true);
    expect(isMediaKitInquiryStatus('IN_CONVERSATION')).toBe(true);
    expect(isMediaKitInquiryStatus('CONVERTED')).toBe(true);
    expect(isMediaKitInquiryStatus('DECLINED')).toBe(true);
    expect(isMediaKitInquiryStatus('ARCHIVED')).toBe(false);

    expect(buildSponsorSlugFromCompany('Açaí & Cloud Soluções Ltda!', 'a1b2c3')).toBe(
      'acai-cloud-solucoes-ltda-a1b2c3',
    );
    expect(buildSponsorSlugFromCompany('   ', 'ff00')).toBe('patrocinador-ff00');
  });
});
