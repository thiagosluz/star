/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Certificação
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  UM CERTIFICADO É UM DOCUMENTO, NÃO UMA TELA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Três consequências diretas deste fato:
 *
 *  1. O CONTEÚDO É CONGELADO (snapshot). Título do evento, nome do participante,
 *     carga horária e texto são copiados no momento da emissão. Editar o evento
 *     depois NÃO pode alterar um documento já emitido — se alterasse, dois
 *     certificados do mesmo evento discordariam entre si.
 *
 *  2. A CARGA HORÁRIA É MEDIDA, NÃO PRESUMIDA. Ela vem das presenças reais
 *     (`Attendance.minutesAttended`), com teto na carga declarada da atividade.
 *     Quem ficou 300 minutos em um minicurso de 240 não tem 300 minutos de
 *     minicurso: tem 240.
 *
 *  3. O HASH COBRE O CONTEÚDO CANÔNICO, não o arquivo. Assim o mesmo certificado
 *     pode ser renderizado em PDF e em SVG e ambos continuam verificáveis contra
 *     o MESMO hash — o renderizador vira detalhe de apresentação.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { createHash } from '#node-crypto';

import { policyDefaults, policyPercent, readCertificatePolicy, type CertificatePolicy } from './certificate-policy-rules';
import { dateTimeFormat } from '@/domain/shared/intl-format';
import { concordarPt } from '@/domain/shared/text-rules';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

// ───────────────────────────────────────────────────────────────────────────────
//  Tipos (espelham os enums do schema — o domínio não importa o ORM)
// ───────────────────────────────────────────────────────────────────────────────
export type CertificateKind =
  | 'ATTENDANCE'
  | 'SPEAKER'
  | 'ORGANIZER'
  | 'REVIEWER'
  | 'AUTHOR'
  | 'MINI_COURSE'
  | 'PARTICIPATION'
  | 'MERIT';

export const CERTIFICATE_KINDS: readonly CertificateKind[] = [
  'ATTENDANCE',
  'SPEAKER',
  'ORGANIZER',
  'REVIEWER',
  'AUTHOR',
  'MINI_COURSE',
  'PARTICIPATION',
  'MERIT',
];

export const CERTIFICATE_KIND_LABELS: Readonly<Record<CertificateKind, string>> = {
  ATTENDANCE: 'Certificado de participação em atividade',
  SPEAKER: 'Certificado de palestrante',
  ORGANIZER: 'Certificado de organização',
  REVIEWER: 'Certificado de avaliação por pares',
  AUTHOR: 'Certificado de autoria',
  MINI_COURSE: 'Certificado de conclusão de minicurso',
  PARTICIPATION: 'Certificado de participação no evento',
  MERIT: 'Certificado de mérito',
};

/**
 * Fração mínima da carga da atividade para a presença contar — o PADRÃO da
 * política (FASE 86 · fatia 5).
 *
 * Deixou de ser a única régua: `computeWorkload` recebe a `CertificatePolicy` do
 * evento e este valor é o default de quem não configurou nada. A constante fica
 * exportada porque a gamificação (FASE 5) e o credenciamento usam a mesma régua —
 * ter uma definição só evita o absurdo de "ganhou XP mas não tem direito ao
 * certificado" (ou o inverso, que é pior: documentar presença que não houve).
 */
export const MIN_ATTENDANCE_RATIO = 0.75;

/** Piso em minutos quando a atividade não declara carga horária — o PADRÃO. */
export const MIN_ATTENDANCE_MINUTES = 30;

// ───────────────────────────────────────────────────────────────────────────────
//  Carga horária real
// ───────────────────────────────────────────────────────────────────────────────
export interface AttendanceRecord {
  activityId: string | null;
  activityTitle: string | null;
  activityType: string | null;
  /** Carga declarada da atividade, em minutos (0 = não declarada). */
  workloadMinutes: number;
  /** Minutos efetivamente cumpridos (medidos entre check-in e check-out). */
  minutesAttended: number;
}

export interface WorkloadBreakdownEntry {
  activityId: string | null;
  title: string;
  type: string | null;
  minutesAttended: number;
  workloadMinutes: number;
  /** Minutos que entraram no total (limitados pela carga declarada). */
  countedMinutes: number;
  counted: boolean;
  reason: string | null;
}

export interface WorkloadResult {
  totalMinutes: number;
  entries: WorkloadBreakdownEntry[];
  /** Atividades com presença suficiente para contar. */
  countedActivities: number;
  /** Carga declarada das atividades consideradas. */
  declaredMinutes: number;
}

// ───────────────────────────────────────────────────────────────────────────────
//  O congelamento da política no detalhamento (FASE 86 · fatia 5)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * O que fica gravado em `Certificate.workloadBreakdown`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A POLÍTICA MORA AQUI, E O QUE ISSO **NÃO** PROVA
 * ─────────────────────────────────────────────────────────────────────────────
 *  O detalhamento responde "por que este documento tem 40 h": quais atividades
 *  entraram, com quantos minutos, e qual régua decidiu. Sem a política, um
 *  documento emitido sob 90 % seria lido depois de o evento voltar para 75 % e
 *  pareceria recusar alguém que cumpriu a regra vigente — a resposta certa é a
 *  regra do DIA da emissão, e é ela que fica congelada.
 *
 *  Para os tipos baseados em presença (`ATTENDANCE`, `MINI_COURSE`) é a política
 *  que decide quais entradas contam. Para os demais (palestrante, parecer, autoria)
 *  a carga não vem de presença: a política gravada é o CONTEXTO do evento naquele
 *  dia, não a razão do número — e o campo não deve ser lido como se fosse.
 *
 *  **O `workloadBreakdown` NÃO entra no conteúdo canônico** (`buildCanonicalPayload`
 *  / `V2` não o leem), então congelar a política AQUI não muda o hash nem a
 *  assinatura de documento nenhum. Consequência declarada: a política guardada
 *  não tem prova criptográfica — quem alterar o JSON do banco muda a explicação
 *  sem invalidar a assinatura. É uma decisão de escopo (não se cria a v3 do
 *  documento só para assinar o detalhamento), e o número que o documento AFIRMA
 *  (`workloadMinutes`) continua assinado.
 */
export interface WorkloadBreakdownSnapshot {
  /** A política em vigor no instante da emissão. */
  policy: CertificatePolicy;
  /** As entradas do cálculo — o mesmo `WorkloadResult.entries` de sempre. */
  entries: WorkloadBreakdownEntry[];
}

/** Monta o objeto congelado — o único formato que a emissão grava daqui em diante. */
export function buildWorkloadBreakdown(
  policy: CertificatePolicy,
  entries: readonly WorkloadBreakdownEntry[],
): WorkloadBreakdownSnapshot {
  return { policy: { ...policy }, entries: [...entries] };
}

/**
 * Lê o detalhamento gravado, tolerando o formato ANTIGO (array puro).
 *
 * Certificados emitidos antes desta fatia têm `workloadBreakdown` como lista de
 * entradas, e a leitura pública precisa continuar funcionando para eles. O leitor
 * devolve `policy: null` nesse caso — "o documento é anterior ao congelamento da
 * política", que é diferente de "a política era a padrão" e não pode ser inventado.
 */
export function readWorkloadBreakdown(raw: unknown): {
  policy: CertificatePolicy | null;
  entries: WorkloadBreakdownEntry[];
} {
  if (Array.isArray(raw)) {
    return { policy: null, entries: raw.filter(isBreakdownEntry) };
  }

  if (typeof raw !== 'object' || raw === null) return { policy: null, entries: [] };

  const record = raw as Record<string, unknown>;

  const entries = Array.isArray(record.entries) ? record.entries.filter(isBreakdownEntry) : [];

  /**
   * A política gravada passa pelo MESMO leitor tolerante: JSON adulterado no banco
   * (o detalhamento não é assinado) não pode virar um percentual negativo na tela.
   * Configuração inválida devolve os defaults — e o detalhamento segue legível.
   */
  const policy =
    record.policy === undefined || record.policy === null
      ? null
      : readCertificatePolicy({ certificatePolicy: record.policy }).policy;

  return { policy, entries };
}

function isBreakdownEntry(value: unknown): value is WorkloadBreakdownEntry {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Calcula a carga horária REAL.
 *
 * Regras:
 *   • presença abaixo do mínimo não conta — e o motivo fica registrado, porque o
 *     certificado precisa explicar por que uma atividade não entrou;
 *   • minutos acima da carga declarada são truncados (teto);
 *   • atividade sem carga declarada usa os minutos medidos (não há teto a aplicar).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  A POLÍTICA É PARÂMETRO OPCIONAL, E O DEFAULT É O COMPORTAMENTO DE SEMPRE
 * ─────────────────────────────────────────────────────────────────────────────
 *  `policy` entra como SEGUNDO argumento opcional para que nenhum chamador atual
 *  quebre: omiti-la equivale a `policyDefaults()` (75 % e 30 min), que é
 *  exatamente a régua que a função aplicava antes da FASE 86. O serviço lê a
 *  política de `Event.settings` (já lido no caminho) e a repassa; o domínio não
 *  conhece banco nem evento.
 *
 * `activityFilter` permite gerar certificado de UM tipo (minicurso) sem misturar
 * palestras na conta.
 */
export function computeWorkload(
  input: {
    attendances: readonly AttendanceRecord[];
    activityFilter?: (record: AttendanceRecord) => boolean;
  },
  policy: CertificatePolicy = policyDefaults(),
): WorkloadResult {
  const entries: WorkloadBreakdownEntry[] = [];
  let totalMinutes = 0;
  let countedActivities = 0;
  let declaredMinutes = 0;
  const percent = policyPercent(policy.minRatio);

  if (policy.aggregateBy === 'EVENT') {
    const applicable: {
      record: AttendanceRecord;
      title: string;
      measured: number;
      workload: number;
      capped: number;
    }[] = [];

    for (const record of input.attendances) {
      const title = record.activityTitle?.trim() || 'Atividade';
      const measured = Math.max(0, Math.round(record.minutesAttended));
      const workload = Math.max(0, Math.round(record.workloadMinutes));

      if (input.activityFilter && !input.activityFilter(record)) {
        entries.push({
          activityId: record.activityId,
          title,
          type: record.activityType,
          minutesAttended: measured,
          workloadMinutes: workload,
          countedMinutes: 0,
          counted: false,
          reason: 'Atividade não se aplica a este tipo de certificado.',
        });
        continue;
      }

      const capped = workload > 0 ? Math.min(measured, workload) : measured;
      applicable.push({ record, title, measured, workload, capped });
    }

    const totalMeasured = applicable.reduce((sum, item) => sum + item.capped, 0);
    const totalDeclared = applicable.reduce((sum, item) => sum + item.workload, 0);
    const eventThreshold = Math.max(policy.minMinutes, Math.round(totalDeclared * policy.minRatio));
    const eventPassed = applicable.length > 0 && totalMeasured >= eventThreshold;

    for (const item of applicable) {
      if (!eventPassed || item.capped <= 0) {
        entries.push({
          activityId: item.record.activityId,
          title: item.title,
          type: item.record.activityType,
          minutesAttended: item.measured,
          workloadMinutes: item.workload,
          countedMinutes: 0,
          counted: false,
          reason: `Presença acumulada de ${totalMeasured} min abaixo do mínimo de ${eventThreshold} min (${percent} % da carga total do evento).`,
        });
        continue;
      }

      entries.push({
        activityId: item.record.activityId,
        title: item.title,
        type: item.record.activityType,
        minutesAttended: item.measured,
        workloadMinutes: item.workload,
        countedMinutes: item.capped,
        counted: true,
        reason:
          item.workload > 0 && item.measured > item.workload
            ? 'Minutos excedentes limitados à carga da atividade.'
            : null,
      });

      totalMinutes += item.capped;
      countedActivities += 1;
      declaredMinutes += item.workload;
    }

    return { totalMinutes, entries, countedActivities, declaredMinutes };
  }

  for (const record of input.attendances) {
    const title = record.activityTitle?.trim() || 'Atividade';
    const measured = Math.max(0, Math.round(record.minutesAttended));
    const workload = Math.max(0, Math.round(record.workloadMinutes));
    const threshold = Math.max(policy.minMinutes, Math.round(workload * policy.minRatio));

    if (input.activityFilter && !input.activityFilter(record)) {
      entries.push({
        activityId: record.activityId,
        title,
        type: record.activityType,
        minutesAttended: measured,
        workloadMinutes: workload,
        countedMinutes: 0,
        counted: false,
        reason: 'Atividade não se aplica a este tipo de certificado.',
      });
      continue;
    }

    if (measured < threshold) {
      entries.push({
        activityId: record.activityId,
        title,
        type: record.activityType,
        minutesAttended: measured,
        workloadMinutes: workload,
        countedMinutes: 0,
        counted: false,
        reason: `Presença de ${measured} min abaixo do mínimo de ${threshold} min (${percent} % da carga).`,
      });
      continue;
    }

    // Teto: ninguém cumpre mais carga do que a atividade oferece.
    const counted = workload > 0 ? Math.min(measured, workload) : measured;

    entries.push({
      activityId: record.activityId,
      title,
      type: record.activityType,
      minutesAttended: measured,
      workloadMinutes: workload,
      countedMinutes: counted,
      counted: true,
      reason: workload > 0 && measured > workload ? 'Minutos excedentes limitados à carga da atividade.' : null,
    });

    totalMinutes += counted;
    countedActivities += 1;
    declaredMinutes += workload;
  }

  return { totalMinutes, entries, countedActivities, declaredMinutes };
}

/** Formata minutos como "12h30" / "8h" / "45min" (apresentação, não cálculo). */
export function formatWorkload(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;

  if (hours === 0) return `${rest}min`;
  if (rest === 0) return `${hours}h`;
  return `${hours}h${String(rest).padStart(2, '0')}`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Elegibilidade
// ───────────────────────────────────────────────────────────────────────────────
export interface EligibilityFacts {
  kind: CertificateKind;
  /** Presenças do usuário no evento (com dados da atividade). */
  attendances: readonly AttendanceRecord[];
  /** O usuário tem check-in de credenciamento no evento? */
  eventCheckedIn: boolean;
  /**
   * O usuário possui inscrição confirmada (`CONFIRMED` ou `ATTENDED`) no evento?
   * Usado quando `policy.mode === 'ALL_REGISTERED'` (FASE 149 · ADR-548).
   */
  eventRegistered?: boolean;
  /** Quantas atividades do evento são do tipo minicurso. */
  miniCourseCount: number;
  /** É palestrante de alguma atividade? */
  isSpeaker: boolean;
  /**
   * Carga horária do palestrante já apurada (FASE 25).
   *
   * `null` quando a pessoa não é palestrante. As atividades que contam são apenas
   * as EFETIVAMENTE ministradas — ver `computeSpeakerWorkload` em
   * `src/domain/speakers/speaker-rules.ts`: cancelada ou ainda não concluída não
   * entra na soma, porque o certificado declara fato consumado.
   */
  speakerWorkload: WorkloadResult | null;
  /** Pareceres concluídos no evento. */
  completedReviews: number;
  /** Trabalhos aceitos no evento. */
  acceptedSubmissions: number;
  /**
   * O evento já terminou? (FASE 25)
   *
   * ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE ESTE FATO EXISTE
   * ─────────────────────────────────────────────────────────────────────────────
   *  O certificado de PARTICIPAÇÃO pode ser pedido durante o evento — quem já
   *  cumpriu a carga do minicurso tem direito a ele. O de PALESTRANTE, não: ele
   *  atesta que a pessoa ministrou a atividade inteira, e durante o evento isso
   *  ainda não é fato. Emitir antes seria atestar o futuro.
   */
  eventFinished: boolean;
}

export interface EligibilityVerdict {
  eligible: boolean;
  reason: string;
  /** Atividades que fundamentam o certificado (auditoria). */
  workload: WorkloadResult;
}

/**
 * Decide se o certificado pode ser emitido — e diz POR QUÊ quando não pode.
 *
 * A recusa é textual de propósito: "não elegível" sem motivo obriga o
 * participante a abrir um chamado para descobrir que faltaram 12 minutos de
 * presença.
 *
 * `policy` é opcional pelo mesmo motivo de `computeWorkload`: o default reproduz
 * a régua de sempre, e o caminho de emissão passa a do evento. Como a mensagem de
 * recusa cita o percentual, o texto acompanha a política — um evento que exige
 * 90 % não pode recusar dizendo "mínimo de 75 %".
 */
function buildDefaultRegisteredWorkload(defaultWorkloadMinutes: number): WorkloadResult {
  const safe = Math.max(15, Math.round(defaultWorkloadMinutes));

  return {
    totalMinutes: safe,
    countedActivities: 1,
    declaredMinutes: safe,
    entries: [
      {
        activityId: null,
        title: 'Participação no evento (regra geral)',
        type: null,
        minutesAttended: safe,
        workloadMinutes: safe,
        countedMinutes: safe,
        counted: true,
        reason: 'Carga padrão definida pela regra de emissão para todos os inscritos.',
      },
    ],
  };
}

export function evaluateEligibility(
  facts: EligibilityFacts,
  policy: CertificatePolicy = policyDefaults(),
): EligibilityVerdict {
  const all = computeWorkload({ attendances: facts.attendances }, policy);
  const percent = policyPercent(policy.minRatio);

  switch (facts.kind) {
    case 'MINI_COURSE': {
      const miniCourses = computeWorkload(
        {
          attendances: facts.attendances,
          activityFilter: (record) => record.activityType === 'MINI_COURSE',
        },
        policy,
      );

      if (facts.miniCourseCount === 0) {
        return {
          eligible: false,
          reason: 'Este evento não tem minicursos.',
          workload: miniCourses,
        };
      }

      if (miniCourses.countedActivities === 0) {
        return {
          eligible: false,
          reason: `Nenhum minicurso com carga horária cumprida (mínimo de ${percent} % da carga da atividade).`,
          workload: miniCourses,
        };
      }

      return { eligible: true, reason: 'Minicurso concluído com presença suficiente.', workload: miniCourses };
    }

    case 'ATTENDANCE': {
      if (policy.mode === 'ALL_REGISTERED') {
        if (!facts.eventRegistered && !facts.eventCheckedIn && all.countedActivities === 0) {
          return {
            eligible: false,
            reason: 'O participante não possui inscrição confirmada neste evento.',
            workload: all,
          };
        }

        const workload =
          all.totalMinutes > 0
            ? all
            : buildDefaultRegisteredWorkload(policy.defaultWorkloadMinutes);

        return {
          eligible: true,
          reason: 'Emitido pela regra do evento: todos os inscritos confirmados.',
          workload,
        };
      }

      if (all.countedActivities === 0) {
        return {
          eligible: false,
          reason: `Nenhuma atividade com presença suficiente (mínimo de ${percent} % da carga).`,
          workload: all,
        };
      }

      return { eligible: true, reason: 'Presença registrada em atividade do evento.', workload: all };
    }

    case 'PARTICIPATION': {
      if (policy.mode === 'ALL_REGISTERED') {
        if (!facts.eventRegistered && !facts.eventCheckedIn && all.countedActivities === 0) {
          return {
            eligible: false,
            reason: 'O participante não possui inscrição confirmada neste evento.',
            workload: all,
          };
        }

        const workload =
          all.totalMinutes > 0
            ? all
            : buildDefaultRegisteredWorkload(policy.defaultWorkloadMinutes);

        return {
          eligible: true,
          reason: 'Emitido pela regra do evento: todos os inscritos confirmados.',
          workload,
        };
      }

      if (!facts.eventCheckedIn && all.countedActivities === 0) {
        return {
          eligible: false,
          reason: 'Não há credenciamento no evento nem presença em atividade.',
          workload: all,
        };
      }

      return { eligible: true, reason: 'Participação registrada no evento.', workload: all };
    }

    case 'SPEAKER': {
      const speakerWorkload = facts.speakerWorkload ?? all;

      if (!facts.isSpeaker) {
        return { eligible: false, reason: 'O participante não consta como palestrante.', workload: speakerWorkload };
      }

      /**
       * ─────────────────────────────────────────────────────────────────────────
       *  TRÊS PORTAS, NESTA ORDEM (FASE 25)
       * ─────────────────────────────────────────────────────────────────────────
       *  Cada uma responde uma pergunta diferente, e a mensagem diz QUAL faltou —
       *  "não elegível" sem motivo obrigaria o palestrante a abrir um chamado para
       *  descobrir que o credenciamento dele não foi registrado no balcão.
       */
      if (!facts.eventFinished) {
        return {
          eligible: false,
          reason: 'O certificado de palestrante é emitido após o término do evento.',
          workload: speakerWorkload,
        };
      }

      if (!facts.eventCheckedIn) {
        return {
          eligible: false,
          reason:
            'O credenciamento do palestrante no evento ainda não foi registrado. Procure a organização no local.',
          workload: speakerWorkload,
        };
      }

      if (speakerWorkload.countedActivities === 0) {
        return {
          eligible: false,
          reason:
            'Nenhuma atividade ministrada entrou na apuração (atividade cancelada ou ainda não concluída).',
          workload: speakerWorkload,
        };
      }

      return {
        eligible: true,
        reason: concordarPt(`Palestrante em ${speakerWorkload.countedActivities} atividade(s) do evento.`),
        workload: speakerWorkload,
      };
    }

    case 'REVIEWER': {
      if (facts.completedReviews <= 0) {
        return { eligible: false, reason: 'Nenhum parecer concluído neste evento.', workload: all };
      }

      return {
        eligible: true,
        reason: concordarPt(`${facts.completedReviews} parecer(es) concluído(s).`),
        workload: all,
      };
    }

    case 'AUTHOR': {
      if (facts.acceptedSubmissions <= 0) {
        return { eligible: false, reason: 'Nenhum trabalho aceito neste evento.', workload: all };
      }

      return {
        eligible: true,
        reason: concordarPt(`${facts.acceptedSubmissions} trabalho(s) aceito(s).`),
        workload: all,
      };
    }

    case 'ORGANIZER': {
      /**
       * Organização não depende de presença: quem organizou pode ter passado o
       * evento inteiro resolvendo problema nos bastidores. A elegibilidade vem do
       * PAPEL, verificada por quem emite (a ação exige permissão de emissão).
       */
      return { eligible: true, reason: 'Papel de organização no evento.', workload: all };
    }

    case 'MERIT': {
      // Mérito é decisão humana, nunca automática.
      return { eligible: false, reason: 'Certificado de mérito é emitido por decisão do comitê.', workload: all };
    }

    default: {
      return { eligible: false, reason: 'Tipo de certificado desconhecido.', workload: all };
    }
  }
}

/** Quais tipos fazem sentido automático para estes fatos (emissão em lote). */
export function eligibleKindsFor(
  facts: Omit<EligibilityFacts, 'kind'>,
  policy: CertificatePolicy = policyDefaults(),
): CertificateKind[] {
  return CERTIFICATE_KINDS.filter((kind) => {
    if (kind === 'MERIT') return false;
    if (kind === 'ORGANIZER') return false; // exige papel, não fato
    return evaluateEligibility({ ...facts, kind }, policy).eligible;
  });}

// ───────────────────────────────────────────────────────────────────────────────
//  Texto do certificado
// ───────────────────────────────────────────────────────────────────────────────
export interface CertificateWork {
  title: string;
  /** Os OUTROS autores, na ordem de autoria (quem recebe o certificado fica de fora). */
  coauthors: readonly string[];
}

export interface CertificateTextInput {
  kind: CertificateKind;
  recipientName: string;
  eventTitle: string;
  eventStartsAt: Date | null;
  eventEndsAt: Date | null;
  workloadMinutes: number;
  activityTitle?: string | null;
  tenantName: string;
  timeZone: string;
  /** O momento da emissão: decide se o evento é dito no passado ou no futuro (F188). */
  issuedAt?: Date;
  /** Os trabalhos aprovados, para o certificado de AUTORIA (F188). */
  works?: readonly CertificateWork[];
}

export interface CertificateText {
  title: string;
  bodyText: string;
  workloadMinutes: number;
  period: string | null;
  workloadLabel: string;
}

/** "A", "A e B", "A, B e C" — a enumeração do português. */
export function joinPt(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A REDAÇÃO DO CERTIFICADO (F188 · revisão do texto)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A frase era uma só para todos os tipos — "participou pela autoria de trabalho
 *  aprovado do evento …, realizado em 18 de dezembro de 2026 a 19 de dezembro" — e
 *  tinha três defeitos que o documento carrega para sempre:
 *
 *    • a AUTORIA não dizia QUAL trabalho nem com QUEM: agora vão o título e os
 *      coautores, na ordem de autoria;
 *    • o intervalo repetia o mês e perdia o ano: agora "de 18 a 19 de dezembro de
 *      2026" (`formatPeriod` + `periodPhrase`);
 *    • o certificado emitido ANTES do evento (autoria, avaliação, organização) falava
 *      dele no passado: agora "que será realizado".
 *
 *  O corpo é escrito uma vez e CONGELADO no snapshot e no conteúdo canônico (ele é
 *  assinado). Por isso a redação nova vale para o que for emitido daqui em diante, e o
 *  que já foi emitido continua com o texto — e o hash — com que nasceu.
 */
export function buildCertificateText(input: CertificateTextInput): CertificateText {
  const workloadLabel = formatWorkload(input.workloadMinutes);
  const period = formatPeriod(input.eventStartsAt, input.eventEndsAt, input.timeZone);
  const future =
    input.issuedAt !== undefined &&
    input.eventStartsAt !== null &&
    input.issuedAt.getTime() < input.eventStartsAt.getTime();

  const event = `o evento "${input.eventTitle}"`;
  const inEvent = `no evento "${input.eventTitle}"`;
  const activity = input.activityTitle ? `"${input.activityTitle}"` : null;

  let action: string;
  switch (input.kind) {
    case 'ATTENDANCE':
      action = `${future ? 'participa' : 'participou'} das atividades d${event}`;
      break;
    case 'SPEAKER':
      action = activity
        ? `${future ? 'atuará' : 'atuou'} como palestrante na atividade ${activity}, ${inEvent}`
        : `${future ? 'atuará' : 'atuou'} como palestrante ${inEvent}`;
      break;
    case 'ORGANIZER':
      action = `${future ? 'integra' : 'integrou'} a organização d${event}`;
      break;
    case 'REVIEWER':
      action = `${future ? 'atua' : 'atuou'} na avaliação de trabalhos científicos d${event}`;
      break;
    case 'AUTHOR':
      action = authorshipAction(input.works ?? [], inEvent);
      break;
    case 'MINI_COURSE':
      action = activity
        ? `concluiu o minicurso ${activity}, ${inEvent}`
        : `concluiu minicurso ${inEvent}`;
      break;
    case 'PARTICIPATION':
      action = activity
        ? `${future ? 'participará' : 'participou'} da atividade ${activity}, ${inEvent}`
        : `${future ? 'participará' : 'participou'} d${event}`;
      break;
    case 'MERIT':
      action = `recebeu reconhecimento por mérito ${inEvent}`;
      break;
  }

  const when = period ? `, ${future ? 'que será realizado' : 'realizado'} ${periodPhrase(input.eventStartsAt, input.eventEndsAt, period, input.timeZone)}` : '';

  return {
    title: CERTIFICATE_KIND_LABELS[input.kind],
    bodyText: `Certificamos que ${input.recipientName} ${action}${when}, com carga horária de ${workloadLabel}.`,
    workloadMinutes: input.workloadMinutes,
    period,
    workloadLabel,
  };
}

/** A autoria com o título e os coautores — vários trabalhos, uma frase só. */
function authorshipAction(works: readonly CertificateWork[], inEvent: string): string {
  if (works.length === 0) return `teve trabalho aprovado ${inEvent}`;
  const described = works.map((work) =>
    work.coauthors.length > 0
      ? `"${work.title}", em coautoria com ${joinPt(work.coauthors)}`
      : `"${work.title}"`,
  );
  return works.length === 1
    ? `é autor(a) do trabalho ${described[0]}, aprovado ${inEvent}`
    : `é autor(a) dos trabalhos ${described.join('; ')}, aprovados ${inEvent}`;
}

function dayKeyIn(date: Date, timeZone: string): string {
  return dateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(date);
}

/**
 * Período legível do evento, no fuso do evento: "18 de dezembro de 2026" (um dia),
 * "18 a 19 de dezembro de 2026" (mesmo mês), "30 de novembro a 2 de dezembro de
 * 2026" (mesmo ano) ou "30 de dezembro de 2026 a 2 de janeiro de 2027". Antes da
 * F188 saía "18 de dezembro de 2026 a 19 de dezembro" — o mês repetido e o ano
 * perdido no fim.
 */
export function formatPeriod(startsAt: Date | null, endsAt: Date | null, timeZone: string): string | null {
  if (!startsAt) return null;

  const full = dateTimeFormat('pt-BR', { timeZone, day: 'numeric', month: 'long', year: 'numeric' });
  const start = full.format(startsAt);
  if (!endsAt || dayKeyIn(startsAt, timeZone) === dayKeyIn(endsAt, timeZone)) return start;

  const parts = (date: Date) => {
    const map = new Map(full.formatToParts(date).map((part) => [part.type, part.value]));
    return { day: map.get('day')!, month: map.get('month')!, year: map.get('year')! };
  };
  const a = parts(startsAt);
  const b = parts(endsAt);

  if (a.year !== b.year) return `${start} a ${full.format(endsAt)}`;
  if (a.month !== b.month) return `${a.day} de ${a.month} a ${b.day} de ${b.month} de ${b.year}`;
  return `${a.day} a ${b.day} de ${b.month} de ${b.year}`;
}

/** "em 18 de dezembro de 2026" (um dia) ou "de 18 a 19 de dezembro de 2026" (intervalo). */
export function periodPhrase(
  startsAt: Date | null,
  endsAt: Date | null,
  period: string,
  timeZone: string,
): string {
  const oneDay = !startsAt || !endsAt || dayKeyIn(startsAt, timeZone) === dayKeyIn(endsAt, timeZone);
  return oneDay ? `em ${period}` : `de ${period}`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Código de validação
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Alfabeto SEM caracteres ambíguos.
 *
 * O código é lido em voz alta, digitado à mão e transcrito de um QR Code
 * impresso. Foram removidos os símbolos que se confundem na leitura:
 *
 *   0/O · 1/I/L · 5/S · 2/Z
 *
 * Restam 29 símbolos: 29⁸ ≈ 5 × 10¹¹ combinações — suficiente para que um código
 * válido não seja adivinhável por tentativa — e o tamanho (8) mantém o código
 * imprimível no certificado sem virar uma linha ilegível.
 */
export const VALIDATION_ALPHABET = '23456789ABCDEFGHJKMNPQRTUVWXY';
export const VALIDATION_CODE_LENGTH = 8;

/** Prefixo legível: `CERT-` ajuda a reconhecer o código em um e-mail ou crachá. */
export const VALIDATION_CODE_PREFIX = 'CERT-';

/**
 * Gera um código de validação.
 *
 * Usa `randomInt` criptográfico (não `Math.random`): o código é a chave de acesso
 * à validação pública e, em muitos eventos, o único mecanismo de prova de
 * autenticidade. Previsibilidade aqui é fraude.
 */
export function generateValidationCode(randomInt: (max: number) => number): string {
  let code = '';
  for (let index = 0; index < VALIDATION_CODE_LENGTH; index += 1) {
    code += VALIDATION_ALPHABET[randomInt(VALIDATION_ALPHABET.length)];
  }
  return `${VALIDATION_CODE_PREFIX}${code}`;
}

/**
 * Normaliza o que a pessoa digitou: caixa, espaços e prefixo.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE NÃO "CORRIGIMOS" CARACTERES PARECIDOS
 * ─────────────────────────────────────────────────────────────────────────────
 *  A tentação é mapear `O`→`Q`, `I`→`J`, `S`→`Z` para perdoar a leitura errada.
 *  Isso é perigoso: o mapeamento transforma um erro de digitação em OUTRO código
 *  — que pode existir e pertencer a uma pessoa diferente. Mostrar o certificado
 *  de um estranho por causa de um typo é pior do que dizer "código inválido".
 *
 *  Então o alfabeto é respeitado: caractere fora dele **reprova o formato** e a
 *  página orienta a conferir o código (e informa quais símbolos existem).
 */
export function normalizeValidationCode(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  const body = cleaned.startsWith('CERT') ? cleaned.slice('CERT'.length) : cleaned;

  return `${VALIDATION_CODE_PREFIX}${body}`;
}

/**
 * O código tem o formato esperado?
 *
 * Não diz se existe — apenas se é plausível. Serve para responder rápido a um
 * código malformado sem tocar no banco (e sem contar como tentativa de acesso).
 */
export function isValidValidationCodeFormat(code: string): boolean {
  const normalized = normalizeValidationCode(code);
  const body = normalized.slice(VALIDATION_CODE_PREFIX.length);

  if (body.length !== VALIDATION_CODE_LENGTH) return false;
  return [...body].every((char) => VALIDATION_ALPHABET.includes(char));
}

// ───────────────────────────────────────────────────────────────────────────────
//  Conteúdo canônico e hash
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Conteúdo canônico do certificado — a base do hash e da assinatura.
 *
 * A ordem das chaves é FIXA e explícita: `JSON.stringify` de um objeto preserva a
 * ordem de inserção, mas depender disso em qualquer lugar do sistema seria
 * frágil. Aqui a ordem é parte do contrato: mudar a ordem muda o hash de todos os
 * certificados.
 */
export interface CanonicalCertificate {
  version: 1;
  validationCode: string;
  tenantId: string;
  eventId: string;
  userId: string;
  activityId: string | null;
  kind: CertificateKind;
  recipientName: string;
  title: string;
  bodyText: string;
  workloadMinutes: number;
  issuedAt: string;
}

export function buildCanonicalPayload(input: CanonicalCertificate): string {
  const ordered: CanonicalCertificate = {
    version: input.version,
    validationCode: input.validationCode,
    tenantId: input.tenantId,
    eventId: input.eventId,
    userId: input.userId,
    activityId: input.activityId,
    kind: input.kind,
    recipientName: input.recipientName.trim(),
    title: input.title.trim(),
    bodyText: input.bodyText.trim(),
    workloadMinutes: input.workloadMinutes,
    issuedAt: input.issuedAt,
  };

  return JSON.stringify(ordered);
}

// ───────────────────────────────────────────────────────────────────────────────
//  Conteúdo canônico — versão 2 (o documento com LAYOUT)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * A versão 2 do documento (FASE 40).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UMA VERSÃO NOVA, E NÃO UMA MUDANÇA NA 1
 * ─────────────────────────────────────────────────────────────────────────────
 *  O layout e o conteúdo congelado das variáveis mudam o que o documento AFIRMA, e
 *  todo certificado já emitido tem o hash gravado no formato da versão 1. Recalcular
 *  com campos a mais reprovaria a assinatura de tudo o que existe — o mesmo problema
 *  que a FASE 30 resolveu com o payload versionado do sorteio (ADR-144).
 *
 *  Então a 1 continua verificável exatamente como nasceu, e a 2 vale para quem tem
 *  layout (`layoutSnapshot`). A versão é DERIVADA da presença do snapshot, e não
 *  gravada em coluna: com um campo a mais existiria o estado incoerente "versão 2 sem
 *  layout".
 */
export interface CanonicalCertificateV2 {
  version: 2;
  validationCode: string;
  tenantId: string;
  eventId: string;
  userId: string;
  activityId: string | null;
  kind: CertificateKind;
  recipientName: string;
  title: string;
  bodyText: string;
  workloadMinutes: number;
  issuedAt: string;
  /** Layout serializado de forma canônica — inclui a impressão da arte. */
  layout: string;
  /** Variáveis de conteúdo congeladas (ordem do catálogo). */
  content: string;
}

export function buildCanonicalPayloadV2(input: CanonicalCertificateV2): string {
  const ordered: CanonicalCertificateV2 = {
    version: input.version,
    validationCode: input.validationCode,
    tenantId: input.tenantId,
    eventId: input.eventId,
    userId: input.userId,
    activityId: input.activityId,
    kind: input.kind,
    recipientName: input.recipientName.trim(),
    title: input.title.trim(),
    bodyText: input.bodyText.trim(),
    workloadMinutes: input.workloadMinutes,
    issuedAt: input.issuedAt,
    layout: input.layout,
    content: input.content,
  };

  return JSON.stringify(ordered);
}

/** SHA-256 em hexadecimal do conteúdo canônico. */
export function hashCanonicalPayload(payload: string): string {
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

// ───────────────────────────────────────────────────────────────────────────────
//  Validação pública
// ───────────────────────────────────────────────────────────────────────────────
export type ValidationStatus =
  | 'VALID'
  | 'REVOKED'
  | 'EXPIRED'
  | 'NOT_ISSUED'
  | 'NOT_FOUND'
  /**
   * A assinatura NÃO confere (FASE 51).
   *
   * ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE ESTE ESTADO EXISTE, E POR QUE FALTAVA
   * ─────────────────────────────────────────────────────────────────────────────
   *  A validação olhava só o REGISTRO (emitido? revogado? vencido?) e tratava a
   *  assinatura como um aviso à parte — a página dizia "Certificado autêntico" e
   *  OFERECIA O DOWNLOAD de um documento cujo conteúdo não correspondia mais à
   *  assinatura gravada. O sintoma foi encontrado na FASE 51, ao construir a
   *  conferência em lote: ela reprovava o mesmo documento que a tela de um código
   *  aprovava — e a tela de um código é justamente o instrumento em que um terceiro
   *  se apoia para aceitar o documento.
   *
   *  Autenticidade não é "o registro existe": é o registro existir E o conteúdo ser o
   *  que foi assinado. Este estado é o que a página, o download e o lote leem para
   *  dizer NÃO.
   */
  | 'TAMPERED';

export interface ValidationVerdict {
  status: ValidationStatus;
  message: string;
  /** O documento pode ser exibido/baixado? */
  isUsable: boolean;
}

/**
 * Avalia o estado de um certificado para quem está validando.
 *
 * `isUsable` é o que a página pública usa para decidir se mostra o documento. A
 * distinção entre "não existe" e "existe mas foi revogado" é importante: quem
 * recebeu um certificado revogado precisa entender que o documento é falso
 * AGORA, mesmo tendo sido emitido de fato — é o caso de fraude comprovada.
 */
export function evaluateValidation(input: {
  found: boolean;
  status: string | null;
  revokedAt: Date | null;
  revokedReason: string | null;
  expiresAt: Date | null;
  now: Date;
  /**
   * A assinatura do conteúdo confere?
   *
   * `undefined` significa "não foi verificada" (chamadas antigas): nelas o veredito
   * mantém o comportamento anterior em vez de reprovar todo mundo — reprovar por
   * omissão de quem chamou seria pior que o defeito que isto corrige.
   */
  signatureValid?: boolean;
}): ValidationVerdict {
  if (!input.found) {
    return {
      status: 'NOT_FOUND',
      message: 'Código não encontrado. Verifique se digitou corretamente ou consulte a instituição.',
      isUsable: false,
    };
  }

  if (input.revokedAt) {
    return {
      status: 'REVOKED',
      message: `Certificado REVOGADO em ${input.revokedAt.toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE })}.${
        input.revokedReason ? ` Motivo: ${input.revokedReason}` : ''
      }`,
      isUsable: false,
    };
  }

  if (input.expiresAt && input.expiresAt.getTime() <= input.now.getTime()) {
    return {
      status: 'EXPIRED',
      message: `Certificado expirado em ${input.expiresAt.toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE })}.`,
      isUsable: false,
    };
  }

  if (input.status !== 'ISSUED') {
    return {
      status: 'NOT_ISSUED',
      message:
        input.status === 'QUEUED' || input.status === 'GENERATING'
          ? 'Certificado em processamento. Tente novamente em alguns instantes.'
          : 'Certificado não foi emitido.',
      isUsable: false,
    };
  }

  if (input.signatureValid === false) {
    return {
      status: 'TAMPERED',
      message:
        'A assinatura deste certificado NÃO confere: o conteúdo foi alterado depois da emissão. ' +
        'Este documento não deve ser aceito — peça um novo à instituição emissora.',
      isUsable: false,
    };
  }

  return { status: 'VALID', message: 'Certificado autêntico e válido.', isUsable: true };
}
