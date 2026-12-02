/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Regras puras do Command Palette (`Ctrl+K`) (FASE 161 · ADR-567)
 *
 *  Converte grupos de navegação (já filtrados por RBAC no servidor) e o contexto
 *  do evento ativo em comandos pesquisáveis sem acento, sem depender de React/DOM.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { stripDiacritics } from '@/domain/shared/text-rules';

export interface CommandPaletteItem {
  id: string;
  label: string;
  href: string;
  group: string;
  keywords?: string;
}

export interface CommandNavGroupInput {
  title: string;
  items: readonly { href: string; label: string }[];
}

const EVENT_ADMIN_PATH_RE = /^\/t\/([^/]+)\/administracao\/eventos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;

/**
 * Achata os grupos de navegação do shell em uma lista serializável e sem href duplicado.
 */
export function flattenNavGroupsToCommands(
  groups: readonly CommandNavGroupInput[],
): CommandPaletteItem[] {
  const seen = new Set<string>();
  const result: CommandPaletteItem[] = [];

  for (const group of groups) {
    for (const item of group.items) {
      if (!item.href || seen.has(item.href)) continue;
      seen.add(item.href);
      result.push({
        id: `nav:${item.href}`,
        label: item.label,
        href: item.href,
        group: group.title,
      });
    }
  }

  return result;
}

/**
 * Quando o operador já está dentro de um evento (`/t/<slug>/administracao/eventos/<uuid>`),
 * gera atalhos diretos para os módulos do evento ativo para saltar em 1 tecla.
 */
export function buildEventContextCommands(pathname: string | null | undefined): CommandPaletteItem[] {
  if (!pathname) return [];
  const match = EVENT_ADMIN_PATH_RE.exec(pathname);
  if (!match) return [];

  const tenantSlug = match[1];
  const eventId = match[2];
  const base = `/t/${tenantSlug}/administracao/eventos/${eventId}`;

  const specs: Array<{ suffix: string; label: string; keywords: string }> = [
    { suffix: '', label: 'Visão geral do evento', keywords: 'resumo painel raiz evento' },
    { suffix: '/dados', label: 'Dados e módulos do evento', keywords: 'configuracoes editar modulos perfil' },
    { suffix: '/dados#cracha-verso', label: 'Verso do crachá virtual', keywords: 'cracha verso girar 3d wifi foil patrocinador' },
    { suffix: '/programacao', label: 'Programação e atividades', keywords: 'grade sessoes minicursos horarios' },
    { suffix: '/formulario', label: 'Formulário de inscrição', keywords: 'perguntas campos cadastro' },
    { suffix: '/confirmacoes', label: 'Confirmações de vaga', keywords: 'fila pagamento taxa comprovante' },
    { suffix: '/chamadas', label: 'Chamadas de propostas', keywords: 'trabalhos submissoes edital cientifico' },
    { suffix: '/patrocinadores', label: 'Patrocinadores e cotas', keywords: 'estandes leads marcas apoio' },
    { suffix: '/midiakit', label: 'Mídia Kit de patrocínio', keywords: 'apresentacao comercial pdf propostas' },
    { suffix: '/financeiro', label: 'Finanças e fomento', keywords: 'orcamento livro razao cnpq capes fapeg' },
    { suffix: '/pesquisa', label: 'Pesquisa de satisfação (NPS)', keywords: 'avaliacao pos evento formulario relatorio' },
    { suffix: '/certificados', label: 'Certificados do evento', keywords: 'modelos emissao lote pdf' },
    { suffix: '/equipes', label: 'Equipes e demandas', keywords: 'kanban tarefas papeis voluntarios' },
  ];

  return specs.map((spec) => ({
    id: `event:${eventId}:${spec.suffix || 'root'}`,
    label: spec.label,
    href: `${base}${spec.suffix}`,
    group: 'Evento atual',
    keywords: spec.keywords,
  }));
}

function normalizeSearchText(value: string): string {
  return stripDiacritics(value).toLowerCase().trim();
}

/**
 * Filtra e ordena comandos por busca sem acento e multi-termo, priorizando
 * correspondência direta no rótulo antes de grupo/palavras-chave.
 */
export function filterCommandPaletteItems(
  items: readonly CommandPaletteItem[],
  query: string,
): CommandPaletteItem[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [...items];

  const terms = normalized.split(/\s+/).filter(Boolean);

  const scored: Array<{ item: CommandPaletteItem; score: number }> = [];

  for (const item of items) {
    const labelNorm = normalizeSearchText(item.label);
    const groupNorm = normalizeSearchText(item.group);
    const keywordsNorm = normalizeSearchText(item.keywords ?? '');
    const haystack = `${labelNorm} ${groupNorm} ${keywordsNorm}`;

    const matchesAll = terms.every((term) => haystack.includes(term));
    if (!matchesAll) continue;

    let score = 0;
    if (labelNorm.startsWith(normalized)) score += 100;
    else if (labelNorm.includes(normalized)) score += 60;
    else if (terms.every((term) => labelNorm.includes(term))) score += 40;
    else score += 10;

    if (item.group === 'Evento atual') score += 5;

    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}

/**
 * Calcula o próximo índice ativo com navegação circular segura.
 */
export function nextCommandIndex(current: number, total: number, delta: number): number {
  if (total <= 0) return 0;
  const normalized = ((current + delta) % total + total) % total;
  return normalized;
}
