/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O QUE UM ERRO PODE CONTAR PARA FORA (FASE 170 · ADR-597)
 *
 *  Mensagem de erro é texto livre: carrega o e-mail que colidiu, o valor que não coube, o
 *  nome da pessoa entre aspas. A regra é REMOVER o que parece dado e manter o que localiza
 *  o defeito (tipo, arquivo, linha, rota). Na dúvida, remove: um relatório mais pobre custa
 *  uma ida ao log; um dado pessoal em serviço de terceiro não volta.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export type ErrorOrigin = 'web' | 'worker' | 'browser' | 'mobile';

export interface ErrorReportInput {
  origin: ErrorOrigin;
  name: string;
  message: string;
  stack?: string | null;
  /** Padrão da rota (`/t/[tenantSlug]/…`), nunca o endereço pedido. */
  route?: string | null;
  /** Código que liga a tela de erro ao log. */
  digest?: string | null;
  /** Versão do app que caiu (`1.0.0+3`): só o app manda. */
  appVersion?: string | null;
}

export interface ErrorFrame {
  function: string;
  filename: string;
  lineno: number;
  colno: number;
}

export interface ErrorReport {
  origin: ErrorOrigin;
  name: string;
  message: string;
  frames: ErrorFrame[];
  route: string | null;
  digest: string | null;
  appVersion: string | null;
}

/** Erro do MOTOR: o texto entre aspas é nome de variável, e é o que localiza o defeito. */
const ENGINE_ERRORS = new Set(['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError']);
const IDENTIFIER = /^[\w$.[\]]{1,60}$/;
const MAX_MESSAGE = 300;
const MAX_FRAMES = 30;

export function scrubText(text: string, options: { keepIdentifiers?: boolean } = {}): string {
  const quoted = (match: string, inner: string) =>
    options.keepIdentifiers && IDENTIFIER.test(inner) ? match : '[texto]';

  return (
    text
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[endereço]')
      .replace(/[^\s@<>"'()=]+@[^\s@<>"'()=]+\.[^\s@<>"'()=,;]+/g, '[e-mail]')
      // `Key (email)=(a@b)` do PostgreSQL: o segundo parêntese é o valor da linha.
      .replace(/=\([^)]*\)/g, '=([valor])')
      .replace(/"([^"]*)"/g, quoted)
      .replace(/`([^`]*)`/g, quoted)
      .replace(/'([^']*)'/g, quoted)
      .replace(/[“«][^”»]*[”»]/g, '[texto]')
      .replace(/\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '[id]')
      .replace(/\b[\w-]{24,}\b/g, '[token]')
      .replace(/\d[\d.\-/ ]{4,}\d/g, '[número]')
  );
}

/**
 * O ORM escreve os ARGUMENTOS da consulta na mensagem (o registro inteiro). Dele só fica o
 * código, que é o que se pesquisa.
 */
function ormMessage(name: string, message: string): string | null {
  if (!/^Prisma|^DriverAdapter/.test(name)) return null;
  const code = /\bP\d{4}\b/.exec(message)?.[0];
  return code ? `erro do banco ${code}` : 'erro do banco';
}

function scrubPath(path: string): string {
  return path.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, '[id]').slice(0, 200);
}

/** Guarda só o caminho a partir do projeto: o da máquina revela usuário e diretório. */
function frameFile(raw: string): string {
  const path = raw
    .replace(/[?#].*$/, '')
    .replace(/^[a-z+-]+:\/\/[^/]*/i, '')
    .replace(/\\/g, '/');
  const known = /(?:^|\/)((?:src|\.next|_next|node_modules|ops|prisma)\/.*)$/.exec(path);
  return scrubPath(known?.[1] ?? path.split('/').pop() ?? '');
}

/**
 * Pilha do Dart (app): `#3      Classe.metodo (package:koveno_mobile/x.dart:12:7)`. O
 * `package:<app>/` vira `lib/`, que é onde o arquivo mora no repositório do app.
 */
const DART_FRAME = /^#\d+\s+(.*?) \(((?:package|dart):[^()\s]+?):(\d+)(?::(\d+))?\)$/;

export function parseFrames(stack: string | null | undefined): ErrorFrame[] {
  if (!stack) return [];

  const frames: ErrorFrame[] = [];
  for (const line of stack.split('\n').slice(0, 200)) {
    // V8 (`at f (arquivo:1:2)`) e Firefox/Safari (`f@arquivo:1:2`). A linha da mensagem
    // não casa com nenhum dos dois, então ela não entra por aqui.
    const dart = DART_FRAME.exec(line.trim());
    if (dart) {
      frames.push({
        function: (dart[1] ?? '').replace(/[^\w$.<>[\] ]/g, '').slice(0, 100) || '?',
        filename: scrubPath((dart[2] ?? '').replace(/^package:[\w]+\//, 'lib/')),
        lineno: Number(dart[3]),
        colno: Number(dart[4] ?? 0),
      });
      if (frames.length >= MAX_FRAMES) break;
      continue;
    }

    const match =
      /^\s*at (?:async )?(?:(.*?) \()?([^()\s]+):(\d+):(\d+)\)?\s*$/.exec(line) ??
      /^([^@\s]*)@(\S+):(\d+):(\d+)$/.exec(line.trim());
    if (!match) continue;

    frames.push({
      function: (match[1] ?? '').replace(/[^\w$.<>[\] ]/g, '').slice(0, 100) || '?',
      filename: frameFile(match[2] ?? ''),
      lineno: Number(match[3]),
      colno: Number(match[4]),
    });
    if (frames.length >= MAX_FRAMES) break;
  }
  return frames;
}

export function buildErrorReport(input: ErrorReportInput): ErrorReport {
  const name = /^[A-Za-z_$][\w$]{0,79}$/.test(input.name) ? input.name : 'Error';
  const message =
    ormMessage(name, input.message) ??
    scrubText(input.message.slice(0, 2_000), { keepIdentifiers: ENGINE_ERRORS.has(name) });

  return {
    origin: input.origin,
    name,
    message: message.slice(0, MAX_MESSAGE),
    frames: parseFrames(input.stack),
    route: input.route ? scrubPath(input.route.replace(/[?#].*$/, '')) : null,
    digest: input.digest && /^[\w@-]{1,60}$/.test(input.digest) ? input.digest : null,
    appVersion:
      input.appVersion && /^[\w.+-]{1,40}$/.test(input.appVersion) ? input.appVersion : null,
  };
}

/** Erros com a mesma chave são o mesmo defeito: um por minuto basta. */
export function errorFingerprint(report: ErrorReport): string {
  const top = report.frames[0];
  return [report.origin, report.name, report.message, top?.filename ?? '', top?.lineno ?? ''].join('|');
}

export interface ErrorDestination {
  url: string;
  publicKey: string;
}

/** `https://<chave>@<host>/<projeto>`, o formato do Sentry e do GlitchTip. */
export function parseErrorDsn(dsn: string | null | undefined): ErrorDestination | null {
  if (!dsn?.trim()) return null;
  try {
    const url = new URL(dsn.trim());
    const segments = url.pathname.split('/').filter(Boolean);
    const project = segments.pop();
    if (!/^https?:$/.test(url.protocol) || !url.username || !project || !/^\w+$/.test(project)) return null;

    const base = segments.length > 0 ? `/${segments.join('/')}` : '';
    return { url: `${url.protocol}//${url.host}${base}/api/${project}/envelope/`, publicKey: url.username };
  } catch {
    return null;
  }
}

export function buildErrorEnvelope(
  report: ErrorReport,
  meta: { eventId: string; now: Date; environment: string; release: string | null },
): string {
  const event = {
    event_id: meta.eventId,
    timestamp: meta.now.toISOString(),
    platform:
      report.origin === 'browser' ? 'javascript' : report.origin === 'mobile' ? 'dart' : 'node',
    level: 'error',
    environment: meta.environment,
    ...(meta.release ? { release: meta.release } : {}),
    tags: {
      origin: report.origin,
      ...(report.route ? { route: report.route } : {}),
      ...(report.digest ? { digest: report.digest } : {}),
      ...(report.appVersion ? { app_version: report.appVersion } : {}),
    },
    exception: {
      values: [
        {
          type: report.name,
          value: report.message,
          // O protocolo lista do mais externo para o mais interno.
          stacktrace: { frames: [...report.frames].reverse() },
        },
      ],
    },
  };

  return [
    JSON.stringify({ event_id: meta.eventId, sent_at: meta.now.toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');
}
