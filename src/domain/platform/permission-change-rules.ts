/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Mudanças de permissão em frases (FASE 201 · ADR-727)
 *
 *  A governança repetia "Papel de acesso · Sistema" sem dizer QUEM ganhou o quê, embora a
 *  trilha guardasse a resposta. Aqui o registro vira uma frase, e os iguais viram um só.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { roleLabel } from '@/domain/rbac/permissions';

export interface PermissionChangeEntry {
  id: string;
  /** A pessoa que ganhou ou perdeu o papel. `null` = a conta não existe mais. */
  personName: string | null;
  /** Instituição do vínculo. `null` = o papel é da plataforma. */
  tenantName: string | null;
  actorName: string | null;
  changes: Record<string, unknown>;
  createdAt: Date;
}

export interface PermissionChangeLine {
  id: string;
  person: string;
  sentence: string;
  actor: string;
  /** Quantos registros iguais e seguidos esta linha reúne. */
  count: number;
  /** O mais recente e o mais antigo do grupo. */
  lastAt: Date;
  firstAt: Date;
}

function changedTo(changes: Record<string, unknown>, field: string): unknown {
  const change = changes[field];
  return change !== null && typeof change === 'object' && 'to' in change ? change.to : undefined;
}

/** "recebeu o papel Organizador(a) em Universidade X" */
export function permissionChangeSentence(
  changes: Record<string, unknown>,
  tenantName: string | null,
): string {
  const place = tenantName ? `em ${tenantName}` : 'na plataforma';
  if (changedTo(changes, 'revoked') === true) {
    return tenantName ? `perdeu o papel ${place}` : 'deixou a administração da plataforma';
  }

  const role = changedTo(changes, 'role');
  if (typeof role !== 'string' || role === '') return `teve o acesso alterado ${place}`;
  return tenantName
    ? `recebeu o papel ${roleLabel(role)} ${place}`
    : `recebeu o papel ${roleLabel(role)}`;
}

/** Recebe do mais recente ao mais antigo, e junta os iguais que aparecem em sequência. */
export function groupPermissionChanges(
  entries: readonly PermissionChangeEntry[],
): PermissionChangeLine[] {
  const lines: PermissionChangeLine[] = [];

  for (const entry of entries) {
    const person = entry.personName ?? 'Conta removida';
    const sentence = permissionChangeSentence(entry.changes, entry.tenantName);
    const actor = entry.actorName ?? 'Sistema';
    const previous = lines.at(-1);

    if (previous && previous.person === person && previous.sentence === sentence && previous.actor === actor) {
      previous.count += 1;
      previous.firstAt = entry.createdAt;
      continue;
    }

    lines.push({ id: entry.id, person, sentence, actor, count: 1, lastAt: entry.createdAt, firstAt: entry.createdAt });
  }

  return lines;
}
