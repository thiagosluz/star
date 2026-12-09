/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RENDERIZAÇÃO DA LISTA GERAL DE PARTICIPANTES DO EVENTO EM PDF A4
 *
 *  Reutiliza as primitivas determinísticas de `@/lib/documents/pdf-text`, sem
 *  dependências externas e mantendo o mascaramento de e-mail (LGPD).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import {
  assemblePdf,
  escapePdfText,
  PDF_TEXT_FONT_OBJECTS,
  pdfDate,
} from '@/lib/documents/pdf-text';
import { formatShortDatePtBr, formatTimePtBr } from '@/domain/shared/date-format';
import { concordarPt } from '@/domain/shared/text-rules';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const ROWS_PER_PAGE = 24;
const ROW_HEIGHT = 24;

export interface EventParticipantPdfRow {
  readonly name: string;
  readonly emailMasked: string;
  readonly statusLabel: string;
  readonly frequencyLabel: string;
  readonly certificateLabel: string;
  readonly badgeCode: string | null;
}

export interface EventParticipantsPdfDocument {
  readonly tenantName: string;
  readonly eventTitle: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly timeZone: string;
  readonly filterSummary: string | null;
  readonly generatedAt: Date;
  readonly rows: readonly EventParticipantPdfRow[];
}

function truncateText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

function drawText(
  ops: string[],
  text: string,
  x: number,
  y: number,
  size: number,
  font: 'F1' | 'F2' = 'F1',
  rgb = '0.06 0.09 0.16',
): void {
  ops.push(`BT /${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdfText(text)}) Tj ET`);
}

function drawLine(
  ops: string[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width = 0.5,
  rgb = '0.82 0.85 0.90',
): void {
  ops.push(`${width.toFixed(2)} w ${rgb} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
}

function buildPageStream(
  doc: EventParticipantsPdfDocument,
  pageRows: readonly EventParticipantPdfRow[],
  startIndex: number,
  pageNumber: number,
  totalPages: number,
): string {
  const ops: string[] = [];

  drawText(ops, truncateText(doc.tenantName.toUpperCase(), 75), MARGIN_X, PAGE_HEIGHT - 42, 8, 'F2', '0.39 0.45 0.55');
  drawText(ops, 'PARTICIPANTES DO EVENTO', PAGE_WIDTH - MARGIN_X - 130, PAGE_HEIGHT - 42, 8, 'F2', '0.26 0.22 0.79');

  drawText(ops, truncateText(doc.eventTitle, 64), MARGIN_X, PAGE_HEIGHT - 64, 15, 'F2');
  const periodStr = `${formatShortDatePtBr(doc.startsAt, doc.timeZone)} a ${formatShortDatePtBr(doc.endsAt, doc.timeZone)}`;
  const metaLine = doc.filterSummary
    ? `Periodo: ${periodStr}  |  Filtro: ${doc.filterSummary}`
    : `Periodo: ${periodStr}  |  Total na listagem: ${doc.rows.length}`;
  drawText(ops, truncateText(metaLine, 92), MARGIN_X, PAGE_HEIGHT - 84, 8.5, 'F1', '0.39 0.45 0.55');

  drawLine(ops, MARGIN_X, PAGE_HEIGHT - 98, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 98, 1.0, '0.26 0.22 0.79');

  const tableTop = PAGE_HEIGHT - 120;
  const colNum = MARGIN_X + 4;
  const colName = MARGIN_X + 26;
  const colEmail = MARGIN_X + 188;
  const colStatus = MARGIN_X + 312;
  const colFreq = MARGIN_X + 388;
  const colCert = MARGIN_X + 432;
  const colBadge = MARGIN_X + 480;

  ops.push(`0.95 0.96 0.98 rg ${MARGIN_X} ${(tableTop - 6).toFixed(1)} ${CONTENT_WIDTH} 20 re f`);
  drawText(ops, '#', colNum, tableTop + 1, 7.5, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'PARTICIPANTE', colName, tableTop + 1, 7.5, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'E-MAIL', colEmail, tableTop + 1, 7.5, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'SITUACAO', colStatus, tableTop + 1, 7.5, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'FREQ.', colFreq, tableTop + 1, 7.5, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'CERT.', colCert, tableTop + 1, 7.5, 'F2', '0.28 0.33 0.41');
  drawText(ops, 'CRACHA', colBadge, tableTop + 1, 7.5, 'F2', '0.28 0.33 0.41');
  drawLine(ops, MARGIN_X, tableTop - 6, PAGE_WIDTH - MARGIN_X, tableTop - 6, 0.8, '0.70 0.75 0.82');

  if (pageRows.length === 0) {
    drawText(
      ops,
      'Nenhum participante encontrado para os filtros selecionados.',
      MARGIN_X + 8,
      tableTop - 32,
      9.5,
      'F1',
      '0.39 0.45 0.55',
    );
  } else {
    pageRows.forEach((row, index) => {
      const y = tableTop - 22 - index * ROW_HEIGHT;
      const lineNumber = startIndex + index + 1;

      if (index % 2 === 1) {
        ops.push(`0.98 0.99 1.00 rg ${MARGIN_X} ${(y - 6).toFixed(1)} ${CONTENT_WIDTH} ${ROW_HEIGHT} re f`);
      }

      drawText(ops, String(lineNumber).padStart(2, '0'), colNum, y + 2, 8, 'F1', '0.39 0.45 0.55');
      drawText(ops, truncateText(row.name, 29), colName, y + 2, 8.5, 'F2');
      drawText(ops, truncateText(row.emailMasked, 22), colEmail, y + 2, 8, 'F1', '0.28 0.33 0.41');
      drawText(ops, truncateText(row.statusLabel, 13), colStatus, y + 2, 7.5, 'F1', '0.28 0.33 0.41');
      drawText(ops, truncateText(row.frequencyLabel, 7), colFreq, y + 2, 8, 'F1', '0.28 0.33 0.41');
      drawText(ops, truncateText(row.certificateLabel, 8), colCert, y + 2, 7.5, 'F1', '0.28 0.33 0.41');
      drawText(ops, truncateText(row.badgeCode ?? '—', 12), colBadge, y + 2, 7.5, 'F1', '0.28 0.33 0.41');

      drawLine(ops, MARGIN_X, y - 6, PAGE_WIDTH - MARGIN_X, y - 6, 0.4, '0.89 0.91 0.94');
    });
  }

  const emittedAt = `${formatShortDatePtBr(doc.generatedAt, doc.timeZone)} as ${formatTimePtBr(doc.generatedAt, doc.timeZone)}`;
  drawLine(ops, MARGIN_X, 52, PAGE_WIDTH - MARGIN_X, 52, 0.5, '0.82 0.85 0.90');
  drawText(
    ops,
    truncateText(
      `Koveno  |  ${concordarPt(`${doc.rows.length} participante(s)`)}  |  Emitido em ${emittedAt}`,
      85,
    ),
    MARGIN_X,
    36,
    7.5,
    'F1',
    '0.45 0.50 0.58',
  );
  drawText(ops, `Pagina ${pageNumber} de ${totalPages}`, PAGE_WIDTH - MARGIN_X - 68, 36, 7.5, 'F2', '0.45 0.50 0.58');

  return ops.join('\n');
}

export function renderEventParticipantsPdf(doc: EventParticipantsPdfDocument): Buffer {
  const chunks: EventParticipantPdfRow[][] = [];
  for (let i = 0; i < doc.rows.length; i += ROWS_PER_PAGE) {
    chunks.push(doc.rows.slice(i, i + ROWS_PER_PAGE));
  }
  if (chunks.length === 0) chunks.push([]);

  const totalPages = chunks.length;
  const pageCount = chunks.length;
  const firstPageObj = 6;
  const pageRefs = chunks.map((_, idx) => `${firstPageObj + idx * 2} 0 R`).join(' ');

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageRefs}] /Count ${pageCount} >>`,
    PDF_TEXT_FONT_OBJECTS[0],
    PDF_TEXT_FONT_OBJECTS[1],
    '<< /Font << /F1 3 0 R /F2 4 0 R >> >>',
  ];

  chunks.forEach((rows, idx) => {
    const pageObjId = firstPageObj + idx * 2;
    const contentObjId = pageObjId + 1;
    const stream = buildPageStream(doc, rows, idx * ROWS_PER_PAGE, idx + 1, totalPages);
    const streamLength = Buffer.byteLength(stream, 'latin1');

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources 5 0 R /Contents ${contentObjId} 0 R >>`,
    );
    objects.push(`<< /Length ${streamLength} >>\nstream\n${stream}\nendstream`);
  });

  objects.push(
    `<< /Title (${escapePdfText(`Participantes — ${doc.eventTitle}`)}) /Producer (Koveno PDF Renderer) /CreationDate (D:${pdfDate(doc.generatedAt)}) >>`,
  );

  return assemblePdf(objects);
}
