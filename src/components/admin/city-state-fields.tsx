'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ESTADO POR LISTA E CIDADE SUGERIDA PELO IBGE (FASE 187 · ADR-669/671)
 *
 *  O estado é um `<select>` das 27 UFs (grava a sigla). A cidade é um campo de texto
 *  com `<datalist>` das cidades do estado escolhido: o navegador sugere enquanto se
 *  digita, e o SERVIDOR confere que a cidade é município daquele estado antes de
 *  gravar — o `datalist` é ajuda, não garantia.
 *
 *  ─── SEM JAVASCRIPT ─────────────────────────────────────────────────────────────
 *  A página entrega as cidades do estado GRAVADO (`initialCities`), então editar um
 *  evento de Salvador sugere as cidades da Bahia sem nenhum script. Trocar de estado
 *  sem JavaScript não troca a sugestão — e a conferência do servidor continua
 *  recusando cidade de outro estado, com o motivo.
 *
 *  ─── COM JAVASCRIPT ─────────────────────────────────────────────────────────────
 *  Trocar o estado busca `/api/localidades/municipios?uf=` (a lista mora no NOSSO
 *  servidor; nada sai para o IBGE) e limpa a cidade que não existe no estado novo.
 *  Este componente não importa a lista inteira: ela tem ~140 KB e iria junto no
 *  pacote de toda tela com o formulário.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { useEffect, useId, useRef, useState } from 'react';

import { Field, SelectField } from '@/components/admin/admin-form';
import {
  BRAZIL_STATES,
  brazilStateOptionLabel,
  normalizePlaceName,
  parseBrazilState,
} from '@/domain/shared/brazil-states';

const STATE_OPTIONS = [
  { value: '', label: 'Selecione o estado' },
  ...BRAZIL_STATES.map((state) => ({ value: state.uf, label: brazilStateOptionLabel(state) })),
];

export function CityStateFields({
  defaultState,
  defaultCity,
  initialCities,
  stateLabel = 'Estado',
  cityLabel = 'Cidade',
}: {
  defaultState?: string | null;
  defaultCity?: string | null;
  /** As cidades do estado gravado, entregues pela página (funciona sem JavaScript). */
  initialCities: readonly string[];
  stateLabel?: string;
  cityLabel?: string;
}) {
  const parsedDefault = parseBrazilState(defaultState ?? null);
  const legacyState = defaultState?.trim() && !parsedDefault ? defaultState.trim() : null;

  const [uf, setUf] = useState<string>(parsedDefault ?? '');
  const [city, setCity] = useState<string>(defaultCity ?? '');
  const [cities, setCities] = useState<readonly string[]>(initialCities);
  const [loading, setLoading] = useState(false);
  const listId = `cidades-${useId().replace(/:/g, '')}`;
  const requestRef = useRef(0);

  /**
   * O formulário que "salva e continua" (F186) dispara o `reset` nativo: o estado
   * controlado volta ao padrão junto com os campos não controlados.
   */
  const wrapperRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const form = wrapperRef.current?.closest('form');
    if (!form) return;
    const onReset = () => {
      setUf(parsedDefault ?? '');
      setCity(defaultCity ?? '');
      setCities(initialCities);
    };
    form.addEventListener('reset', onReset);
    return () => form.removeEventListener('reset', onReset);
  }, [parsedDefault, defaultCity, initialCities]);

  async function changeState(next: string) {
    setUf(next);
    const request = ++requestRef.current;

    if (!next) {
      setCities([]);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/localidades/municipios?uf=${encodeURIComponent(next)}`);
      const body = response.ok ? ((await response.json()) as { municipios: string[] }) : { municipios: [] };
      // Uma troca mais nova já foi pedida: esta resposta chegou tarde e não vale.
      if (request !== requestRef.current) return;
      setCities(body.municipios);
      setCity((current) => {
        const wanted = normalizePlaceName(current);
        return wanted && body.municipios.some((name) => normalizePlaceName(name) === wanted) ? current : '';
      });
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }

  return (
    <div ref={wrapperRef} className="contents" data-testid="city-state-fields">
      <div data-testid="state-field">
        <SelectField
          label={stateLabel}
          name="state"
          options={STATE_OPTIONS}
          value={uf}
          onChange={(event) => void changeState(event.target.value)}
          hint={
            legacyState
              ? `O valor gravado, "${legacyState}", não é um estado. Escolha um da lista.`
              : undefined
          }
        />
      </div>
      <div data-testid="city-field" data-loading={loading ? 'true' : 'false'}>
        <Field
          label={cityLabel}
          name="city"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          list={listId}
          placeholder={uf ? 'Comece a digitar o nome' : 'Escolha o estado primeiro'}
          hint={uf ? 'Escolha uma cidade da lista do IBGE para este estado.' : undefined}
        />
        <datalist id={listId} data-testid="city-options">
          {cities.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
