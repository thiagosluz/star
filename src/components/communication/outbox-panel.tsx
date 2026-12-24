import Link from 'next/link';
import { AlertTriangle, Mail, MailCheck, MailX, Send } from 'lucide-react';

import { retryEmailAction } from '@/app/actions/communication-actions';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import {
  Badge,
  Card,
  EmptyState,
  SectionHeading,
  StatCard,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  TableWrapper,
  buttonClasses,
} from '@/components/ui';
import { emailDeliveryLabel,
  isLoggedOnly, maskEmailAddress } from '@/domain/communication/email-rules';
import { EMAIL_RETENTION_MAX_DAYS } from '@/domain/communication/email-retention-rules';
import { EMAIL_TEMPLATE_LABELS, type EmailTemplateKey } from '@/domain/communication/email-templates';
import { tenantPath } from '@/domain/tenancy/resolution';
import { listEmailMessages } from '@/lib/communication/email-service';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

const STATUS_TONES: Record<string, 'primary' | 'success' | 'danger' | 'neutral'> = {
  QUEUED: 'primary',
  SENT: 'success',
  FAILED: 'danger',
  SKIPPED: 'neutral',
};

const FILTERS = [
  { value: null, label: 'Todas' },
  { value: 'SENT', label: 'Enviados' },
  { value: 'QUEUED', label: 'Na fila' },
  { value: 'FAILED', label: 'Falhas' },
] as const;

/**
 * F183: a caixa trazia as 50 últimas numa tabela de cinco colunas espremida em 375 px
 * — cada assunto quebrava em uma palavra por linha, e a tela passava de 11 mil px.
 * Agora são 20 por página, e a tabela tem largura mínima: no celular ela rola de lado
 * em vez de virar uma coluna de palavras.
 */
const PAGE_SIZE = 20;

/** Aba 1 de Comunicação: métricas, filtros por situação e fila/outbox com reprocessamento. */
export async function OutboxPanel({
  tenantSlug,
  tenantId,
  status,
  driver,
  page = 1,
}: {
  tenantSlug: string;
  tenantId: string;
  status: string | null;
  driver: string;
  /** Página da lista, começando em 1 (`?pagina=`). */
  page?: number;
}) {
  const pagina = Number.isInteger(page) && page > 0 ? page : 1;
  const { rows, summary, total } = await listEmailMessages({
    tenantId,
    status,
    limit: PAGE_SIZE,
    offset: (pagina - 1) * PAGE_SIZE,
  });
  const basePath = tenantPath(tenantSlug, '/administracao/comunicacao');
  const pageCount = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    if (status) query.set('status', status);
    if (target > 1) query.set('pagina', String(target));
    const text = query.toString();
    return text ? `${basePath}?${text}` : basePath;
  };
  const totalCount = summary.sent + summary.queued + summary.failed;
  const filterCounts: Record<string, number> = {
    ALL: totalCount,
    SENT: summary.sent,
    QUEUED: summary.queued,
    FAILED: summary.failed,
  };

  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="communication-stats">
        <StatCard
          label="Enviadas"
          value={summary.sent - summary.logged}
          hint={
            summary.logged > 0
              ? `Mais ${summary.logged} só ${summary.logged === 1 ? 'registrada' : 'registradas'}, sem envio`
              : 'Entregues ao provedor'
          }
          icon={<MailCheck className="size-4" aria-hidden />}
          data-testid="communication-sent-count"
        />
        <StatCard
          label="Na fila"
          value={summary.queued}
          hint="Aguardando entrega"
          icon={<Send className="size-4" aria-hidden />}
        />
        <StatCard
          label="Falhas"
          value={summary.failed}
          hint={summary.failed > 0 ? 'Precisam de atenção' : 'Nenhuma falha registrada'}
          icon={<MailX className="size-4" aria-hidden />}
          tone={summary.failed > 0 ? 'warning' : 'primary'}
          data-testid="communication-failed-count"
        />
        <StatCard
          label="Total de envios"
          value={totalCount}
          hint="Convites, avisos, certificados e campanhas"
          icon={<Mail className="size-4" aria-hidden />}
        />
      </section>

      <section className="space-y-4" aria-labelledby="caixa-de-saida">
        <SectionHeading
          title="Mensagens"
          description="Histórico de todos os e-mails registrados pela plataforma em nome da instituição."
          actions={
            <nav className="flex flex-wrap gap-1.5" aria-label="Filtrar por situação">
              {FILTERS.map((filter) => {
                const active = status === filter.value;
                const href = filter.value ? `${basePath}?status=${filter.value}` : basePath;
                const count = filterCounts[filter.value ?? 'ALL'] ?? 0;

                return (
                  <Link
                    key={filter.label}
                    href={href}
                    aria-current={active ? 'true' : undefined}
                    data-testid={`communication-filter-${filter.value ?? 'all'}`}
                    className={buttonClasses({ variant: active ? 'primary' : 'outline', size: 'sm' })}
                  >
                    <span>
                      {filter.value === 'SENT' && summary.logged > 0 ? 'Enviados e registrados' : filter.label}
                    </span>
                    <span className="ml-1 opacity-80">({count})</span>
                  </Link>
                );
              })}
            </nav>
          }
        />

        {rows.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="Nenhuma mensagem"
            description="Quando a plataforma enviar um convite, um aviso de avaliação, uma conquista, um certificado ou uma campanha, o registro aparece aqui."
          />
        ) : (
          <Card className="overflow-hidden">
            <TableWrapper>
              <Table className="min-w-[44rem]">
                <THead>
                  <TR>
                    <TH>Mensagem</TH>
                    <TH>Destinatário</TH>
                    <TH>Situação</TH>
                    <TH>Quando</TH>
                    <TH>Ações</TH>
                  </TR>
                </THead>
                <TBody data-testid="communication-messages">
                  {rows.map((row) => (
                    <TR key={row.id} data-message-id={row.id} data-status={row.status}>
                      <TD>
                        <span className="block font-medium text-foreground">{row.subject}</span>
                        <span className="block text-xs text-muted-foreground">
                          {EMAIL_TEMPLATE_LABELS[row.template as EmailTemplateKey] ?? row.template}
                        </span>
                        {row.error ? (
                          <span className="mt-0.5 block text-xs font-medium text-destructive">
                            Motivo da falha: {row.error}
                          </span>
                        ) : null}
                        {row.contentPurgedAt ? (
                          <span
                            className="mt-0.5 block text-xs text-muted-foreground"
                            data-testid={`email-content-purged-${row.id}`}
                          >
                            Conteúdo apagado em{' '}
                            {row.contentPurgedAt.toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE })}
                          </span>
                        ) : null}
                      </TD>
                      <TD className="text-xs text-muted-foreground">{maskEmailAddress(row.to)}</TD>
                      <TD>
                        <Badge tone={isLoggedOnly(row.status, row.driver) ? 'neutral' : (STATUS_TONES[row.status] ?? 'neutral')} size="sm">
                          {emailDeliveryLabel(row.status, row.driver)}
                        </Badge>
                      </TD>
                      <TD className="text-xs text-muted-foreground">
                        {(row.sentAt ?? row.createdAt).toLocaleString('pt-BR', { timeZone: PLATFORM_TIME_ZONE,
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                        {row.attempts > 1 ? ` · ${row.attempts} tentativas` : ''}
                      </TD>
                      <TD>
                        {row.status === 'FAILED' && !row.contentPurgedAt ? (
                          <InlineActionForm
                            action={retryEmailAction}
                            submitLabel="Tentar de novo"
                            testId={`retry-email-${row.id}`}
                            quietSuccess
                          >
                            <input type="hidden" name="tenantSlug" value={tenantSlug} />
                            <input type="hidden" name="emailMessageId" value={row.id} />
                          </InlineActionForm>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrapper>
          </Card>
        )}

        {total > PAGE_SIZE ? (
          <nav
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
            aria-label="Páginas da caixa de saída"
            data-testid="communication-pagination"
          >
            <span>
              Mostrando {(pagina - 1) * PAGE_SIZE + 1}–{Math.min(pagina * PAGE_SIZE, total)} de {total}
            </span>
            <span className="flex gap-1.5">
              {pagina > 1 ? (
                <Link href={pageHref(pagina - 1)} className={buttonClasses({ variant: 'outline', size: 'sm' })}>
                  Anteriores
                </Link>
              ) : null}
              {pagina < pageCount ? (
                <Link
                  href={pageHref(pagina + 1)}
                  className={buttonClasses({ variant: 'outline', size: 'sm' })}
                  data-testid="communication-next-page"
                >
                  Mais antigas
                </Link>
              ) : null}
            </span>
          </nav>
        ) : null}
      </section>

      <details className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">
          Como funcionam a entrega, o reenvio e o prazo de guarda?
        </summary>
        <p className="mt-2 leading-relaxed">
          Cada mensagem entra na fila e é processada em segundo plano com até cinco tentativas e
          intervalo crescente. Falhas de configuração (como remetente não verificado) aparecem
          imediatamente em <strong className="font-medium text-foreground">Falhas</strong> com o
          motivo detalhado.
          {driver === 'log' ? (
            <>
              {' '}
              <AlertTriangle className="inline size-3.5 align-text-bottom text-warning-strong" aria-hidden />{' '}
              Neste ambiente o envio externo está desligado.
            </>
          ) : null}
        </p>
        <p className="mt-2 leading-relaxed">
          O conteúdo de cada e-mail fica guardado por até {EMAIL_RETENTION_MAX_DAYS} dias. Depois disso, o
          texto é apagado e o endereço fica escondido; o assunto, a situação e as datas continuam aqui.
        </p>
      </details>
    </>
  );
}
