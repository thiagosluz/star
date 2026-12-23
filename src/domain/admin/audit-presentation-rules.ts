/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Apresentação e tradução da Trilha de Auditoria (FASE 143 · ADR-542)
 *
 *  Regras puras (sem Prisma nem Next) para traduzir ações, entidades, campos e
 *  diffs (`Antes → Depois`) da tabela `audit_logs` em linguagem legível para
 *  gestores da instituição, além de montar o CSV de auditoria com escape seguro.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { csvCell } from '@/domain/participants/participant-rules';

export const AUDIT_FILTER_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'READ',
  'EXPORT',
  'PERMISSION_CHANGE',
] as const;

export type AuditFilterAction = (typeof AUDIT_FILTER_ACTIONS)[number];

export type AuditBadgeTone = 'success' | 'info' | 'warning' | 'danger' | 'primary' | 'neutral';

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE: 'Criação',
  UPDATE: 'Alteração',
  DELETE: 'Exclusão',
  READ: 'Leitura',
  EXPORT: 'Exportação',
  PERMISSION_CHANGE: 'Permissão',
  LOGIN: 'Acesso',
  LOGOUT: 'Saída',
  IMPERSONATE: 'Impersonação',
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function auditActionTone(action: string): AuditBadgeTone {
  switch (action) {
    case 'CREATE':
      return 'success';
    case 'UPDATE':
      return 'info';
    case 'DELETE':
      return 'danger';
    case 'EXPORT':
    case 'PERMISSION_CHANGE':
      return 'warning';
    case 'READ':
      return 'primary';
    default:
      return 'neutral';
  }
}

const ENTITY_LABELS: Record<string, string> = {
  event: 'Evento',
  activity: 'Atividade',
  participant: 'Participante',
  registration: 'Inscrição',
  certificate: 'Certificado',
  certificatetemplate: 'Modelo de certificado',
  submission: 'Submissão',
  submissionfile: 'Arquivo de submissão',
  review: 'Parecer',
  reviewassignment: 'Atribuição de revisor',
  card: 'Carta',
  card_share_link: 'Compartilhamento de carta',
  usercard: 'Conquista de carta',
  member: 'Membro da equipe',
  usertenantprofile: 'Membro da equipe',
  roleassignment: 'Papel de acesso',
  invitation: 'Convite de equipe',
  dataexport: 'Exportação de dados',
  data_export: 'Exportação de dados',
  export: 'Exportação de dados',
  campaign: 'Campanha',
  participantmessage: 'Recado a participante',
  sponsor: 'Patrocinador',
  sponsortier: 'Cota de patrocínio',
  speaker: 'Palestrante',
  speakermaterial: 'Material de palestrante',
  room: 'Sala',
  track: 'Trilha',
  call: 'Chamada de propostas',
  proposalcall: 'Chamada de propostas',
  raffle: 'Sorteio',
  demand: 'Demanda',
  eventteam: 'Equipe do evento',
  team: 'Equipe do evento',
  tenantpublicpage: 'Página pública',
  landingpage: 'Página do evento',
  mediaasset: 'Acervo de mídia',
  financialentry: 'Lançamento financeiro',
  fundingsource: 'Fonte de recurso',
  badge: 'Crachá',
  eventcredential: 'Crachá',
  attendance: 'Presença',
  // F188 · S11: todo tipo que o código grava tem nome em português — a catraca em
  // `catracas-de-codigo.test.ts` reprova o tipo novo sem rótulo ("Event api key").
  auditlog: 'Trilha de auditoria',
  demandcolumn: 'Coluna do quadro',
  demandcomment: 'Comentário em demanda',
  eventfinance: 'Financeiro do evento',
  eventfinancesponsorimport: 'Importação de patrocínios no financeiro',
  eventfinancialentry: 'Lançamento financeiro',
  eventfundingsource: 'Fonte de recurso',
  institutionlead: 'Contato de instituição interessada',
  proceedingsentry: 'Trabalho nos anais',
  proceedingsvolume: 'Volume dos anais',
  registrationconfirmationitem: 'Item de confirmação de vaga',
  tenant: 'Instituição',
  tenantinvitation: 'Convite de equipe',
  tenantmember: 'Membro da equipe',
  tenantplan: 'Plano da instituição',
  tenantprofile: 'Perfil da instituição',
  activityspeaker: 'Palestrante da atividade',
  callforproposals: 'Chamada de propostas',
  cardtemplate: 'Carta',
  certificatebatch: 'Lote de certificados',
  credential: 'Crachá',
  credentialofflineroster: 'Lista offline de credenciamento',
  eventpage: 'Página do evento',
  eventapikey: 'Chave de API do evento',
  eventmediakit: 'Mídia kit do evento',
  eventsurvey: 'Pesquisa do evento',
  jobschedule: 'Agenda de rotina',
  mediakitinquiry: 'Pedido de mídia kit',
  pageblock: 'Bloco da página',
  profilereport: 'Denúncia de perfil',
  proposalacceptance: 'Aceite de proposta',
  raffleprize: 'Prêmio de sorteio',
  raffleround: 'Rodada de sorteio',
  raffleroundannouncement: 'Anúncio de rodada de sorteio',
  selfcheckinpoint: 'Ponto de autocredenciamento',
  selfcheckinpolicy: 'Regra de autocredenciamento',
  speakerprofile: 'Perfil de palestrante',
  sponsorqrcode: 'QR de estande',
  sponsorscan: 'Leitura no estande',
  sponsoruser: 'Acesso de patrocinador',
  taskdefinition: 'Missão',
  usercardtrade: 'Troca de cartas repetidas',
  userpublicprofile: 'Perfil público',
};

/** O tipo tem nome em português? (a catraca do código usa esta pergunta). */
export function hasAuditEntityLabel(entityType: string): boolean {
  return (
    ENTITY_LABELS[entityType.toLowerCase()] !== undefined ||
    ENTITY_LABELS[entityType.toLowerCase().replace(/[^a-z0-9]/g, '')] !== undefined
  );
}

export function auditEntityLabel(entityType: string): string {
  const exact = ENTITY_LABELS[entityType.toLowerCase()];
  if (exact) return exact;

  const compact = entityType.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (ENTITY_LABELS[compact]) return ENTITY_LABELS[compact];

  return entityType
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

const FIELD_LABELS: Record<string, string> = {
  coverfocus: 'Ponto de foco da capa',
  attendancesheetpdf: 'Lista de presença (PDF)',
  eventroles: 'Papéis no evento',
  roles: 'Papéis',
  ficha: 'Ficha do participante',
  prazo: 'Prazo',
  usercardid: 'Carta do participante',
  status: 'Situação',
  title: 'Título',
  name: 'Nome',
  slug: 'Identificador',
  capacity: 'Vagas',
  roomid: 'Sala',
  startsat: 'Início',
  endsat: 'Término',
  workloadminutes: 'Carga horária (min)',
  confirmationpolicy: 'Política de confirmação',
  confirmationwindowdays: 'Prazo de confirmação (dias)',
  email: 'E-mail',
  kind: 'Tipo',
  rowcount: 'Linhas exportadas',
  // F188 · S11: os campos que a auditoria da chave de API e das seções exibiam crus.
  motivo: 'Motivo',
  reason: 'Motivo',
  keyhash: 'Impressão da chave',
  key_hash: 'Impressão da chave',
  chavehash: 'Impressão da chave',
  secoes: 'Seções',
  sections: 'Seções',
  createdat: 'Criado em',
  updatedat: 'Alterado em',
  deletedat: 'Excluído em',
  revokedat: 'Revogado em',
  expiresat: 'Vence em',
  lastusedat: 'Último uso',
  scopes: 'Permissões da chave',
  label: 'Rótulo',
  description: 'Descrição',
  summary: 'Resumo',
  visibility: 'Visibilidade',
  isvisible: 'Visível',
  ispublic: 'Pública',
  plan: 'Plano',
  role: 'Papel',
  scope: 'Escopo',
  revoked: 'Revogado',
  count: 'Quantidade',
};

export function auditFieldLabel(field: string): string {
  const key = field.toLowerCase();
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return field
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

export function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.length === 0 ? 'Nenhum' : value.map(formatAuditValue).join(', ');
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function parseAuditActionFilter(value: string | undefined): AuditFilterAction | null {
  if (!value) return null;
  return (AUDIT_FILTER_ACTIONS as readonly string[]).includes(value)
    ? (value as AuditFilterAction)
    : null;
}

export function parseAuditDateBoundary(day: string | undefined, endOfDay: boolean): Date | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const iso = endOfDay ? `${day}T23:59:59.999Z` : `${day}T00:00:00.000Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface AuditCsvRow {
  readonly createdAtLabel: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly actorName: string | null;
  readonly ipAddress: string | null;
  readonly changesSummary: string;
}

export function buildAuditCsv(rows: readonly AuditCsvRow[]): string {
  const header = ['Data/Hora', 'Ação', 'Módulo', 'ID do registro', 'Autor', 'IP', 'Alterações'];
  const lines: string[] = [header.map(csvCell).join(';')];

  for (const row of rows) {
    lines.push(
      [
        row.createdAtLabel,
        auditActionLabel(row.action),
        auditEntityLabel(row.entityType),
        row.entityId ?? '',
        row.actorName ?? 'Sistema',
        row.ipAddress ?? '',
        row.changesSummary,
      ]
        .map(csvCell)
        .join(';'),
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
