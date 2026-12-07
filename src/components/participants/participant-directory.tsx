'use client';

import { useEffect, useRef, useState } from 'react';
import { Inbox, UserRound, X } from 'lucide-react';

import { MessageComposer } from '@/components/participants/message-composer';
import type { ParticipantActionState } from '@/app/actions/participant-actions';
import { AppLink } from '@/components/ui/app-link';
import { tenantPath } from '@/domain/tenancy/resolution';
import { clampListIndex, shouldIgnoreListKeyEvent } from '@/hooks/keyboard-navigation';
import { concordarPt } from '@/domain/shared/text-rules';

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return '?';
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  if (!last) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase();
}

/** Linha do diretório já pronta para a tela (datas como texto, domínio aplicado). */
export interface DirectoryEntry {
  userId: string;
  name: string;
  emailMasked: string;
  originLabel: string;
  events: number;
  confirmed: number;
  attended: number;
  visits: number;
  minutes: number;
  certificates: number;
  cards: number;
  xp: number;
  rateLabel: string;
  ratePercent: number | null;
  engagement: readonly string[];
  lastActivityLabel: string | null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Diretório de participantes (FASE 32 / FASE 103 · ADR-431)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A SELEÇÃO VIVE AQUI, E NÃO NA URL
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Marcar 12 pessoas para mandar um recado é uma ação de SEGUNDOS, no meio de uma
 *  tarefa: se cada clique virasse navegação, a pessoa perderia o texto que estava
 *  escrevendo e a seleção não sobreviveria a um filtro novo. A seleção é estado de
 *  tela; o que vai para o servidor é a lista de `userId` no envio.
 *
 *  O E-MAIL JÁ VEM MASCARADO DO SERVIDOR (`maskEmail`, no domínio): a lista é a tela
 *  mais copiada da instituição, e o endereço completo só aparece na ficha de quem
 *  decidiu abrir aquele cadastro.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  NAVEGAÇÃO POR TECLADO OPERACIONAL (FASE 103 · ADR-431)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Operadores que gerenciam listas longas de participantes utilizam:
 *    • `ArrowDown` / `ArrowUp` para circular pelas pessoas da tabela;
 *    • `Enter` para abrir a ficha do participante ativo;
 *    • `Espaço` para alternar a marcação da caixa de mensagem da pessoa ativa.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function ParticipantDirectory({
  entries,
  tenantSlug,
  action,
  canMessage,
  selectedEventId,
}: {
  entries: readonly DirectoryEntry[];
  tenantSlug: string;
  action: (prev: ParticipantActionState | null, formData: FormData) => Promise<ParticipantActionState>;
  canMessage: boolean;
  selectedEventId: string | null;
}) {
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [rawActiveIndex, setActiveIndex] = useState<number | null>(null);
  const activeIndex = clampListIndex(rawActiveIndex, entries.length);

  const toggle = (userId: string, checked: boolean): void => {
    setSelected((current) =>
      checked ? [...new Set([...current, userId])] : current.filter((id) => id !== userId),
    );
  };

  const allSelected = entries.length > 0 && entries.every((entry) => selected.includes(entry.userId));

  useEffect(() => {
    if (entries.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreListKeyEvent(e)) {
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => {
          const clamped = clampListIndex(prev, entries.length);
          return clamped === null ? 0 : Math.min(clamped + 1, entries.length - 1);
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => {
          const clamped = clampListIndex(prev, entries.length);
          return clamped === null ? 0 : Math.max(clamped - 1, 0);
        });
      } else if (e.key === 'Enter' && activeIndex !== null) {
        const activeUser = entries[activeIndex];
        if (activeUser) {
          const openLink = document.querySelector<HTMLAnchorElement>(
            `[data-testid="participant-open-${activeUser.userId}"]`,
          );
          if (openLink) {
            e.preventDefault();
            openLink.click();
          }
        }
      } else if (e.key === ' ' && activeIndex !== null && canMessage) {
        const activeUser = entries[activeIndex];
        if (activeUser) {
          e.preventDefault();
          toggle(activeUser.userId, !selected.includes(activeUser.userId));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [entries, activeIndex, selected, canMessage]);

  const prevActiveIndexRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeIndex === null || !entries[activeIndex]) {
      prevActiveIndexRef.current = activeIndex;
      return;
    }
    if (prevActiveIndexRef.current !== activeIndex) {
      prevActiveIndexRef.current = activeIndex;
      const activeUserId = entries[activeIndex].userId;
      const activeRow = document.querySelector<HTMLElement>(
        `[data-testid="participant-row-${activeUserId}"]`,
      );
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      activeRow?.scrollIntoView({
        block: 'nearest',
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }
  }, [activeIndex, entries]);

  return (
    <div className="space-y-4">
      {canMessage ? (
        <section
          className={`rounded-xl border transition-colors ${
            selected.length > 0
              ? 'space-y-3 border-primary/40 bg-primary/5 p-4'
              : 'border-border bg-card px-4 py-2.5'
          }`}
          data-testid="directory-messaging"
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Inbox className="size-4 text-primary" aria-hidden />
              Enviar recado
            </h2>
            <div className="flex items-center gap-3">
              <p className="text-xs text-muted-foreground" data-testid="directory-selected-count">
                {selected.length === 0
                  ? 'Marque pessoas na lista abaixo para enviar um recado por e-mail e na plataforma'
                  : `${plural(selected.length, 'pessoa selecionada', 'pessoas selecionadas')}`}
              </p>
              {selected.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden />
                  Limpar seleção
                </button>
              ) : null}
            </div>
          </header>

          {selected.length > 0 ? (
            <MessageComposer
              tenantSlug={tenantSlug}
              userIds={selected}
              eventId={selectedEventId}
              action={action}
              label={selected.length === 1 ? 'Enviar para 1 pessoa' : `Enviar para ${selected.length}`}
              compact
            />
          ) : null}
        </section>
      ) : null}

      <p className="sr-only" data-testid="directory-count">
        {concordarPt(`${entries.length} pessoa(s) nesta página`)}
      </p>

      {entries.length === 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm"
          data-testid="directory-empty"
        >
          <p>Nenhum participante encontrado com estes filtros.</p>
          <AppLink
            href={tenantPath(tenantSlug, '/participantes')}
            className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-primary transition hover:bg-muted"
            data-testid="directory-clear-filters"
          >
            Limpar todos os filtros
          </AppLink>
        </div>
      ) : (
        <>
          <div aria-live="polite" className="sr-only" data-testid="directory-live-region">
            {activeIndex !== null && entries[activeIndex]
              ? `Linha atual ${activeIndex + 1} de ${entries.length}: ${entries[activeIndex].name}`
              : ''}
          </div>

          <p className="sr-only" data-testid="directory-keyboard-hint">
            Use as setas para baixo e para cima para navegar nas linhas, Enter para abrir a ficha 360 e Espaço para selecionar.
          </p>

          <div className="relative overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
            <table className="w-full text-sm" data-testid="participant-list">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  {/**
                    * A coluna de seleção e a de ações NÃO têm texto visível, e é por isso
                    * que trazem o rótulo em `sr-only` em vez de `aria-label`: o `aria-label`
                    * nomeia o cabeçalho para o leitor de tela, mas o `axe` continua vendo
                    * uma célula de cabeçalho VAZIA (`empty-table-header`) — o texto
                    * escondido resolve os dois, sem mudar um pixel da tabela.
                    */}
                  {canMessage ? (
                    <th className="w-10 px-3 py-2.5 text-center">
                      <span className="sr-only">Selecionar</span>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(event) =>
                          setSelected(event.target.checked ? entries.map((entry) => entry.userId) : [])
                        }
                        aria-label="Selecionar a página"
                        title="Selecionar todos desta página"
                        data-testid="directory-select-all"
                        className="size-3.5 accent-primary"
                      />
                    </th>
                  ) : null}
                  <th className="px-3 py-2.5 text-left font-semibold">Pessoa</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Participação</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Presença</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Conquistas</th>
                  <th className="px-3 py-2.5 text-right">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {entries.map((entry, index) => {
                  const isSelected = selected.includes(entry.userId);
                  const isActive = activeIndex === index;
                  const profileHref = `/t/${tenantSlug}/participantes/${entry.userId}`;

                  return (
                    <tr
                      key={entry.userId}
                      onClick={() => setActiveIndex(index)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-primary/5 ring-1 ring-inset ring-primary'
                          : isSelected
                            ? 'bg-primary/5'
                            : 'hover:bg-muted/30'
                      }`}
                      data-testid={`participant-row-${entry.userId}`}
                      data-active-row={isActive ? 'true' : 'false'}
                    >
                      {canMessage ? (
                        <td className="px-3 py-3 text-center align-top">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(event) => toggle(entry.userId, event.target.checked)}
                            aria-label={`Selecionar ${entry.name}`}
                            data-testid={`participant-select-${entry.userId}`}
                            className="mt-1 size-3.5 accent-primary"
                          />
                        </td>
                      ) : null}

                      <td className="px-3 py-3 align-top">
                        <div className="flex items-start gap-3">
                          <span
                            className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                            aria-hidden
                          >
                            {initialsOf(entry.name)}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-medium text-foreground" data-testid={`participant-name-${entry.userId}`}>
                              <AppLink
                                href={profileHref}
                                className="transition hover:text-primary hover:underline underline-offset-4"
                              >
                                {entry.name}
                              </AppLink>
                            </p>
                            <p
                              className="truncate text-xs text-muted-foreground"
                              data-testid={`participant-email-${entry.userId}`}
                            >
                              {entry.emailMasked} · {entry.originLabel}
                            </p>
                            {entry.engagement.length > 0 ? (
                              <ul className="flex flex-wrap gap-1 pt-1">
                                {entry.engagement.map((tag) => (
                                  <li
                                    key={tag}
                                    className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium text-muted-foreground"
                                  >
                                    {tag}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3 align-top text-xs">
                        <p className={entry.events > 0 ? 'font-medium text-foreground' : 'text-muted-foreground'}>
                          {plural(entry.events, 'evento', 'eventos')}
                        </p>
                        <p className="text-muted-foreground">
                          {plural(entry.confirmed, 'inscrição confirmada', 'inscrições confirmadas')}
                        </p>
                      </td>

                      <td className="px-3 py-3 align-top text-xs">
                        <p
                          className={
                            entry.ratePercent !== null ? 'font-medium text-foreground' : 'text-muted-foreground'
                          }
                          data-testid={`participant-rate-${entry.userId}`}
                        >
                          {entry.rateLabel}
                        </p>
                        <p className="text-muted-foreground">
                          {plural(entry.visits, 'visita', 'visitas')} · {entry.minutes} min
                        </p>
                      </td>

                      <td className="px-3 py-3 align-top text-xs">
                        <p
                          className={
                            entry.certificates > 0 ? 'font-medium text-foreground' : 'text-muted-foreground'
                          }
                        >
                          {plural(entry.certificates, 'certificado', 'certificados')}
                        </p>
                        <p className="text-muted-foreground">
                          {plural(entry.cards, 'carta', 'cartas')} · {entry.xp} XP
                        </p>
                      </td>

                      <td className="px-3 py-3 text-right align-top">
                        <AppLink
                          href={profileHref}
                          data-testid={`participant-open-${entry.userId}`}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                        >
                          <UserRound className="size-3.5 text-muted-foreground" aria-hidden />
                          Abrir ficha
                        </AppLink>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
