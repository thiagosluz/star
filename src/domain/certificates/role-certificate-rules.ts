/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Emissão em Lote para Equipe e Papéis Acadêmicos sem Check-in
 *  (FASE 150 · ADR-549)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTE MÓDULO EXISTE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Organizadores, monitores, palestrantes, avaliadores e autores de trabalhos
 *  aceitos atuam no evento por PAPEL — muitas vezes nos bastidores ou de forma
 *  remota (como revisores e coautores) — e não passam pela fila de check-in de
 *  participante. Antes desta fase:
 *    • `ORGANIZER` não era populado a partir das equipes do evento e saía com 0h;
 *    • `SPEAKER` bloqueava se não houvesse check-in no balcão;
 *    • `REVIEWER` e `AUTHOR` herdavam carga de presença (`0h` sem check-in).
 *
 *  Este módulo puro concentra os 4 papéis, seus limites de carga horária
 *  configurável pela organização (`0,5 h` a `200 h`), o construtor de
 *  `WorkloadResult` auditável e o resumo de elegíveis/emitidos/pendentes.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { CertificateKind, WorkloadResult } from './certificate-rules';

export const ROLE_CERTIFICATE_KINDS = [
  'ORGANIZER',
  'SPEAKER',
  'REVIEWER',
  'AUTHOR',
] as const;

export type RoleCertificateKind = (typeof ROLE_CERTIFICATE_KINDS)[number];

export const ROLE_WORKLOAD_LIMITS = {
  minHours: 0.5,
  maxHours: 200,
  minMinutes: 30,
  maxMinutes: 12_000,
} as const;

export interface RoleCertificateMeta {
  kind: RoleCertificateKind;
  title: string;
  shortLabel: string;
  description: string;
  defaultHours: number;
  defaultMinutes: number;
  entryTitle: string;
  entryReason: string;
}

export const ROLE_CERTIFICATE_CATALOG: Readonly<Record<RoleCertificateKind, RoleCertificateMeta>> = {
  ORGANIZER: {
    kind: 'ORGANIZER',
    title: 'Organização e monitores',
    shortLabel: 'Organização',
    description:
      'Membros das equipes ativas do evento e papéis operacionais vinculados ao evento — sem exigir check-in.',
    defaultHours: 20,
    defaultMinutes: 1200,
    entryTitle: 'Atuação na equipe organizadora do evento',
    entryReason: 'Carga horária definida pela organização para equipe e monitores (dispensa check-in).',
  },
  SPEAKER: {
    kind: 'SPEAKER',
    title: 'Palestrantes',
    shortLabel: 'Palestrantes',
    description:
      'Palestrantes vinculados às atividades do evento. Usa a carga declarada das atividades ou a carga padrão abaixo — sem exigir check-in.',
    defaultHours: 4,
    defaultMinutes: 240,
    entryTitle: 'Atuação como palestrante no evento',
    entryReason: 'Carga horária definida pela organização para palestrantes (dispensa check-in).',
  },
  REVIEWER: {
    kind: 'REVIEWER',
    title: 'Avaliadores de trabalhos',
    shortLabel: 'Avaliadores',
    description:
      'Revisores com ao menos 1 parecer submetido neste evento — dispensa check-in presencial.',
    defaultHours: 8,
    defaultMinutes: 480,
    entryTitle: 'Avaliação por pares de trabalhos científicos',
    entryReason: 'Carga horária definida pela organização para avaliadores com parecer concluído.',
  },
  AUTHOR: {
    kind: 'AUTHOR',
    title: 'Autoria de trabalhos',
    shortLabel: 'Autores',
    description:
      'Autores e coautores com ao menos 1 trabalho aceito neste evento — dispensa check-in.',
    defaultHours: 6,
    defaultMinutes: 360,
    entryTitle: 'Autoria de trabalho aceito no evento',
    entryReason: 'Carga horária definida pela organização para autores de trabalhos aceitos.',
  },
};

export function isRoleCertificateKind(value: string): value is RoleCertificateKind {
  return (ROLE_CERTIFICATE_KINDS as readonly string[]).includes(value);
}

export type ParseRoleWorkloadResult =
  | { ok: true; minutes: number }
  | { ok: false; message: string };

/**
 * Converte horas informadas pelo organizador em minutos inteiros, respeitando
 * a faixa [0,5 h .. 200 h] (`30 .. 12000` min).
 */
export function parseRoleWorkloadMinutes(rawHours: unknown): ParseRoleWorkloadResult {
  const numeric =
    typeof rawHours === 'number'
      ? rawHours
      : typeof rawHours === 'string' && rawHours.trim() !== ''
        ? Number(rawHours.replace(',', '.'))
        : Number.NaN;

  if (!Number.isFinite(numeric)) {
    return {
      ok: false,
      message: `Informe uma carga horária válida entre ${ROLE_WORKLOAD_LIMITS.minHours} h e ${ROLE_WORKLOAD_LIMITS.maxHours} h.`,
    };
  }

  if (numeric < ROLE_WORKLOAD_LIMITS.minHours || numeric > ROLE_WORKLOAD_LIMITS.maxHours) {
    return {
      ok: false,
      message: `A carga horária deve estar entre ${ROLE_WORKLOAD_LIMITS.minHours} h e ${ROLE_WORKLOAD_LIMITS.maxHours} h.`,
    };
  }

  return { ok: true, minutes: Math.round(numeric * 60) };
}

/**
 * Monta o `WorkloadResult` auditável para emissão em lote por papel.
 *
 * Para `SPEAKER`, se o palestrante já tiver carga horária calculada das próprias
 * atividades ministradas (`speakerWorkload.totalMinutes > 0`), preservamos essa
 * carga real; caso contrário (ex.: atividade sem carga declarada ou ainda em
 * andamento), aplicamos a carga padrão configurada pela organização.
 */
export function buildRoleWorkload(input: {
  kind: RoleCertificateKind;
  declaredMinutes: number;
  speakerWorkload?: WorkloadResult | null;
}): WorkloadResult {
  if (
    input.kind === 'SPEAKER' &&
    input.speakerWorkload &&
    input.speakerWorkload.totalMinutes > 0
  ) {
    return input.speakerWorkload;
  }

  const meta = ROLE_CERTIFICATE_CATALOG[input.kind];
  const minutes = Math.min(
    ROLE_WORKLOAD_LIMITS.maxMinutes,
    Math.max(ROLE_WORKLOAD_LIMITS.minMinutes, Math.round(input.declaredMinutes)),
  );

  return {
    totalMinutes: minutes,
    countedActivities: 1,
    declaredMinutes: minutes,
    entries: [
      {
        activityId: null,
        title: meta.entryTitle,
        type: null,
        minutesAttended: minutes,
        workloadMinutes: minutes,
        countedMinutes: minutes,
        counted: true,
        reason: meta.entryReason,
      },
    ],
  };
}

export interface RoleCertificateGroupSummary {
  kind: RoleCertificateKind;
  totalPeople: number;
  alreadyIssued: number;
  pendingToIssue: number;
  /** Até 5 nomes de amostra para conferência visual rápida antes do disparo. */
  sampleNames: string[];
}

export function buildRoleGroupSummary(input: {
  kind: RoleCertificateKind;
  candidates: readonly { userId: string; name: string }[];
  issuedUserIds: ReadonlySet<string>;
}): RoleCertificateGroupSummary {
  const uniqueById = new Map<string, string>();
  for (const candidate of input.candidates) {
    if (!uniqueById.has(candidate.userId)) {
      uniqueById.set(candidate.userId, candidate.name);
    }
  }

  const sorted = [...uniqueById.entries()].sort(
    (a, b) => a[1].localeCompare(b[1], 'pt-BR') || a[0].localeCompare(b[0]),
  );

  let alreadyIssued = 0;
  for (const [userId] of sorted) {
    if (input.issuedUserIds.has(userId)) alreadyIssued += 1;
  }

  const totalPeople = sorted.length;
  return {
    kind: input.kind,
    totalPeople,
    alreadyIssued,
    pendingToIssue: Math.max(0, totalPeople - alreadyIssued),
    sampleNames: sorted.slice(0, 5).map(([, name]) => name),
  };
}

/** Tipos que pertencem exclusivamente ao lote de participantes (por frequência ou todos inscritos). */
export const PARTICIPANT_BATCH_KINDS: readonly CertificateKind[] = [
  'ATTENDANCE',
  'MINI_COURSE',
  'PARTICIPATION',
];
