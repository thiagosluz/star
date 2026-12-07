import { NextResponse, type NextRequest } from 'next/server';

import { municipalitiesOf } from '@/domain/shared/brazil-locations';
import { parseBrazilState } from '@/domain/shared/brazil-states';

/**
 * As cidades de um estado, para a sugestão do campo de cidade (FASE 187 · ADR-671).
 *
 * Pública e sem sessão: a lista do IBGE é dado público, e a vitrine também filtra por
 * cidade. A resposta vem do arquivo do projeto — nada é pedido ao IBGE aqui — e muda
 * só quando a lista é regerada, então o navegador pode guardá-la por um dia.
 */
export function GET(request: NextRequest) {
  const uf = parseBrazilState(request.nextUrl.searchParams.get('uf'));
  if (!uf) {
    return NextResponse.json({ error: 'Estado inválido. Use a sigla de uma das 27 UFs.' }, { status: 400 });
  }

  return NextResponse.json(
    { uf, municipios: municipalitiesOf(uf).map((municipality) => municipality.name) },
    { headers: { 'Cache-Control': 'public, max-age=86400' } },
  );
}
