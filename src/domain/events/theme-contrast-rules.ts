/**
 * Legibilidade do tema da página (FASE 173 · ADR-609)
 *
 * O organizador escolhe cores livres. Duas combinações ficavam ilegíveis sem aviso: o rótulo
 * BRANCO fixo do botão e do topo sobre uma cor principal clara, e o texto escolhido sobre o
 * fundo escolhido. A primeira a plataforma resolve sozinha, ao desenhar: o rótulo é a cor que
 * mais contrasta. A segunda é escolha dele, e a plataforma recusa ao salvar, dizendo o porquê.
 */
import { misturar, paraHex, paraRgb, razaoDeContraste } from '@/domain/shared/color-contrast';

/** O mínimo do WCAG AA para texto comum. */
export const CONTRASTE_MINIMO = 4.5;

const BRANCO = '#ffffff';
const QUASE_PRETO = '#111318';

/**
 * O rótulo que se lê sobre TODOS os fundos dados: branco, a tinta do tema ou quase preto, o que
 * tiver o melhor PIOR contraste. Entre branco e quase preto um deles passa de 4,5:1 sobre
 * qualquer cor, então o resultado sempre é legível sobre um fundo só.
 */
export function rotuloSobre(fundos: readonly string[], tinta: string): string {
  let melhor = BRANCO;
  let melhorRazao = -1;

  for (const candidato of [BRANCO, tinta, QUASE_PRETO]) {
    const razoes = fundos.map((fundo) => razaoDeContraste(candidato, fundo));
    if (razoes.some((razao) => razao === null)) continue;
    const pior = Math.min(...(razoes as number[]));
    if (pior > melhorRazao) {
      melhor = candidato;
      melhorRazao = pior;
    }
  }

  return melhor;
}

/** O fim do degradê do topo: 55% da principal com o destaque, a mesma conta do CSS. */
export function fimDoDegrade(primaria: string, destaque: string): string {
  const a = paraRgb(primaria);
  const b = paraRgb(destaque);
  return a && b ? paraHex(misturar(a, b, 0.45)) : primaria;
}

export interface ThemeLegibilityIssue {
  ratio: number;
  message: string;
}

const formatarRazao = (razao: number) => razao.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Confere o par texto × fundo já com o padrão do modo no papel não escolhido. `null` = legível
 * ou impossível de medir (cor fora do formato; quem valida o formato é o schema).
 */
export function checkThemeLegibility(input: { text: string; background: string }): ThemeLegibilityIssue | null {
  const razao = razaoDeContraste(input.text, input.background);
  if (razao === null || razao >= CONTRASTE_MINIMO) return null;

  return {
    ratio: razao,
    message:
      `O texto (${input.text}) sobre o fundo (${input.background}) fica ilegível: contraste de ` +
      `${formatarRazao(razao)}:1, e o mínimo é 4,5:1. Escolha um texto mais escuro ou um fundo mais claro (ou o contrário).`,
  };
}
