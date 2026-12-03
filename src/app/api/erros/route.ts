/**
 * Porta dos erros do NAVEGADOR (FASE 170 · ADR-597).
 *
 * O navegador não fala com o rastreador: isso exigiria abrir a política de conteúdo para
 * um terceiro e publicar a chave. Aqui o erro passa pela mesma limpeza dos do servidor.
 *
 * É pública por natureza (a tela que quebra pode ser a de login), então responde 204 a
 * tudo: quem testa a porta não aprende o que foi aceito.
 */
import { z } from 'zod';

import { consumePublicFormLimit } from '@/lib/http/public-form-limit';
import { isErrorTrackingEnabled, reportError } from '@/lib/observability/error-tracking';
import { routeLabel } from '@/lib/observability/route-label';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BODY_BYTES = 16 * 1024;

const schema = z.object({
  name: z.string().max(80),
  message: z.string().max(2_000),
  stack: z.string().max(8_000).nullish(),
  path: z.string().max(500),
});

const answered = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });

/** Lê até o teto. `Content-Length` é declaração de quem envia, não medida. */
async function readLimited(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isErrorTrackingEnabled()) return answered();
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return answered();

  const allowed = await consumePublicFormLimit({
    operation: 'CLIENT_ERROR',
    target: 'plataforma',
    headers: request.headers,
  });
  if (!allowed) return answered();

  try {
    const parsed = schema.safeParse(JSON.parse((await readLimited(request)) ?? 'null'));
    if (!parsed.success) return answered();

    reportError({
      origin: 'browser',
      name: parsed.data.name,
      message: parsed.data.message,
      stack: parsed.data.stack,
      route: routeLabel(parsed.data.path.replace(/[?#].*$/, '')),
    });
  } catch {
    // Corpo que não é JSON: nada a relatar.
  }
  return answered();
}
