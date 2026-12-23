/**
 * Envio da arte de fundo do certificado (FASE 198 · ADR-712).
 *
 * A arte era o único arquivo que entrava por Server Action, e por causa dela TODA ação do
 * sistema aceitava corpo de 25 MB. Ela passou para uma rota própria, com o teto dela.
 */
import { MAX_BACKGROUND_BYTES } from '@/domain/certificates/certificate-layout-rules';
import { tenantPath } from '@/domain/tenancy/resolution';

/** O multipart carrega cabeçalhos e campos além do arquivo; 256 KB sobram para eles. */
export const MAX_BACKGROUND_UPLOAD_BODY_BYTES = MAX_BACKGROUND_BYTES + 256 * 1024;

export function backgroundUploadPath(tenantSlug: string, templateId: string): string {
  return `/api/t/${tenantSlug}/certificados/modelos/${templateId}/arte`;
}

/**
 * O endereço da arte para a tela (FASE 202 · ADR-735).
 *
 * `v` é a impressão do CONTEÚDO: a chave do objeto não muda quando a arte é trocada, e sem
 * a versão o navegador continuaria mostrando a antiga.
 */
export function backgroundViewPath(tenantSlug: string, templateId: string, version: string): string {
  return `${backgroundUploadPath(tenantSlug, templateId)}?v=${encodeURIComponent(version)}`;
}

export function certificateTemplatesPath(tenantSlug: string, eventId: string | null): string {
  return eventId
    ? tenantPath(tenantSlug, `/administracao/eventos/${eventId}/certificados/modelos`)
    : tenantPath(tenantSlug, '/administracao/certificados/modelos');
}

/** Sem `Content-Length` não dá para recusar ANTES de ler — e o navegador sempre o envia. */
export function backgroundUploadBodyVerdict(contentLength: string | null): 'OK' | 'LENGTH_REQUIRED' | 'TOO_LARGE' {
  if (!contentLength || !/^\d+$/.test(contentLength)) return 'LENGTH_REQUIRED';
  return Number(contentLength) > MAX_BACKGROUND_UPLOAD_BODY_BYTES ? 'TOO_LARGE' : 'OK';
}

export interface BackgroundUploadNotice {
  ok: boolean;
  message: string;
}

/** O aviso de quem enviou SEM JavaScript: a rota volta para a tela com o código na URL. */
export function backgroundUploadNotice(code: string | string[] | undefined): BackgroundUploadNotice | null {
  if (typeof code !== 'string' || !code) return null;
  switch (code) {
    case 'ok':
      return { ok: true, message: 'Arte de fundo aplicada ao modelo.' };
    case 'PAYLOAD_TOO_LARGE':
      return { ok: false, message: BACKGROUND_TOO_LARGE_MESSAGE };
    case 'QUOTA_EXCEEDED':
      return { ok: false, message: 'O armazenamento da instituição está cheio. Libere espaço e envie de novo.' };
    case 'INVALID_BACKGROUND':
      return {
        ok: false,
        message: 'A arte de fundo não foi aceita. Use PNG, WebP ou JPEG em RGB, com pelo menos 150 dpi.',
      };
    default:
      return { ok: false, message: 'Não foi possível aplicar a arte. Escolha o arquivo e envie de novo.' };
  }
}

export const BACKGROUND_TOO_LARGE_MESSAGE = `A arte passa do limite de ${Math.round(
  MAX_BACKGROUND_BYTES / (1024 * 1024),
)} MB. Exporte em tamanho menor e envie de novo.`;
