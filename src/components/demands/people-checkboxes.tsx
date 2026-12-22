'use client';

import { useState, useSyncExternalStore } from 'react';

/** A partir daqui a lista não cabe no olho, e procurar pelo nome passa a valer o campo. */
const SEARCH_FROM = 9;

const noSubscription = () => () => {};
const normalized = (text: string): string =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Escolher pessoas com um clique em cada uma (FASE 197).
 *
 * Era um `<select multiple>`: marcar a segunda pessoa exigia Ctrl, e um clique comum
 * desmarcava as outras em silêncio. Aqui são caixas de marcar nativas, que funcionam sem
 * JavaScript; só a busca depende dele, e por isso ela só aparece depois da hidratação.
 */
export function PeopleCheckboxes({
  legend,
  name,
  people,
  selectedIds = [],
  testId,
  note,
}: {
  legend: string;
  name: string;
  people: readonly { id: string; name: string }[];
  selectedIds?: readonly string[];
  testId: string;
  note?: string;
}) {
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  const [search, setSearch] = useState('');
  const wanted = normalized(search.trim());

  /** Quem já está marcado vem primeiro: numa lista longa, é o que se quer conferir. */
  const ordered = [...people].sort(
    (a, b) => Number(selectedIds.includes(b.id)) - Number(selectedIds.includes(a.id)),
  );

  return (
    <fieldset className="space-y-1 text-xs" data-testid={testId}>
      <legend className="text-muted-foreground">{legend}</legend>

      {hydrated && people.length >= SEARCH_FROM ? (
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          /** Enter aqui procura; sem isto ele enviaria o formulário inteiro. */
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
          placeholder="Procurar pessoa"
          aria-label={`Procurar pessoa em ${legend}`}
          className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm sm:w-64"
          data-testid={`${testId}-search`}
        />
      ) : null}

      <div className="grid max-h-44 gap-x-3 overflow-y-auto rounded-md border border-border bg-background p-2 sm:grid-cols-2">
        {ordered.map((person) => (
          <label
            key={person.id}
            /** Escondida, e não removida: a pessoa marcada continua no envio. */
            className={`flex min-h-8 items-center gap-2 text-sm ${
              wanted && !normalized(person.name).includes(wanted) ? 'hidden' : ''
            }`}
          >
            <input
              type="checkbox"
              name={name}
              value={person.id}
              defaultChecked={selectedIds.includes(person.id)}
              className="size-4 shrink-0"
            />
            <span className="min-w-0 break-words">{person.name}</span>
          </label>
        ))}
        {people.length === 0 ? <p className="text-muted-foreground">Ninguém para escolher.</p> : null}
      </div>
      {note ? <p className="text-muted-foreground">{note}</p> : null}
    </fieldset>
  );
}
