/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PROCESSOS DO WEB (FASE 171 · ADR-599) — regras puras
 *
 *  O Node monta páginas em UM núcleo: com os demais parados, a vazão não passa de umas
 *  dezenas de páginas por segundo. Vários processos dividem a mesma porta.
 *
 *  As conexões são do CONTÊINER e divididas entre os processos. Cada um com o pool inteiro
 *  multiplicaria as conexões pelo número de processos até o banco recusar.
 *
 *  Sem imports com apelido: o contêiner executa este arquivo direto no Node.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const MAX_WEB_PROCESSES = 32;
/** Abaixo disto, uma página com leituras paralelas espera por ela mesma. */
export const MIN_POOL_PER_PROCESS = 4;

const DEFAULT_POOL = 25;
const RESTART_BASE_MS = 1_000;
const RESTART_MAX_MS = 30_000;
const STABLE_AFTER_MS = 60_000;

type Env = Readonly<Record<string, string | undefined>>;

export type WebProcessPlan =
  | { ok: true; processes: number; env: { DB_POOL_MAX: string; ADMIN_DB_POOL_MAX: string } }
  | { ok: false; message: string };

function readInteger(raw: string | undefined, fallback: number): number | null {
  if (!raw?.trim()) return fallback;
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

export function planWebProcesses(env: Env): WebProcessPlan {
  const processes = readInteger(env.WEB_PROCESSES, 1);
  if (processes === null || processes < 1 || processes > MAX_WEB_PROCESSES) {
    return { ok: false, message: `WEB_PROCESSES deve ser um número de 1 a ${MAX_WEB_PROCESSES}.` };
  }

  const pool = readInteger(env.DB_POOL_MAX, DEFAULT_POOL);
  const adminPool = readInteger(env.ADMIN_DB_POOL_MAX, pool ?? DEFAULT_POOL);
  if (pool === null || adminPool === null) {
    return { ok: false, message: 'DB_POOL_MAX e ADMIN_DB_POOL_MAX devem ser números.' };
  }

  const perProcess = Math.floor(pool / processes);
  if (processes > 1 && perProcess < MIN_POOL_PER_PROCESS) {
    return {
      ok: false,
      message: `DB_POOL_MAX=${pool} para ${processes} processos deixa ${perProcess} conexões em cada um: use ao menos ${processes * MIN_POOL_PER_PROCESS}.`,
    };
  }

  return {
    ok: true,
    processes,
    env: {
      DB_POOL_MAX: String(perProcess),
      ADMIN_DB_POOL_MAX: String(Math.max(1, Math.floor(adminPool / processes))),
    },
  };
}

export type ExitDecision = { action: 'ABORT' } | { action: 'RESTART'; delayMs: number };

/**
 * O que fazer quando um processo morre sem ter sido mandado.
 *
 * Se NENHUM chegou a atender, é recusa de subida (segredo publicado, banco errado): repor
 * esconderia o motivo num laço. Depois disso, repõe, com espera crescente para o que morre
 * cedo: um defeito que derruba na largada não pode virar laço quente.
 */
export function decideExit(input: {
  everListened: boolean;
  livedMs: number;
  consecutiveEarlyExits: number;
}): ExitDecision {
  if (!input.everListened) return { action: 'ABORT' };
  if (input.livedMs >= STABLE_AFTER_MS) return { action: 'RESTART', delayMs: RESTART_BASE_MS };

  const exponent = Math.min(Math.max(0, input.consecutiveEarlyExits - 1), 10);
  return { action: 'RESTART', delayMs: Math.min(RESTART_MAX_MS, RESTART_BASE_MS * 2 ** exponent) };
}

export function isStable(livedMs: number): boolean {
  return livedMs >= STABLE_AFTER_MS;
}

/**
 * O teto do banco contra o que ESTE contêiner pode abrir. Sobra espaço para o worker, o backup
 * e quem entra para consertar: por isso 60%, e não 100%.
 */
export function poolExceedsDatabase(input: {
  processes: number;
  poolPerProcess: number;
  adminPoolPerProcess: number;
  maxConnections: number;
}): string | null {
  const wanted = input.processes * (input.poolPerProcess + input.adminPoolPerProcess);
  const ceiling = Math.floor(input.maxConnections * 0.6);
  if (wanted <= ceiling) return null;
  return `o web pode abrir ${wanted} conexões e o banco aceita ${input.maxConnections} ao todo: reduza DB_POOL_MAX para caber em ${ceiling}.`;
}
