/**
 * Porta dos erros do APP (Flutter). Irmã de `/api/erros`, que só aceita o navegador do
 * próprio site (`sec-fetch-site: same-origin`) e por isso descartaria tudo o que o
 * celular mandasse.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE NÃO EXIGE LOGIN
 * ─────────────────────────────────────────────────────────────────────────────
 *  A tela que quebra pode ser a de login, e um app que cai antes de entrar é
 *  justamente o que mais importa saber num piloto. O que impede o abuso é o mesmo
 *  da porta do navegador: limite por IP, corpo com teto, a limpeza de
 *  `buildErrorReport` (endereços, e-mails, números e textos entre aspas saem) e a
 *  resposta igual para tudo, que não ensina a quem sonda o que foi aceito.
 */
import { z } from 'zod';

import { mobileJsonOk } from '@/lib/auth/guard-mobile-api';
import { consumePublicFormLimit } from '@/lib/http/public-form-limit';
import { isErrorTrackingEnabled, reportError } from '@/lib/observability/error-tracking';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BODY_BYTES = 16 * 1024;

const schema = z.object({
  name: z.string().max(80),
  message: z.string().max(2_000),
  stack: z.string().max(8_000).nullish(),
  /** Rota do go_router (`/participante`), nunca com parâmetros de quem usa. */
  route: z.string().max(200).nullish(),
  appVersion: z.string().max(40).nullish(),
});

const answered = () => mobileJsonOk({ recebido: true }, 202);

/** Rota do app: só o padrão (`/participante/agenda`); o resto vira `null`. */
function appRoute(raw: string | null | undefined): string | null {
  const path = (raw ?? '').replace(/[?#].*$/, '');
  return /^\/[a-z0-9/_-]{0,120}$/.test(path) ? `app:${path}` : null;
}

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

/**
 * POST /api/mobile/v1/erros
 * Recebe uma falha não tratada do app e a encaminha ao rastreador de erros.
 */
export async function POST(request: Request) {
  if (!isErrorTrackingEnabled()) return answered();

  const allowed = await consumePublicFormLimit({
    operation: 'CLIENT_ERROR',
    target: 'app',
    headers: request.headers,
  });
  if (!allowed) return answered();

  try {
    const parsed = schema.safeParse(JSON.parse((await readLimited(request)) ?? 'null'));
    if (!parsed.success) return answered();

    reportError({
      origin: 'mobile',
      name: parsed.data.name,
      message: parsed.data.message,
      stack: parsed.data.stack,
      route: appRoute(parsed.data.route),
      appVersion: parsed.data.appVersion,
    });
  } catch {
    // Corpo que não é JSON: nada a relatar.
  }
  return answered();
}
