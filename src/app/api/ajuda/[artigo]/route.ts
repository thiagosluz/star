/**
 * Os passos de um guia, para o painel "?" (FASE 189 · ADR-683). O painel vive na casca,
 * que não é redesenhada a cada navegação; por isso ele busca o guia da tela quando é
 * aberto, em vez de a casca carregar o corpo de todos os artigos em toda página.
 *
 * Guia público responde a qualquer um; o resto, a quem tem sessão — a mesma divisão
 * da central (`/ajuda` × `/t/<slug>/ajuda`).
 */
import { NextResponse } from 'next/server';

import { helpSection } from '@/domain/help/help-rules';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { loadHelpLibrary } from '@/lib/help/help-content';

export async function GET(_request: Request, { params }: { params: Promise<{ artigo: string }> }) {
  const { artigo } = await params;
  const article = (await loadHelpLibrary()).bySlug.get(artigo);
  if (!article || (!article.publico && !(await getAuthenticatedUser().catch(() => null)))) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  return NextResponse.json(
    {
      slug: article.slug,
      titulo: article.titulo,
      resumo: article.resumo,
      passos: helpSection(article.blocks, 'Passo a passo'),
    },
    { headers: { 'Cache-Control': 'private, max-age=300' } },
  );
}
