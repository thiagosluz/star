/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RENDERIZADOR PDF VETORIAL — Mídia Kit de Patrocínio (FASE 152 · ADR-552)
 *
 *  Gera um PDF 1.4 100% vetorial e determinístico usando as primitivas canônicas
 *  do projeto (`assemblePdf`, `buildQrMatrix`, `escapePdfText`, `wrapText`,
 *  `pdfDate`) — zero Chromium/Puppeteer, sem binários externos, funciona em
 *  qualquer container Alpine/Node com acentuação pt-BR (WinAnsiEncoding).
 *
 *  Dois formatos nativos:
 *    • `a4`           → Dossiê A4 retrato (595,28 × 841,89 pt, 2 páginas)
 *    • `presentation` → Apresentação 16:9 paisagem (960 × 540 pt, 4 slides)
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import {
  assemblePdf,
  buildQrMatrix,
  escapePdfText,
  pdfDate,
  wrapText,
} from '@/lib/documents/pdf-text';
import {
  MEDIA_KIT_LAYOUT_META,
  MEDIA_KIT_SOCIAL_LABELS,
  formatCompactNumber,
  hexToPdfRgb,
  mediaKitPdfDimensions,
  normalizeDemographicBars,
  type MediaKitContent,
  type MediaKitLayout,
  type MediaKitPdfFormat,
} from '@/domain/sponsors/media-kit-rules';

export interface RenderMediaKitPdfInput {
  format: MediaKitPdfFormat;
  layout: MediaKitLayout;
  primaryColor: string;
  secondaryColor: string;
  tenantName: string;
  publicUrl: string;
  content: MediaKitContent;
  generatedAt?: Date;
}

/** Normaliza caracteres fora do WinAnsi (ex.: emojis, travessões exóticos) para não corromper o stream PDF. */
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

function rgbFill(rgb: [number, number, number]): string {
  return `${rgb[0]} ${rgb[1]} ${rgb[2]} rg`;
}

function rgbStroke(rgb: [number, number, number]): string {
  return `${rgb[0]} ${rgb[1]} ${rgb[2]} RG`;
}

/** Mistura uma cor RGB com branco (`amount = 0.9` produz um fundo pastel suave). */
function tintRgb(rgb: [number, number, number], whiteRatio: number): [number, number, number] {
  const mix = (c: number) => Math.round((c * (1 - whiteRatio) + whiteRatio) * 1000) / 1000;
  return [mix(rgb[0]), mix(rgb[1]), mix(rgb[2])];
}

class PageCanvas {
  readonly cmds: string[] = [];
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  /** Converte coordenada Y medida a partir do TOPO para a origem inferior-esquerda do PDF. */
  private py(topY: number): number {
    return Math.round((this.height - topY) * 100) / 100;
  }

  fillRect(x: number, topY: number, w: number, h: number, rgb: [number, number, number]) {
    this.cmds.push(`q ${rgbFill(rgb)} ${x} ${this.py(topY + h)} ${w} ${h} re f Q`);
  }

  strokeRect(
    x: number,
    topY: number,
    w: number,
    h: number,
    rgb: [number, number, number],
    lineWidth = 0.8,
  ) {
    this.cmds.push(
      `q ${lineWidth} w ${rgbStroke(rgb)} ${x} ${this.py(topY + h)} ${w} ${h} re S Q`,
    );
  }

  text(
    str: string,
    x: number,
    topBaselineY: number,
    size: number,
    opts?: { bold?: boolean; rgb?: [number, number, number] },
  ) {
    const font = opts?.bold ? 'F2' : 'F1';
    const rgb = opts?.rgb ?? [0.1, 0.12, 0.18];
    this.cmds.push(
      `BT /${font} ${size} Tf ${rgbFill(rgb)} 1 0 0 1 ${x} ${this.py(topBaselineY)} Tm (${pdfText(str)}) Tj ET`,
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

  drawQr(url: string, x: number, topY: number, boxSize: number) {
    const matrix = buildQrMatrix(url);
    const quiet = 2;
    const totalModules = matrix.size + quiet * 2;
    const moduleSize = boxSize / totalModules;

    this.fillRect(x, topY, boxSize, boxSize, [1, 1, 1]);
    this.strokeRect(x, topY, boxSize, boxSize, [0.82, 0.84, 0.88], 0.7);

    const rects: string[] = ['q 0.08 0.1 0.15 rg'];
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (matrix.data[row * matrix.size + col]) {
          const rx = Math.round((x + (col + quiet) * moduleSize) * 100) / 100;
          const ry = Math.round((this.height - (topY + (row + quiet + 1) * moduleSize)) * 100) / 100;
          const ms = Math.round(moduleSize * 100) / 100;
          rects.push(`${rx} ${ry} ${ms} ${ms} re`);
        }
      }
    }
    rects.push('f Q');
    this.cmds.push(rects.join(' '));
  }

  toStream(): string {
    return this.cmds.join('\n');
  }
}

const INK: [number, number, number] = [0.09, 0.11, 0.16];
const MUTED: [number, number, number] = [0.38, 0.42, 0.49];
const BORDER: [number, number, number] = [0.85, 0.87, 0.91];
const WHITE: [number, number, number] = [1, 1, 1];
const SURFACE: [number, number, number] = [0.97, 0.98, 0.99];

function drawFooter(
  page: PageCanvas,
  tenantName: string,
  layout: MediaKitLayout,
  pageNum: number,
  totalPages: number,
) {
  const y = page.height - 22;
  page.fillRect(36, page.height - 34, page.width - 72, 0.6, BORDER);
  page.text(
    `Mídia Kit de Patrocínio · ${tenantName} · Modelo ${MEDIA_KIT_LAYOUT_META[layout].label}`,
    36,
    y,
    8,
    { rgb: MUTED },
  );
  page.text(`Página ${pageNum} de ${totalPages}`, page.width - 95, y, 8, { rgb: MUTED });
}

function drawDemographicBlock(
  page: PageCanvas,
  title: string,
  items: readonly { label: string; percent: number }[],
  x: number,
  topY: number,
  width: number,
  barRgb: [number, number, number],
) {
  page.text(title.toUpperCase(), x, topY + 10, 8, { bold: true, rgb: MUTED });
  const bars = normalizeDemographicBars(items).slice(0, 5);
  let y = topY + 24;
  for (const item of bars) {
    page.text(item.label.slice(0, 26), x, y, 9, { rgb: INK });
    page.text(`${item.percent}%`, x + width - 26, y, 9, { bold: true, rgb: INK });
    page.fillRect(x, y + 4, width, 5, [0.91, 0.93, 0.96]);
    const fillW = Math.max(4, Math.round((width * item.widthPct) / 100));
    page.fillRect(x, y + 4, fillW, 5, barRgb);
    y += 22;
  }
}

function renderA4Pages(input: RenderMediaKitPdfInput): string[] {
  const { widthPt, heightPt } = mediaKitPdfDimensions('a4');
  const primary = hexToPdfRgb(input.primaryColor);
  const secondary = hexToPdfRgb(input.secondaryColor);
  const softPrimary = tintRgb(primary, 0.91);
  const softSecondary = tintRgb(secondary, 0.92);
  const { content } = input;

  // ── Página 1: Identidade, Bio, Métricas, Redes e Demografia ────────────────
  const p1 = new PageCanvas(widthPt, heightPt);
  const isMinimal = input.layout === 'MINIMAL';

  if (isMinimal) {
    p1.fillRect(0, 0, widthPt, 8, primary);
    p1.text(content.profile.niche.toUpperCase(), 36, 40, 8.5, { bold: true, rgb: primary });
    p1.text(content.profile.brandName.slice(0, 48), 36, 66, 22, { bold: true, rgb: INK });
    p1.wrappedText(
      [input.tenantName, content.profile.location, content.profile.eventPeriodLabel]
        .filter(Boolean)
        .join('  ·  '),
      36,
      86,
      9,
      98,
      12,
      2,
      { rgb: MUTED },
    );
    p1.fillRect(36, 108, widthPt - 72, 1, BORDER);
  } else {
    p1.fillRect(0, 0, widthPt, 134, primary);
    p1.fillRect(0, 128, widthPt, 6, secondary);
    p1.text(
      `MÍDIA KIT DE PATROCÍNIO · ${content.profile.niche.toUpperCase()}`,
      36,
      36,
      8.5,
      { bold: true, rgb: WHITE },
    );
    p1.text(content.profile.brandName.slice(0, 48), 36, 68, 21, { bold: true, rgb: WHITE });
    p1.wrappedText(
      [input.tenantName, content.profile.location, content.profile.eventPeriodLabel]
        .filter(Boolean)
        .join('  ·  '),
      36,
      92,
      9,
      98,
      12.5,
      2,
      { rgb: [0.92, 0.95, 1] },
    );
  }

  // Bio (fluxo livre até 10 linhas sem cortar frases no meio)
  let y = isMinimal ? 126 : 154;
  p1.text('SOBRE O PROJETO', 36, y, 9, { bold: true, rgb: primary });
  y = p1.wrappedText(content.profile.bio, 36, y + 16, 9.5, 92, 13.5, 10, { rgb: INK });

  // KPIs
  y += 14;
  p1.text('INDICADORES E ALCANCE', 36, y, 9, { bold: true, rgb: primary });
  y += 12;
  const kpis = [
    { label: 'Público estimado', value: formatCompactNumber(content.metrics.expectedAudience) },
    { label: 'Alcance médio', value: formatCompactNumber(content.metrics.averageReach) },
    { label: 'Engajamento', value: `${content.metrics.engagementRate.toLocaleString('pt-BR')}%` },
    { label: 'Programação', value: `${content.metrics.contentHours}h` },
  ];
  const cardGap = 10;
  const cardW = (widthPt - 72 - cardGap * 3) / 4;
  kpis.forEach((kpi, idx) => {
    const cx = 36 + idx * (cardW + cardGap);
    p1.fillRect(cx, y, cardW, 56, idx % 2 === 0 ? softPrimary : softSecondary);
    p1.strokeRect(cx, y, cardW, 56, BORDER, 0.6);
    p1.text(kpi.value, cx + 10, y + 26, 16, { bold: true, rgb: INK });
    p1.text(kpi.label, cx + 10, y + 43, 8.5, { rgb: MUTED });
  });
  y += 68;

  if (content.metrics.customHighlight.trim()) {
    p1.fillRect(36, y, widthPt - 72, 24, SURFACE);
    p1.strokeRect(36, y, widthPt - 72, 24, BORDER, 0.6);
    p1.text(`Destaque: ${content.metrics.customHighlight.slice(0, 88)}`, 46, y + 15, 9, {
      bold: true,
      rgb: INK,
    });
    y += 34;
  }

  // Redes sociais
  const activeSocials = content.socials.filter(
    (s) => s.handle.trim() || s.url.trim() || s.followers > 0,
  );
  if (activeSocials.length > 0) {
    y += 8;
    p1.text('CANAIS E REDES SOCIAIS', 36, y, 9, { bold: true, rgb: primary });
    y += 14;
    const socialColW = (widthPt - 72 - 12) / 2;
    activeSocials.slice(0, 6).forEach((s, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const sx = 36 + col * (socialColW + 12);
      const sy = y + row * 24;
      const line = `${MEDIA_KIT_SOCIAL_LABELS[s.platform]}: ${s.handle || 'Ativo'}${
        s.followers > 0 ? ` (${formatCompactNumber(s.followers)} seg.)` : ''
      }`;
      p1.text(line.slice(0, 44), sx, sy + 12, 9.5, { rgb: INK });
    });
    y += Math.ceil(Math.min(activeSocials.length, 6) / 2) * 24 + 12;
  }

  // Demografia
  y = Math.max(y + 8, 470);
  p1.text('PERFIL DEMOGRÁFICO DO PÚBLICO', 36, y, 9, { bold: true, rgb: primary });
  y += 14;
  const demoColW = (widthPt - 72 - 24) / 3;
  drawDemographicBlock(p1, 'Faixa etária', content.demographics.ageGroups, 36, y, demoColW, primary);
  drawDemographicBlock(
    p1,
    'Segmento / Perfil',
    content.demographics.audienceSegments,
    36 + demoColW + 12,
    y,
    demoColW,
    secondary,
  );
  drawDemographicBlock(
    p1,
    'Principais regiões',
    content.demographics.topLocations,
    36 + (demoColW + 12) * 2,
    y,
    demoColW,
    primary,
  );

  drawFooter(p1, input.tenantName, input.layout, 1, 2);

  // ── Página 2: Portfólio, Tabela Comercial, Contato e QR Code ───────────────
  const p2 = new PageCanvas(widthPt, heightPt);
  p2.fillRect(0, 0, widthPt, 8, primary);
  let y2 = 38;

  // Portfólio e Marcas Parceiras
  if (content.portfolio.partnerLogos.length > 0 || content.portfolio.cases.length > 0) {
    p2.text('PORTFÓLIO, CASES E MARCAS PARCEIRAS', 36, y2, 9, { bold: true, rgb: primary });
    y2 += 16;

    if (content.portfolio.cases.length > 0) {
      for (const c of content.portfolio.cases.slice(0, 3)) {
        p2.fillRect(36, y2, widthPt - 72, 34, SURFACE);
        p2.strokeRect(36, y2, widthPt - 72, 34, BORDER, 0.6);
        p2.text(c.title.slice(0, 74), 46, y2 + 14, 10, { bold: true, rgb: INK });
        if (c.subtitle) {
          p2.text(c.subtitle.slice(0, 88), 46, y2 + 27, 8.5, { rgb: MUTED });
        }
        y2 += 40;
      }
    }

    if (content.portfolio.partnerLogos.length > 0) {
      const names = content.portfolio.partnerLogos
        .slice(0, 14)
        .map((p) => p.name)
        .join('  ·  ');
      p2.text('Parceiros anteriores:', 36, y2 + 10, 8.5, { bold: true, rgb: MUTED });
      y2 = p2.wrappedText(names, 36, y2 + 24, 9.5, 88, 13, 3, { rgb: INK }) + 10;
    }
  }

  // Tabela Comercial / Cotas
  y2 += 6;
  p2.text('COTAS E FORMATOS COMERCIAIS', 36, y2, 9, { bold: true, rgb: primary });
  y2 += 14;

  const pkgs = content.commercial.packages.slice(0, 4);
  if (pkgs.length === 0) {
    p2.text('Cotas personalizadas disponíveis sob consulta com a equipe comercial.', 36, y2 + 14, 9.5, {
      rgb: MUTED,
    });
    y2 += 34;
  } else {
    const pkgGap = 12;
    const pkgW = (widthPt - 72 - pkgGap) / 2;
    pkgs.forEach((pkg, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const px = 36 + col * (pkgW + pkgGap);
      const py = y2 + row * 144;
      const badgeRgb = hexToPdfRgb(pkg.badgeColor, input.primaryColor);

      p2.fillRect(px, py, pkgW, 134, pkg.highlighted ? softPrimary : WHITE);
      p2.strokeRect(px, py, pkgW, 134, pkg.highlighted ? primary : BORDER, pkg.highlighted ? 1.2 : 0.7);
      p2.fillRect(px, py, pkgW, 5, badgeRgb);

      p2.text(pkg.name.slice(0, 34), px + 12, py + 24, 11.5, { bold: true, rgb: INK });
      const priceText = content.commercial.showPrices ? pkg.priceLabel || 'Sob consulta' : 'Sob consulta';
      p2.text(priceText.slice(0, 26), px + 12, py + 41, 12, { bold: true, rgb: badgeRgb });
      if (pkg.slotsLabel) {
        p2.text(pkg.slotsLabel.slice(0, 32), px + 12, py + 55, 8.5, { rgb: MUTED });
      }
      let dy = py + 72;
      for (const deliv of pkg.deliverables.slice(0, 4)) {
        p2.text(`- ${deliv.slice(0, 42)}`, px + 12, dy, 8.5, { rgb: INK });
        dy += 13;
      }
    });
    y2 += Math.ceil(pkgs.length / 2) * 144 + 8;
  }

  if (content.commercial.currencyNote.trim()) {
    p2.text(content.commercial.currencyNote.slice(0, 96), 36, y2 + 6, 8.5, { rgb: MUTED });
  }

  // Bloco de Contato + QR Code no rodapé da página 2
  const contactTop = Math.max(y2 + 26, heightPt - 185);
  p2.fillRect(36, contactTop, widthPt - 72, 126, softPrimary);
  p2.strokeRect(36, contactTop, widthPt - 72, 126, primary, 0.8);

  p2.text('CONTATO E PROPOSTA COMERCIAL', 52, contactTop + 24, 9.5, { bold: true, rgb: primary });
  p2.text(
    `Responsável: ${content.contact.contactName || input.tenantName}`.slice(0, 52),
    52,
    contactTop + 44,
    10.5,
    { bold: true, rgb: INK },
  );
  if (content.contact.email) {
    p2.text(`E-mail: ${content.contact.email}`, 52, contactTop + 62, 9.5, { rgb: INK });
  }
  if (content.contact.whatsapp) {
    p2.text(`WhatsApp: ${content.contact.whatsapp}`, 52, contactTop + 78, 9.5, { rgb: INK });
  }
  p2.text('Acesse a versão interativa e envie sua proposta:', 52, contactTop + 98, 8.5, {
    rgb: MUTED,
  });
  p2.text(input.publicUrl.slice(0, 62), 52, contactTop + 112, 8, { bold: true, rgb: primary });

  p2.drawQr(input.publicUrl, widthPt - 36 - 108, contactTop + 12, 96);

  drawFooter(p2, input.tenantName, input.layout, 2, 2);

  return [p1.toStream(), p2.toStream()];
}

function renderPresentationSlides(input: RenderMediaKitPdfInput): string[] {
  const { widthPt, heightPt } = mediaKitPdfDimensions('presentation');
  const primary = hexToPdfRgb(input.primaryColor);
  const secondary = hexToPdfRgb(input.secondaryColor);
  const softPrimary = tintRgb(primary, 0.91);
  const softSecondary = tintRgb(secondary, 0.92);
  const { content } = input;

  // ── Slide 1: Capa & Identidade ─────────────────────────────────────────────
  const s1 = new PageCanvas(widthPt, heightPt);
  s1.fillRect(0, 0, widthPt, 200, primary);
  s1.fillRect(0, 194, widthPt, 6, secondary);
  s1.text(
    `MÍDIA KIT DE PATROCÍNIO · ${content.profile.niche.toUpperCase()}`,
    54,
    56,
    11,
    { bold: true, rgb: [0.9, 0.94, 1] },
  );
  s1.text(content.profile.brandName.slice(0, 48), 54, 108, 32, { bold: true, rgb: WHITE });
  s1.wrappedText(
    [input.tenantName, content.profile.location, content.profile.eventPeriodLabel]
      .filter(Boolean)
      .join('  ·  '),
    54,
    144,
    12,
    112,
    16,
    2,
    { rgb: [0.92, 0.96, 1] },
  );

  s1.text('PROPOSTA DE VALOR', 54, 240, 11, { bold: true, rgb: primary });
  s1.wrappedText(content.profile.bio, 54, 266, 12.5, 106, 18.5, 10, { rgb: INK });
  drawFooter(s1, input.tenantName, input.layout, 1, 4);

  // ── Slide 2: Alcance, Redes e Demografia ───────────────────────────────────
  const s2 = new PageCanvas(widthPt, heightPt);
  s2.fillRect(0, 0, widthPt, 10, primary);
  s2.text('ALCANCE, REDES E PERFIL DO PÚBLICO', 54, 48, 18, { bold: true, rgb: INK });

  const kpis = [
    { label: 'Público estimado', value: formatCompactNumber(content.metrics.expectedAudience) },
    { label: 'Alcance médio', value: formatCompactNumber(content.metrics.averageReach) },
    { label: 'Engajamento', value: `${content.metrics.engagementRate.toLocaleString('pt-BR')}%` },
    { label: 'Horas de conteúdo', value: `${content.metrics.contentHours}h` },
  ];
  const kw = (widthPt - 108 - 36) / 4;
  kpis.forEach((kpi, idx) => {
    const x = 54 + idx * (kw + 12);
    s2.fillRect(x, 72, kw, 76, idx % 2 === 0 ? softPrimary : softSecondary);
    s2.strokeRect(x, 72, kw, 76, BORDER, 0.7);
    s2.text(kpi.value, x + 16, 110, 24, { bold: true, rgb: INK });
    s2.text(kpi.label, x + 16, 132, 10, { rgb: MUTED });
  });

  const demoW = (widthPt - 108 - 36) / 3;
  drawDemographicBlock(s2, 'Faixa etária', content.demographics.ageGroups, 54, 184, demoW, primary);
  drawDemographicBlock(
    s2,
    'Segmento / Perfil',
    content.demographics.audienceSegments,
    54 + demoW + 18,
    184,
    demoW,
    secondary,
  );
  drawDemographicBlock(
    s2,
    'Principais regiões',
    content.demographics.topLocations,
    54 + (demoW + 18) * 2,
    184,
    demoW,
    primary,
  );

  const socials = content.socials
    .filter((s) => s.handle.trim() || s.followers > 0)
    .slice(0, 5)
    .map(
      (s) =>
        `${MEDIA_KIT_SOCIAL_LABELS[s.platform]}: ${s.handle || 'Ativo'}${
          s.followers > 0 ? ` (${formatCompactNumber(s.followers)})` : ''
        }`,
    )
    .join('  ·  ');
  if (socials) {
    s2.fillRect(54, 434, widthPt - 108, 34, SURFACE);
    s2.strokeRect(54, 434, widthPt - 108, 34, BORDER, 0.6);
    s2.text(socials.slice(0, 118), 66, 455, 10, { bold: true, rgb: INK });
  }
  drawFooter(s2, input.tenantName, input.layout, 2, 4);

  // ── Slide 3: Portfólio, Cases e Parceiros ──────────────────────────────────
  const s3 = new PageCanvas(widthPt, heightPt);
  s3.fillRect(0, 0, widthPt, 10, secondary);
  s3.text('PORTFÓLIO, CASES E MARCAS PARCEIRAS', 54, 48, 18, { bold: true, rgb: INK });

  let sy3 = 82;
  if (content.portfolio.cases.length > 0) {
    const cw = (widthPt - 108 - 24) / 3;
    content.portfolio.cases.slice(0, 3).forEach((c, idx) => {
      const cx = 54 + idx * (cw + 12);
      s3.fillRect(cx, sy3, cw, 120, SURFACE);
      s3.strokeRect(cx, sy3, cw, 120, BORDER, 0.7);
      s3.fillRect(cx, sy3, cw, 5, primary);
      s3.wrappedText(c.title, cx + 14, sy3 + 28, 12, 32, 16, 2, { bold: true, rgb: INK });
      if (c.subtitle) {
        s3.wrappedText(c.subtitle, cx + 14, sy3 + 66, 9.5, 38, 14, 3, { rgb: MUTED });
      }
    });
    sy3 += 146;
  } else {
    s3.text(
      'Histórico de edições e ativações com alta visibilidade institucional e presença de marca.',
      54,
      sy3 + 18,
      12,
      { rgb: MUTED },
    );
    sy3 += 52;
  }

  s3.text('MARCAS E INSTITUIÇÕES PARCEIRAS', 54, sy3 + 16, 10, { bold: true, rgb: primary });
  const partnerList = content.portfolio.partnerLogos.slice(0, 12);
  if (partnerList.length > 0) {
    const pw = (widthPt - 108 - 36) / 4;
    partnerList.forEach((p, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const px = 54 + col * (pw + 12);
      const py = sy3 + 30 + row * 48;
      s3.fillRect(px, py, pw, 38, WHITE);
      s3.strokeRect(px, py, pw, 38, BORDER, 0.7);
      s3.text(p.name.slice(0, 24), px + 12, py + 23, 10.5, { bold: true, rgb: INK });
    });
  } else {
    s3.text('Espaço reservado para marcas parceiras da edição atual.', 54, sy3 + 42, 11, {
      rgb: MUTED,
    });
  }
  drawFooter(s3, input.tenantName, input.layout, 3, 4);

  // ── Slide 4: Cotas Comerciais + Contato & QR Code ──────────────────────────
  const s4 = new PageCanvas(widthPt, heightPt);
  s4.fillRect(0, 0, widthPt, 10, primary);
  s4.text('COTAS COMERCIAIS E CONTATO', 54, 48, 18, { bold: true, rgb: INK });

  const pkgs = content.commercial.packages.slice(0, 3);
  if (pkgs.length > 0) {
    const pw = (widthPt - 108 - (pkgs.length - 1) * 14) / pkgs.length;
    pkgs.forEach((pkg, idx) => {
      const px = 54 + idx * (pw + 14);
      const badgeRgb = hexToPdfRgb(pkg.badgeColor, input.primaryColor);
      s4.fillRect(px, 72, pw, 224, pkg.highlighted ? softPrimary : WHITE);
      s4.strokeRect(px, 72, pw, 224, pkg.highlighted ? primary : BORDER, pkg.highlighted ? 1.4 : 0.7);
      s4.fillRect(px, 72, pw, 6, badgeRgb);
      s4.text(pkg.name.slice(0, 26), px + 14, 100, 14, { bold: true, rgb: INK });
      const priceText = content.commercial.showPrices ? pkg.priceLabel || 'Sob consulta' : 'Sob consulta';
      s4.text(priceText.slice(0, 24), px + 14, 122, 14, { bold: true, rgb: badgeRgb });
      if (pkg.slotsLabel) {
        s4.text(pkg.slotsLabel.slice(0, 28), px + 14, 140, 9.5, { rgb: MUTED });
      }
      let dy = 162;
      for (const deliv of pkg.deliverables.slice(0, 6)) {
        s4.text(`- ${deliv.slice(0, 36)}`, px + 14, dy, 9.5, { rgb: INK });
        dy += 17;
      }
    });
  }

  // Faixa de contato + QR Code
  s4.fillRect(54, 326, widthPt - 108, 144, softPrimary);
  s4.strokeRect(54, 326, widthPt - 108, 144, primary, 0.9);
  s4.text('FALE COM A EQUIPE DE PATROCÍNIO', 74, 354, 11, { bold: true, rgb: primary });
  s4.text(
    `Responsável: ${content.contact.contactName || input.tenantName}`.slice(0, 64),
    74,
    380,
    13,
    { bold: true, rgb: INK },
  );
  const contactLine = [
    content.contact.email ? `E-mail: ${content.contact.email}` : '',
    content.contact.whatsapp ? `WhatsApp: ${content.contact.whatsapp}` : '',
  ]
    .filter(Boolean)
    .join('   ·   ');
  if (contactLine) {
    s4.text(contactLine.slice(0, 86), 74, 404, 11, { rgb: INK });
  }
  s4.text('Escaneie o QR Code para abrir o Mídia Kit interativo e enviar proposta:', 74, 430, 9.5, {
    rgb: MUTED,
  });
  s4.text(input.publicUrl.slice(0, 84), 74, 448, 9.5, { bold: true, rgb: primary });
  s4.drawQr(input.publicUrl, widthPt - 54 - 134, 338, 120);

  drawFooter(s4, input.tenantName, input.layout, 4, 4);

  return [s1.toStream(), s2.toStream(), s3.toStream(), s4.toStream()];
}

/**
 * Monta o Buffer PDF 1.4 pronto para download no formato A4 retrato ou Apresentação 16:9.
 */
export function renderMediaKitPdf(input: RenderMediaKitPdfInput): Buffer {
  const { widthPt, heightPt } = mediaKitPdfDimensions(input.format);
  const streams =
    input.format === 'presentation' ? renderPresentationSlides(input) : renderA4Pages(input);

  const objects: (string | Buffer)[] = [];
  // 1: Catalog, 2: Pages, 3: Font F1 (Helvetica WinAnsi), 4: Font F2 (Helvetica-Bold WinAnsi), 5: Info
  const pageIds: number[] = [];
  const firstPageObj = 6;
  for (let i = 0; i < streams.length; i++) {
    pageIds.push(firstPageObj + i * 2);
  }

  objects.push(`<< /Type /Catalog /Pages 2 0 R >>`);
  objects.push(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  );
  objects.push(
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`,
  );
  objects.push(
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`,
  );

  const created = pdfDate(input.generatedAt ?? new Date());
  objects.push(
    `<< /Title (${pdfText(`Midia Kit - ${input.content.profile.brandName}`)}) /Author (${pdfText(input.tenantName)}) /Creator (Koveno) /CreationDate (D:${created}) >>`,
  );

  streams.forEach((stream, idx) => {
    const contentObjId = firstPageObj + idx * 2 + 1;
    const streamBytes = Buffer.from(stream, 'latin1');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>`,
    );
    objects.push(
      Buffer.concat([
        Buffer.from(`<< /Length ${streamBytes.length} >>\nstream\n`, 'latin1'),
        streamBytes,
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
  });

  return assemblePdf(objects);
}
