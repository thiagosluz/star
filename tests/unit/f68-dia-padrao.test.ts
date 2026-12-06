/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TESTES UNITÁRIOS — O PADRÃO DE UM DIA DO FORMULÁRIO DE EVENTO (FASE 68 · fatia 4)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O DEFEITO QUE ESTES CASOS PRENDEM
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O formulário de criação nascia com o término em `início + 3 dias` e com a HORA do
 *  início vinda do relógio de render — o print do humano mostrou "12:27", que é o
 *  minuto em que a página foi montada. O efeito não era cosmético: todo evento criado
 *  por descuido anunciava três dias na página pública e na descrição de
 *  compartilhamento.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTES CASOS SÃO ESCRITOS EM HORA LOCAL, E NÃO EM UTC
 *  ─────────────────────────────────────────────────────────────────────────────
 *  As asserções usam `getHours()`/`getDate()` de propósito. O valor que a função
 *  produz vai para um `<input type="datetime-local">`, que é lido no relógio LOCAL de
 *  quem usa a tela — converter a expectativa para UTC faria o teste medir outra coisa
 *  e passar com o defeito de volta. O caso funciona em qualquer máquina que rode a
 *  suíte, exatamente como funciona para quem cria um evento.
 *
 *  A única asserção que depende de fuso é a da HORA (09 e 18). Em fusos com
 *  deslocamento de meia hora (Índia, +05:30) a hora local é 09:00 igualmente, porque
 *  `setHours` escreve no relógio local — a hora pretendida é preservada; o que muda é
 *  o INSTANTE, que é justamente o que o formulário de um evento NOVO não tem como
 *  saber melhor (não existe `Event.timezone` ainda).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  DIAS_ATE_O_EVENTO_PADRAO,
  HORA_PADRAO_DE_INICIO,
  HORA_PADRAO_DE_TERMINO,
  defaultEventPeriod,
  onlineRoomFieldVisibility,
} from '../../src/domain/events/event-form-defaults';
import { toLocalInput } from '../../src/lib/events/activity-presentation';
import { instantToZonedWallTime } from '../../src/domain/events/scheduling-rules';

/**
 * FASE 182: o padrão é hora de parede NO FUSO DO EVENTO. Os testes leem as datas
 * nesse fuso (e não com `getHours`, que é o relógio do processo — UTC na suíte desde
 * a F182, como no contêiner).
 */
const TIME_ZONE = 'America/Bahia';
const parede = (date: Date): string => instantToZonedWallTime(date, TIME_ZONE);

describe('defaultEventPeriod()', () => {
  it('nasce com UM dia: 09:00 → 18:00 no mesmo dia, no fuso do evento', () => {
    const agora = new Date('2026-11-05T12:27:43.812Z');
    const { startsAt, endsAt } = defaultEventPeriod(agora, TIME_ZONE);

    expect(parede(startsAt).slice(11)).toBe(`0${HORA_PADRAO_DE_INICIO}:00`);
    expect(parede(endsAt).slice(11)).toBe(`${HORA_PADRAO_DE_TERMINO}:00`);

    /** O MESMO dia — era "início + 3 dias", e o rótulo dizia "05/11 a 08/11". */
    expect(parede(endsAt).slice(0, 10)).toBe(parede(startsAt).slice(0, 10));
  });

  it('o instante é o de Salvador, e não o de Greenwich (o defeito da F182)', () => {
    const { startsAt } = defaultEventPeriod(new Date('2026-11-05T12:27:43.812Z'), TIME_ZONE);

    /** 09:00 em America/Bahia (UTC−3) é 12:00 UTC. Antes saía 09:00 UTC = 06:00 local. */
    expect(startsAt.toISOString()).toBe('2026-12-05T12:00:00.000Z');
  });

  it('não herda o minuto do render — nem no início, nem no término', () => {
    /**
     * Duas chamadas com o MESMO dia e minutos DIFERENTES: o padrão não pode variar.
     * Era exatamente isto que o print do humano denunciava ("12:27").
     */
    const cedo = defaultEventPeriod(new Date('2026-11-05T11:07:11.000Z'), TIME_ZONE);
    const tarde = defaultEventPeriod(new Date('2026-11-06T02:59:59.999Z'), TIME_ZONE);

    for (const periodo of [cedo, tarde]) {
      expect(periodo.startsAt.getTime() % 60_000).toBe(0);
      expect(periodo.endsAt.getTime() % 60_000).toBe(0);
    }

    /** O mesmo dia em Salvador (05/11, das 08:07 às 23:59) produz o MESMO par. */
    expect(cedo.startsAt.getTime()).toBe(tarde.startsAt.getTime());
    expect(cedo.endsAt.getTime()).toBe(tarde.endsAt.getTime());
  });

  it('o DIA sugerido continua vindo do relógio: trinta dias à frente, no fuso do evento', () => {
    const agora = new Date('2026-11-05T12:27:43.812Z');
    const { startsAt } = defaultEventPeriod(agora, TIME_ZONE);

    const esperado = parede(new Date(agora.getTime() + DIAS_ATE_O_EVENTO_PADRAO * 86_400_000));

    expect(parede(startsAt).slice(0, 10)).toBe(esperado.slice(0, 10));
  });

  it('os dois extremos são o que o `datetime-local` mostra: 09:00 e 18:00', () => {
    const { startsAt, endsAt } = defaultEventPeriod(new Date('2026-11-05T12:27:43.812Z'), TIME_ZONE);

    /**
     * O valor REAL que o organizador vê no campo é o do `toLocalInput` — e é ele que
     * a Server Action relê ao salvar. Prender a função pura sem prender a conversão
     * deixaria a ponta solta.
     */
    expect(toLocalInput(startsAt, TIME_ZONE).endsWith('T09:00')).toBe(true);
    expect(toLocalInput(endsAt, TIME_ZONE).endsWith('T18:00')).toBe(true);

    /** O MESMO dia nos dois campos, e o término é o MAIOR (a leitura de `saveEvent`). */
    expect(toLocalInput(startsAt, TIME_ZONE).slice(0, 10)).toBe(toLocalInput(endsAt, TIME_ZONE).slice(0, 10));
    expect(endsAt.getTime()).toBeGreaterThan(startsAt.getTime());
  });

  it('um evento de 09:00 a 18:00 no mesmo dia PASSA na validação — é o caso real', () => {
    /**
     * `saveEvent` recusa `endsAt <= startsAt` com `INVALID_INPUT`. O padrão SÓ serve se
     * passar ali; a versão de integração vive em `tests/integration/f68-dia-padrao.test.ts`.
     */
    const { startsAt, endsAt } = defaultEventPeriod(new Date('2026-11-05T12:27:43.812Z'), TIME_ZONE);

    expect(endsAt.getTime() > startsAt.getTime()).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  QUANDO O CAMPO DO ENDEREÇO DA SALA ONLINE APARECE (FASE 68 · ajuste do humano)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Dois cuidados do pedido, e cada um vira um caso:
 *
 *   1. **esconder o campo não pode esconder o DADO** — com a modalidade trocada para
 *      Presencial, o campo continua desenhado enquanto houver endereço gravado, COM a
 *      frase que explica por que ele está ali;
 *   2. **a decisão é do SERVIDOR** — a função não tem estado, não olha o navegador e
 *      devolve `show: false`, que faz a marcação simplesmente não existir. Não há
 *      `hidden`, não há CSS: é por isso que o formulário funciona igual sem
 *      JavaScript.
 *
 *  A modalidade do EVENTO e a da ATIVIDADE usam a MESMA função: a régua é uma só, e
 *  é a atividade que diz se a atividade tem sala online (um evento híbrido pode ter
 *  uma oficina presencial — o caso é o terceiro bloco abaixo).
 */
describe('onlineRoomFieldVisibility()', () => {
  it('mostra o campo em evento ONLINE e em evento HÍBRIDO', () => {
    for (const modality of ['ONLINE', 'HYBRID'] as const) {
      const resultado = onlineRoomFieldVisibility({ modality });

      expect(resultado.show).toBe(true);
      expect(resultado.reason).toBe('MODALITY');
      /** Sem endereço gravado não há o que explicar: a frase fica de fora. */
      expect(resultado.notice).toBeNull();
    }
  });

  it('esconde o campo em evento PRESENCIAL sem endereço gravado', () => {
    const resultado = onlineRoomFieldVisibility({ modality: 'IN_PERSON', existingUrl: null });

    expect(resultado.show).toBe(false);
    expect(resultado.reason).toBeNull();
    expect(resultado.notice).toBeNull();
  });

  it('um valor de modalidade desconhecido NÃO mostra o campo', () => {
    /**
     * A projeção do painel entrega `modality` como `string` (o valor vem do banco).
     * Um valor que este código não conhece cai na leitura conservadora: não convidar
     * a preencher o que não vale.
     */
    const resultado = onlineRoomFieldVisibility({ modality: 'TELEPATIA' });

    expect(resultado.show).toBe(false);
  });

  it('o endereço GRAVADO mantém o campo na tela, com a frase que explica a presença', () => {
    const resultado = onlineRoomFieldVisibility({
      modality: 'IN_PERSON',
      existingUrl: 'https://sala.exemplo.test/antiga',
    });

    expect(resultado.show).toBe(true);
    expect(resultado.reason).toBe('SAVED');

    /** A frase diz as DUAS coisas: por que está ali e que o valor continua valendo. */
    expect(resultado.notice).toContain('continua gravado');
    expect(resultado.notice).toContain('limpe o campo');
  });

  it('espaços em branco não são endereço gravado', () => {
    /** `'   '` não é valor: o campo não aparece só porque alguém digitou um espaço. */
    const resultado = onlineRoomFieldVisibility({ modality: 'IN_PERSON', existingUrl: '   ' });

    expect(resultado.show).toBe(false);
  });

  it('a dica pode ser trocada por quem tem a frase da ATIVIDADE', () => {
    /**
     * O evento fala de inscrição no evento; a atividade, de quem tem lugar NAQUELA
     * atividade. Uma frase só para os dois mentiria num dos dois — e as duas já
     * existiam na tela.
     */
    const doEvento = onlineRoomFieldVisibility({ modality: 'ONLINE' });
    const daAtividade = onlineRoomFieldVisibility({
      modality: 'ONLINE',
      hint: 'Só http:// ou https://. Mostrado apenas a quem tem lugar nesta atividade (ou à equipe).',
    });

    expect(doEvento.hint).toContain('inscrição');
    expect(daAtividade.hint).toContain('nesta atividade');
    expect(doEvento.hint).not.toBe(daAtividade.hint);
  });

  it('a modalidade da ATIVIDADE decide, e não a do evento (evento híbrido, oficina presencial)', () => {
    /**
     * O caso que o humano citou: um evento HÍBRIDO pode ter uma oficina PRESENCIAL, e
     * é a oficina que decide. Se a função olhasse a modalidade do evento, a oficina
     * presencial ganharia um campo de sala online que não faz sentido — e o inverso
     * (atividade online num evento presencial) ficaria sem o campo que ela precisa.
     */
    const oficinaPresencial = onlineRoomFieldVisibility({ modality: 'IN_PERSON' });
    const oficinaOnline = onlineRoomFieldVisibility({ modality: 'ONLINE' });

    expect(oficinaPresencial.show).toBe(false);
    expect(oficinaOnline.show).toBe(true);
  });
});
