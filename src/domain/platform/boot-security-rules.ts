/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O PROCESSO PODE SUBIR COM ESTES SEGREDOS? (FASE 168 · ADR-585)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE RECUSAR, E NÃO AVISAR
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Os valores de desenvolvimento estão PUBLICADOS no repositório (`.env.example`,
 *  `docker-compose.yml`). Em produção, quem os lê assina sessão, forja certificado e
 *  abre o banco — e o sistema funcionaria perfeitamente enquanto isso. Um aviso no
 *  log de uma coisa que funciona não é lido por ninguém; processo que não sobe, é.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A EXCEÇÃO LOCAL SÓ VALE PARA ENDEREÇO LOCAL
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O container local roda com `NODE_ENV=production` (é o mesmo build). A declaração
 *  `ALLOW_INSECURE_LOCAL=true` o libera, mas é IGNORADA se algum endereço público
 *  declarado não for local: copiar o `.env` inteiro para o servidor não pode levar a
 *  exceção junto.
 *
 *  A mensagem cita o NOME da variável, nunca o valor: ela vai para o log.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export type BootEnv = Readonly<Record<string, string | undefined>>;
export type BootProcess = 'web' | 'worker';

/** Valores que já foram publicados neste repositório. */
export const KNOWN_DEV_SECRETS: ReadonlySet<string> = new Set([
  'dev-only-secret-change-me-in-production-min-32-chars',
  'dev-hmac-secret-change-me',
  'eventflow_dev_password',
  'eventflow_app_password',
  'eventflow_minio_secret',
  'eventflow_platform_password',
  'eventflow_backup_password',
]);

/** Marcas de valor que alguém esqueceu de trocar, mesmo fora da lista. */
const PLACEHOLDER = /change[-_ ]?me|troque[-_ ]?(me|isto)|^(password|senha|secret|minioadmin|postgres)$/i;

const MIN_AUTH_SECRET = 32;
/** O mesmo piso de `isSigningConfigured` e do chaveiro de sementes. */
const MIN_SECRET = 16;
/** Senha de serviço (banco e storage): o provedor gerenciado costuma impor a própria régua. */
const MIN_SERVICE_PASSWORD = 12;

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|lvh\.me|[a-z0-9-]+(\.[a-z0-9-]+)*\.(localhost|lvh\.me))$/i;

function hostOf(value: string): string | null {
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname;
  } catch {
    return null;
  }
}

/**
 * Exige `APP_URL` declarada e TODOS os endereços públicos locais. Ausência não é prova
 * de ambiente local — fail-closed.
 */
export function isLocalDeployment(env: BootEnv): boolean {
  if (!env.APP_URL?.trim()) return false;

  return [env.APP_URL, env.BETTER_AUTH_URL, env.ROOT_DOMAIN, env.NEXT_PUBLIC_APP_URL]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value))
    .every((value) => {
      const host = hostOf(value);
      return host !== null && LOCAL_HOST.test(host);
    });
}

function passwordFromUrl(url: string | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    return decodeURIComponent(new URL(url).password);
  } catch {
    return '';
  }
}

function secretProblem(name: string, value: string | undefined, min: number): string | null {
  const secret = value?.trim() ?? '';
  if (!secret) return `${name} não está definida.`;
  if (KNOWN_DEV_SECRETS.has(secret) || PLACEHOLDER.test(secret)) {
    return `${name} usa um valor de desenvolvimento publicado no repositório.`;
  }
  if (secret.length < min) return `${name} é curta demais (mínimo ${min} caracteres).`;
  return null;
}

/** Todos os problemas de uma vez: descobrir um por reinício custa uma tarde. */
export function findBootSecurityProblems(env: BootEnv, process: BootProcess): string[] {
  const problems: (string | null)[] = [
    secretProblem('CERTIFICATE_HMAC_SECRET', env.CERTIFICATE_HMAC_SECRET, MIN_SECRET),
    secretProblem('S3_SECRET_KEY', env.S3_SECRET_KEY, MIN_SERVICE_PASSWORD),
    env.APP_DATABASE_URL?.trim()
      ? secretProblem('APP_DATABASE_URL (senha)', passwordFromUrl(env.APP_DATABASE_URL) ?? '', MIN_SERVICE_PASSWORD)
      : secretProblem('APP_DB_PASSWORD', env.APP_DB_PASSWORD, MIN_SERVICE_PASSWORD),
  ];

  problems.push(
    secretProblem('PLATFORM_DATABASE_URL (senha)', passwordFromUrl(env.PLATFORM_DATABASE_URL) ?? '', MIN_SERVICE_PASSWORD),
    secretProblem('REDIS_URL (senha)', passwordFromUrl(env.REDIS_URL) ?? '', MIN_SERVICE_PASSWORD),
    env.REDIS_CACHE_URL?.trim()
      ? secretProblem('REDIS_CACHE_URL (senha)', passwordFromUrl(env.REDIS_CACHE_URL) ?? '', MIN_SERVICE_PASSWORD)
      : null,
  );

  /**
   * O superusuário do banco não entra em processo que atende gente (FASE 169 · ADR-594):
   * com ele, execução de código vira leitura, DDL e arquivo do servidor de banco.
   */
  for (const name of ['MIGRATE_DATABASE_URL', 'DATABASE_URL', 'POSTGRES_PASSWORD'] as const) {
    if (env[name]?.trim()) {
      problems.push(`${name} não pode existir neste processo: é a credencial da CLI (superusuário).`);
    }
  }

  // O worker não assina sessão; se recebeu o segredo, ele vale a mesma régua.
  if (process === 'web' || env.BETTER_AUTH_SECRET) {
    problems.push(secretProblem('BETTER_AUTH_SECRET', env.BETTER_AUTH_SECRET, MIN_AUTH_SECRET));
  }

  if (process === 'web' && env.RATE_LIMIT_ENABLED === 'false') {
    problems.push('RATE_LIMIT_ENABLED=false desliga o limite de tentativas de login.');
  }

  const declaredEmailDriver = env.EMAIL_DRIVER?.trim().toLowerCase();
  if (declaredEmailDriver) {
    if (declaredEmailDriver === 'resend') {
      problems.push(secretProblem('RESEND_API_KEY', env.RESEND_API_KEY, MIN_SECRET));
    } else if (declaredEmailDriver === 'log') {
      problems.push('EMAIL_DRIVER=log desliga o envio externo de e-mails em produção.');
    } else {
      problems.push('EMAIL_DRIVER possui valor desconhecido (use resend ou log).');
    }
  }

  return problems.filter((problem): problem is string => problem !== null);
}

export type BootDecision =
  | { action: 'ALLOW' }
  | { action: 'ALLOW_INSECURE_LOCAL'; problems: string[] }
  | { action: 'REFUSE'; problems: string[] };

export function decideBoot(env: BootEnv, process: BootProcess): BootDecision {
  if (env.NODE_ENV !== 'production') return { action: 'ALLOW' };
  // O build roda sem segredo nenhum, de propósito (imagem não carrega credencial).
  if (env.NEXT_PHASE === 'phase-production-build') return { action: 'ALLOW' };

  const problems = findBootSecurityProblems(env, process);
  if (problems.length === 0) return { action: 'ALLOW' };

  if (env.ALLOW_INSECURE_LOCAL === 'true' && isLocalDeployment(env)) {
    return { action: 'ALLOW_INSECURE_LOCAL', problems };
  }

  return { action: 'REFUSE', problems };
}
