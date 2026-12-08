import type { Metadata } from 'next';
import Link from 'next/link';
import { LifeBuoy } from 'lucide-react';

import { PLATFORM_CRUMB, PLATFORM_NAV_GROUP } from '@/components/shell/tenant-nav';
import { EmptyState, PageHeader, TBody, TD, TH, THead, TR, Table, TableWrapper } from '@/components/ui';
import { HELP_NOT_HELPFUL_REASONS, helpProfileLabel, helpUsefulness } from '@/domain/help/help-rules';
import type { HelpFeedbackCount } from '@/lib/platform/help-feedback-service';
import { loadHelpLibrary } from '@/lib/help/help-content';
import { listHelpFeedback } from '@/lib/platform/help-feedback-service';
import { requirePlatformPermission } from '@/lib/platform/guard';

export const metadata: Metadata = { title: 'Central de ajuda · Superadmin' };
export const dynamic = 'force-dynamic';

const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

/**
 * "Isto ajudou?" por guia (FASE 189 · ADR-684): o que melhorar primeiro. A ordem é por
 * "Não" — o guia que mais deixou gente sem resposta vem em cima —, e o guia sem
 * resposta mostra "—", não 0%: ninguém respondeu não é o mesmo que não ajudou.
 */
export default async function PlatformHelpFeedbackPage() {
  await requirePlatformPermission();
  const [library, counts] = await Promise.all([loadHelpLibrary(), listHelpFeedback()]);
  const bySlug = new Map(counts.map((row) => [row.articleSlug, row]));

  const rows = [
    ...library.articles.map((article) => ({
      slug: article.slug,
      titulo: article.titulo,
      perfis: article.perfis.map((perfil) => helpProfileLabel(perfil)).join(', '),
      publico: article.publico,
      helpful: bySlug.get(article.slug)?.helpful ?? 0,
      notHelpful: bySlug.get(article.slug)?.notHelpful ?? 0,
      reasons: reasonsOf(bySlug.get(article.slug)),
      exists: true,
    })),
    // Votos de um guia que saiu do repositório: a contagem fica, e a tela diz por quê.
    ...counts
      .filter((row) => !library.bySlug.has(row.articleSlug))
      .map((row) => ({
        slug: row.articleSlug,
        titulo: row.articleSlug,
        perfis: '',
        publico: false,
        helpful: row.helpful,
        notHelpful: row.notHelpful,
        reasons: reasonsOf(row),
        exists: false,
      })),
  ].sort((a, b) => b.notHelpful - a.notHelpful || b.helpful + b.notHelpful - (a.helpful + a.notHelpful) || a.titulo.localeCompare(b.titulo, 'pt-BR'));

  const total = counts.reduce((sum, row) => sum + row.helpful + row.notHelpful, 0);

  return (
    <main className="space-y-6" data-testid="platform-help-feedback">
      <PageHeader
        eyebrow={PLATFORM_NAV_GROUP}
        title="Central de ajuda"
        icon={<LifeBuoy className="size-6 text-muted-foreground" aria-hidden />}
        description="As respostas do “Isto ajudou?” de cada guia. Só a contagem é guardada — não há registro de quem respondeu."
        breadcrumbs={[PLATFORM_CRUMB, { label: 'Central de ajuda' }]}
      />

      {total === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title="Nenhuma resposta ainda"
          description="Quando alguém responder ao fim de um guia, a contagem aparece aqui."
        />
      ) : null}

      <TableWrapper>
        <Table>
          <THead>
            <TR>
              <TH>Guia</TH>
              <TH>Perfis</TH>
              <TH className="text-right">Sim</TH>
              <TH className="text-right">Não</TH>
              <TH className="text-right">Ajudou</TH>
              <TH>Por que não ajudou</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => {
              const usefulness = helpUsefulness({ sim: row.helpful, nao: row.notHelpful });
              return (
                <TR key={row.slug} data-testid="help-feedback-row" data-slug={row.slug}>
                  <TD>
                    {row.exists && row.publico ? (
                      <Link href={`/ajuda/${row.slug}`} className="font-medium text-brand underline-offset-4 hover:underline">
                        {row.titulo}
                      </Link>
                    ) : (
                      <span className="font-medium text-foreground">{row.titulo}</span>
                    )}
                    {!row.exists ? <span className="block text-xs text-muted-foreground">Guia removido do repositório</span> : null}
                  </TD>
                  <TD className="text-sm text-muted-foreground">{row.perfis}</TD>
                  <TD className="text-right tabular-nums">{row.helpful}</TD>
                  <TD className="text-right tabular-nums">{row.notHelpful}</TD>
                  <TD className="text-right tabular-nums">{usefulness === null ? '—' : percent.format(usefulness)}</TD>
                  <TD className="text-sm text-muted-foreground" data-testid="help-feedback-reasons">
                    {row.reasons.length === 0
                      ? '—'
                      : row.reasons.map((reason) => `${reason.short} ${reason.count}`).join(' · ')}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableWrapper>
    </main>
  );
}

/**
 * Os motivos com contagem, na ordem da pergunta. Motivo zerado não aparece: "Não achou
 * 0 · Faltou o caso 0" seria ruído, e "—" já diz que ninguém explicou o "Não".
 */
function reasonsOf(row: HelpFeedbackCount | undefined): { short: string; count: number }[] {
  if (!row) return [];
  return HELP_NOT_HELPFUL_REASONS.map((reason) => ({ short: reason.short, count: row[reason.column] })).filter(
    (reason) => reason.count > 0,
  );
}
