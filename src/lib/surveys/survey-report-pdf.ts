/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RELATÓRIO EXECUTIVO PDF — Pesquisa de Satisfação Pós-Evento (FASE 154 · ADR-560)
 *
 *  PDF 1.4 100% vetorial e determinístico (`assemblePdf`, `WinAnsiEncoding`)
 *  em formato A4 retrato com:
 *    • KPIs de adesão, NPS, zona de qualidade e média em estrelas;
 *    • Barra segmentada vetorial de Promotores × Neutros × Detratores;
 *    • Histograma de estrelas (5 → 1) e médias por critério;
 *    • Síntese executiva, temas recorrentes e destaques/melhorias anonimizados.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import {
  assemblePdf,
  escapePdfText,
  pdfDate,
  wrapText,
} from '@/lib/documents/pdf-text';
import { NPS_ZONE_META } from '@/domain/surveys/survey-rules';
import type { SurveyAnalyticsReport } from '@/domain/surveys/survey-analytics-rules';
import { concordarPt } from '@/domain/shared/text-rules';

export interface RenderSurveyReportPdfInput {
  tenantName: string;
  eventTitle: string;
  surveyTitle: string;
  report: SurveyAnalyticsReport;
  generatedAt?: Date;
}

function toWinAnsiSafe(raw: string): string {
  return raw
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2022/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function pdfText(raw: string): string {
  return escapePdfText(toWinAnsiSafe(raw));
}

const W = 595.28;
const H = 841.89;
const BRAND: [number, number, number] = [0.208, 0.145, 0.804];
const GREEN: [number, number, number] = [0.055, 0.569, 0.376];
const AMBER: [number, number, number] = [0.851, 0.467, 0.024];
const RED: [number, number, number] = [0.863, 0.149, 0.149];
const INK: [number, number, number] = [0.09, 0.11, 0.16];
const MUTED: [number, number, number] = [0.38, 0.42, 0.49];
const BORDER: [number, number, number] = [0.85, 0.87, 0.91];
const SURFACE: [number, number, number] = [0.96, 0.97, 0.99];
const WHITE: [number, number, number] = [1, 1, 1];

class ReportCanvas {
  readonly cmds: string[] = [];

  private py(topY: number): number {
    return Math.round((H - topY) * 100) / 100;
  }

  fillRect(x: number, topY: number, w: number, h: number, rgb: [number, number, number]) {
    if (w <= 0 || h <= 0) return;
    this.cmds.push(`q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg ${x} ${this.py(topY + h)} ${w} ${h} re f Q`);
  }

  strokeRect(x: number, topY: number, w: number, h: number, rgb: [number, number, number], lw = 0.7) {
    this.cmds.push(`q ${lw} w ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${x} ${this.py(topY + h)} ${w} ${h} re S Q`);
  }

  text(
    str: string,
    x: number,
    topBaselineY: number,
    size: number,
    opts?: { bold?: boolean; rgb?: [number, number, number] },
  ) {
    const font = opts?.bold ? 'F2' : 'F1';
    const rgb = opts?.rgb ?? INK;
    this.cmds.push(
      `BT /${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x} ${this.py(topBaselineY)} Tm (${pdfText(str)}) Tj ET`,
    );
  }

  wrappedText(
    str: string,
    x: number,
    topBaselineY: number,
    size: number,
    maxChars: number,
    lineHeight: number,
    maxLines: number,
    opts?: { bold?: boolean; rgb?: [number, number, number] },
  ): number {
    const lines = wrapText(toWinAnsiSafe(str), maxChars).slice(0, maxLines);
    let y = topBaselineY;
    for (const line of lines) {
      this.text(line, x, y, size, opts);
      y += lineHeight;
    }
    return y;
  }

  toStream(): string {
    return this.cmds.join('\n');
  }
}

export function renderSurveyReportPdf(input: RenderSurveyReportPdfInput): Buffer {
  const { report } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const dateLabel = generatedAt.toLocaleDateString('pt-BR', { timeZone: 'UTC' });

  const p1 = new ReportCanvas();

  // Cabeçalho
  p1.fillRect(0, 0, W, 108, BRAND);
  p1.text('RELATÓRIO EXECUTIVO DE SATISFAÇÃO PÓS-EVENTO', 36, 32, 8.5, {
    bold: true,
    rgb: [0.88, 0.91, 1],
  });
  p1.text(input.eventTitle.slice(0, 52), 36, 62, 19, { bold: true, rgb: WHITE });
  p1.text(`${input.tenantName}  ·  ${input.surveyTitle}  ·  Gerado em ${dateLabel}`.slice(0, 96), 36, 86, 9, {
    rgb: [0.92, 0.95, 1],
  });

  // KPIs
  let y = 128;
  const npsText =
    report.metrics.npsScore !== null
      ? `${report.metrics.npsScore > 0 ? '+' : ''}${report.metrics.npsScore}`
      : '-';
  const zoneText = report.metrics.npsZone ? NPS_ZONE_META[report.metrics.npsZone].label : 'Sem respostas';
  const rateText =
    report.metrics.responseRatePercent !== null
      ? `${report.metrics.responseRatePercent.toLocaleString('pt-BR')}%`
      : '-';
  const avgText =
    report.metrics.averageOverallRating !== null
      ? `${report.metrics.averageOverallRating.toLocaleString('pt-BR')} / 5`
      : '-';

  const kpis = [
    { label: 'Respostas', value: String(report.metrics.totalResponses), sub: concordarPt(`${report.metrics.eligibleCount} inscrito(s)`) },
    { label: 'Taxa de adesão', value: rateText, sub: 'sobre inscritos' },
    { label: 'NPS do evento', value: npsText, sub: zoneText },
    { label: 'Média geral', value: avgText, sub: 'escala 1 a 5 estrelas' },
  ];

  const cardW = (W - 72 - 30) / 4;
  kpis.forEach((kpi, idx) => {
    const cx = 36 + idx * (cardW + 10);
    p1.fillRect(cx, y, cardW, 62, SURFACE);
    p1.strokeRect(cx, y, cardW, 62, BORDER);
    p1.text(kpi.label.toUpperCase(), cx + 10, y + 16, 7.5, { bold: true, rgb: MUTED });
    p1.text(kpi.value, cx + 10, y + 38, 16, { bold: true, rgb: INK });
    p1.text(kpi.sub.slice(0, 22), cx + 10, y + 52, 7.5, { rgb: MUTED });
  });
  y += 80;

  // Síntese Executiva
  p1.text('SÍNTESE EXECUTIVA', 36, y, 9, { bold: true, rgb: BRAND });
  y += 14;
  p1.fillRect(36, y, W - 72, 62, SURFACE);
  p1.strokeRect(36, y, W - 72, 62, BORDER);
  p1.wrappedText(report.executiveSummary, 46, y + 16, 9.5, 88, 13.5, 4, { rgb: INK });
  y += 78;

  // Barra segmentada de NPS
  p1.text('DISTRIBUIÇÃO DE NPS (PROMOTORES × NEUTROS × DETRATORES)', 36, y, 9, {
    bold: true,
    rgb: BRAND,
  });
  y += 14;
  const barW = W - 72;
  const pW = Math.round((barW * report.promotersPct) / 100);
  const nW = Math.round((barW * report.passivesPct) / 100);
  const dW = Math.max(0, barW - pW - nW);
  if (report.metrics.totalResponses > 0) {
    p1.fillRect(36, y, pW, 14, GREEN);
    p1.fillRect(36 + pW, y, nW, 14, AMBER);
    p1.fillRect(36 + pW + nW, y, dW, 14, RED);
  } else {
    p1.fillRect(36, y, barW, 14, BORDER);
  }
  y += 26;
  p1.text(
    `Promotores (9-10): ${report.metrics.promoters} (${report.promotersPct}%)   ·   Neutros (7-8): ${report.metrics.passives} (${report.passivesPct}%)   ·   Detratores (0-6): ${report.metrics.detractors} (${report.detractorsPct}%)`,
    36,
    y,
    8.5,
    { rgb: MUTED },
  );
  y += 24;

  // Coluna Esquerda: Estrelas 5→1 · Coluna Direita: Critérios RATING_5
  const colW = (W - 72 - 20) / 2;
  const leftX = 36;
  const rightX = 36 + colW + 20;

  p1.text('DISTRIBUIÇÃO DE NOTAS (1 A 5 ESTRELAS)', leftX, y, 8.5, { bold: true, rgb: BRAND });
  p1.text('MÉDIA POR CRITÉRIO AVALIADO', rightX, y, 8.5, { bold: true, rgb: BRAND });
  y += 16;

  let ly = y;
  for (const row of report.ratingDistribution) {
    p1.text(`${row.stars} estrelas`, leftX, ly, 8.5, { rgb: INK });
    p1.text(`${row.count} (${row.percent}%)`, leftX + colW - 56, ly, 8.5, { bold: true, rgb: INK });
    p1.fillRect(leftX, ly + 4, colW, 5, [0.91, 0.93, 0.96]);
    p1.fillRect(leftX, ly + 4, Math.round((colW * row.percent) / 100), 5, BRAND);
    ly += 21;
  }

  let ry = y;
  const rated = report.questionBreakdowns.filter((q) => q.type === 'RATING_5').slice(0, 5);
  if (rated.length === 0) {
    p1.text('Nenhum critério de 1-5 estrelas configurado.', rightX, ry, 8.5, { rgb: MUTED });
  } else {
    for (const q of rated) {
      const avg = q.averageRating ?? 0;
      p1.text(q.label.slice(0, 34), rightX, ry, 8.5, { rgb: INK });
      p1.text(q.averageRating !== null ? `${avg.toLocaleString('pt-BR')}/5` : '-', rightX + colW - 34, ry, 8.5, {
        bold: true,
        rgb: INK,
      });
      p1.fillRect(rightX, ry + 4, colW, 5, [0.91, 0.93, 0.96]);
      p1.fillRect(rightX, ry + 4, Math.round((colW * avg) / 5), 5, GREEN);
      ry += 21;
    }
  }

  y = Math.max(ly, ry) + 20;

  // Temas recorrentes + comentários de destaque
  p1.text('TEMAS MAIS CITADOS NAS RESPOSTAS ABERTAS', 36, y, 9, { bold: true, rgb: BRAND });
  y += 16;

  const posThemes =
    report.highlightThemes.length > 0
      ? report.highlightThemes.map((t) => `${t.term} (${t.count})`).join(' · ')
      : 'Sem citações recorrentes ainda.';
  const impThemes =
    report.improvementThemes.length > 0
      ? report.improvementThemes.map((t) => `${t.term} (${t.count})`).join(' · ')
      : 'Sem citações recorrentes ainda.';

  p1.text('Onde acertamos:', 36, y, 8.5, { bold: true, rgb: GREEN });
  y = p1.wrappedText(posThemes, 118, y, 8.5, 72, 12.5, 2, { rgb: INK }) + 4;

  p1.text('Onde melhorar:', 36, y, 8.5, { bold: true, rgb: AMBER });
  y = p1.wrappedText(impThemes, 118, y, 8.5, 72, 12.5, 2, { rgb: INK }) + 14;

  // Amostra de feedbacks recentes
  const withComments = report.feedbackEntries
    .filter((f) => f.highlightsText || f.improvementsText)
    .slice(0, 4);

  if (withComments.length > 0 && y < H - 110) {
    p1.text('AMOSTRA DE FEEDBACKS RECENTES', 36, y, 9, { bold: true, rgb: BRAND });
    y += 14;
    for (const entry of withComments) {
      if (y > H - 70) break;
      const snippet = [
        entry.highlightsText ? `Acertos: ${entry.highlightsText}` : '',
        entry.improvementsText ? `Melhorias: ${entry.improvementsText}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      p1.text(
        `${entry.respondentLabel} (NPS ${entry.npsScore} · ${entry.overallRating}/5)`,
        36,
        y,
        8,
        { bold: true, rgb: MUTED },
      );
      y = p1.wrappedText(snippet, 36, y + 11, 8.5, 92, 11.5, 2, { rgb: INK }) + 6;
    }
  }

  // Rodapé
  p1.fillRect(36, H - 34, W - 72, 0.6, BORDER);
  p1.text(`Koveno · Relatório Pós-Evento · ${input.tenantName}`, 36, H - 20, 8, { rgb: MUTED });
  p1.text('Página 1 de 1', W - 90, H - 20, 8, { rgb: MUTED });

  const streamBytes = Buffer.from(p1.toStream(), 'latin1');
  const created = pdfDate(generatedAt);

  return assemblePdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [6 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title (${pdfText(`Relatorio de Satisfacao - ${input.eventTitle}`)}) /Author (${pdfText(input.tenantName)}) /Creator (Koveno) /CreationDate (D:${created}) >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 7 0 R >>`,
    Buffer.concat([
      Buffer.from(`<< /Length ${streamBytes.length} >>\nstream\n`, 'latin1'),
      streamBytes,
      Buffer.from('\nendstream', 'latin1'),
    ]),
  ]);
}
