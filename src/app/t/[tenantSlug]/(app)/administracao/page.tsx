import Link from 'next/link';
import {
  CalendarCog,
  FileBadge,
  HardDrive,
  History,
  Layers,
  ListChecks,
  Palette,
  Settings2,
  Ticket,
  Users,
} from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { can } from '@/domain/rbac/authorization';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminOverview } from '@/lib/admin/catalog-service';
import { listAuditLog } from '@/lib/admin/audit';
import {
  auditActionLabel,
  auditActionTone,
  auditEntityLabel,
  auditFieldLabel,
} from '@/domain/admin/audit-presentation-rules';
import { storageUsage } from '@/lib/storage/storage-quota';
import { formatBytes } from '@/domain/events/image-rules';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { storageUsageLabel } from '@/domain/platform/platform-rules';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  EmptyState,
  PageHeader,
  SectionHeading,
  StatCard,
} from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { tenantPageAdminNotice } from '@/domain/tenancy/tenant-page-editor';
import { getAdminTenantPage } from '@/lib/tenancy/tenant-public-page-view';

export const metadata = { title: 'Administração' };
export const dynamic = 'force-dynamic';

/**
 * Painel administrativo — porta de entrada (FASE 11A: identidade visual).
 *
 * Mostra os números da instituição e a TRILHA DE AUDITORIA. A trilha fica na tela
 * inicial de propósito: quem administra precisa ver, sem procurar, que toda
 * alteração fica registrada com autor e horário.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  O QUE ESTA TELA DEMONSTRA DO SISTEMA DE DESIGN
 * ─────────────────────────────────────────────────────────────────────────────
 *  É a tela-exemplo do padrão para qualquer módulo novo: `PageHeader` com trilha
 *  de navegação, indicadores com `StatCard`, áreas de gestão em grade de cartões,
 *  lista com `SectionHeading` e estado vazio com `EmptyState`. Nenhuma classe de
 *  cor ou tamanho de fonte é escrita aqui — tudo vem dos primitivos.
 *
 *  Os `data-testid` (`admin-stats`, `admin-areas`, `audit-log`, `stat-*`) foram
 *  preservados: os testes E2E das FASES 7 e 9 dependem deles, e mudar aparência
 *  não é motivo para mudar contrato de teste.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export default async function AdminHomePage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  /**
   * O principal vem da GUARDA (FASE 75 · fatia 4): ela já o resolveu para decidir
   * `tenant:member:invite`, e chamar `getRequestContext()` de novo aqui repetia a
   * leitura de vínculos e a transação do principal no MESMO render. O que a tela
   * usa é só o principal — que a guarda devolve pronto.
   */
  const { tenantId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.TENANT_MEMBER_INVITE,
    /**
     * "Administração" é a trilha de todas as telas do evento. Para quem organiza só um
     * evento, o degrau de cima é a lista dos eventos dele (FASE 199).
     */
    fallbackPath: '/administracao/eventos',
  });

  /** A página da instituição só é lida para quem pode editá-la — é a quem o aviso serve. */
  const podeEditarPagina = can(principal, PERMISSIONS.PAGE_MANAGE, { scope: 'TENANT' });

  const [overview, audit, storage, tenantPage] = await Promise.all([
    getAdminOverview(tenantId),
    listAuditLog(tenantId, { limit: 15 }),
    storageUsage(tenantId),
    podeEditarPagina ? getAdminTenantPage(tenantId) : Promise.resolve(null),
  ]);

  const avisoDaPagina = podeEditarPagina ? tenantPageAdminNotice(tenantPage?.publication ?? null) : null;

  const areas = [
    {
      href: '/administracao/eventos',
      label: 'Eventos, atividades e salas',
      description: 'Criar e editar eventos, programar atividades, salas e trilhas da chamada de trabalhos.',
      icon: CalendarCog,
      permission: PERMISSIONS.EVENT_UPDATE,
      metric: `${pluralPt(overview.events, 'evento', 'eventos')} · ${pluralPt(overview.activities, 'atividade', 'atividades')}`,
    },
    {
      href: '/administracao/cartas',
      label: 'Cartas colecionáveis',
      description: 'Catálogo com raridade, paleta, arte, gatilho e tiragem.',
      icon: Layers,
      permission: PERMISSIONS.CARD_TEMPLATE_MANAGE,
      metric: pluralPt(overview.cards, 'carta', 'cartas'),
    },
    {
      href: '/administracao/missoes',
      label: 'Missões',
      description: 'Metas que geram XP e cartas, com janela de validade e recompensa.',
      icon: ListChecks,
      permission: PERMISSIONS.TASK_MANAGE,
      metric: pluralPt(overview.missions, 'missão', 'missões'),
    },
    {
      href: '/administracao/certificados',
      label: 'Certificados',
      description: 'Acompanhar emissões, reprocessar falhas e revogar documentos.',
      icon: FileBadge,
      permission: PERMISSIONS.CERTIFICATE_ISSUE,
      metric: pluralPt(overview.certificates, 'certificado', 'certificados'),
    },
    {
      // FASE 40: sem esta linha, o editor visual só existia por endereço digitado —
      // funcionalidade entregue e não ALCANÇÁVEL é funcionalidade que não existe para
      // quem opera. A permissão é a mesma da tela de modelos (`event:manage`).
      href: '/administracao/certificados/modelos',
      label: 'Modelos padrão da instituição',
      description:
        'Arte de fundo, variáveis e posicionamento do documento padrão — o desenho do EVENTO fica dentro do evento.',
      icon: Palette,
      permission: PERMISSIONS.EVENT_MANAGE,
      metric: pluralPt(overview.certificateTemplates, 'modelo', 'modelos'),
    },
    {
      href: '/credenciamento',
      label: 'Credenciamento',
      description: 'Check-in por crachá (leitor de QR) e por busca, com registro de saída.',
      icon: Ticket,
      permission: PERMISSIONS.REGISTRATION_CHECKIN,
      metric: pluralPt(overview.attendees, 'presença registrada', 'presenças registradas'),
    },
    {
      // FASE 14: quem responde pela instituição e quem é público do evento. A tela
      // existe porque a inscrição pública (FASE 10) criou vínculo para participante
      // e a instituição passou a ver "membros" onde havia inscritos.
      //
      // A guarda é a da seção de administração (`tenant:member:invite`), e não
      // `tenant:read`: participante TEM `tenant:read` e não pode ler e-mails da
      // equipe (ver a nota na própria tela).
      href: '/administracao/equipe',
      label: 'Equipe e participantes',
      description: 'Membros da equipe com seus papéis, público dos eventos e uso da quota do plano.',
      icon: Users,
      permission: PERMISSIONS.TENANT_MEMBER_INVITE,
      metric: `${pluralPt(overview.members, 'membro', 'membros')} · ${pluralPt(overview.participants, 'participante', 'participantes')}`,
    },
    {
      href: '/administracao/auditoria',
      label: 'Trilha de auditoria',
      description: 'Histórico completo com filtros, detalhes Antes → Depois e exportação em CSV.',
      icon: History,
      permission: PERMISSIONS.TENANT_AUDIT_READ,
      metric: 'Auditoria e LGPD',
    },
  ].filter((area) => can(principal, area.permission, { scope: 'TENANT' }));

  return (
    <main className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        title="Administração"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        description="Toda alteração feita aqui é registrada na trilha de auditoria com autor e horário."
        breadcrumbs={[{ label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') }, { label: 'Administração' }]}
      />

      {avisoDaPagina ? (
        <Alert tone="warning" title={avisoDaPagina.title} data-testid="admin-tenant-page-notice">
          {avisoDaPagina.detail}{' '}
          <Link
            href={tenantPath(tenantSlug, '/administracao/pagina')}
            className="font-medium underline underline-offset-4"
          >
            Montar a página
          </Link>
        </Alert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="admin-stats">
        <StatCard
          label="Eventos publicados"
          value={overview.publishedEvents}
          data-testid="stat-Eventos publicados"
          icon={<CalendarCog className="size-4" aria-hidden />}
          tone="primary"
        />
        <StatCard
          label="Inscrições confirmadas"
          value={overview.registrations}
          data-testid="stat-Inscrições confirmadas"
        />
        <StatCard
          label="Presenças"
          value={overview.attendees}
          data-testid="stat-Presenças"
          tone="success"
        />
        <StatCard
          label="Submissões"
          value={overview.submissions}
          data-testid="stat-Submissões"
        />
      </section>

      <section className="space-y-4" aria-labelledby="armazenamento">
        <SectionHeading
          title="Armazenamento"
          description="Tudo o que a plataforma guarda para a instituição — e o teto do plano."
        />

        {storage.usage.state === 'EXCEEDED' || storage.usage.state === 'AT_LIMIT' ? (
          <Alert tone="warning" title="Sem espaço no plano" data-testid="storage-quota-alert">
            A instituição ocupa <strong className="font-medium">{formatBytes(storage.totalBytes)}</strong>{' '}
            e o plano permite {formatBytes(storage.maxBytes ?? 0)}. A partir daqui,{' '}
            <strong className="font-medium">novos envios são recusados</strong> (PDF de submissão,
            imagens da página e materiais de palestrante) — os arquivos e certificados que já existem
            continuam disponíveis. Libere espaço excluindo imagens do acervo ou peça o aumento da
            quota à plataforma.
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="storage-stats">
          <StatCard
            label="Armazenamento usado"
            value={formatBytes(storage.totalBytes)}
            hint={storageUsageLabel(storage.usage)}
            icon={<HardDrive className="size-4" aria-hidden />}
            tone={storage.usage.state === 'EXCEEDED' || storage.usage.state === 'AT_LIMIT' ? 'warning' : 'primary'}
            data-testid="storage-total"
          />
          <StatCard
            label="Submissões"
            value={formatBytes(storage.submissionBytes)}
            hint="PDFs enviados por autores"
            data-testid="storage-submissions"
          />
          <StatCard
            label="Acervo de mídia"
            value={formatBytes(storage.mediaBytes)}
            hint="Capas, logotipos e galeria"
            data-testid="storage-media"
          />
          <StatCard
            label="Certificados e materiais"
            value={formatBytes(
              storage.certificateBytes + storage.speakerMaterialBytes + storage.certificateTemplateBytes,
            )}
            hint="Documentos gerados, arte dos modelos e apoio dos palestrantes"
            data-testid="storage-generated"
          />
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="areas">
        <SectionHeading
          title="Áreas de gestão"
          description="O que existe na instituição hoje, com os atalhos para cada módulo."
        />

        {areas.length === 0 ? (
          <EmptyState
            icon={Settings2}
            title="Nenhuma área disponível para o seu perfil"
            description="Seu papel atual não inclui gestão. Fale com a organização se isso não estiver correto."
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2" data-testid="admin-areas">
            {areas.map((area) => (
              <li key={area.href}>
                <Link href={tenantPath(tenantSlug, area.href)} className="block h-full">
                  <Card className="h-full transition-colors hover:border-primary/50">
                    <CardContent className="flex gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-brand">
                        <area.icon className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0 space-y-1">
                        <span className="block text-sm font-medium text-foreground">{area.label}</span>
                        <span className="block text-xs text-muted-foreground">{area.description}</span>
                        <span className="label-caps block pt-1">{area.metric}</span>
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="trilha">
        <SectionHeading
          title="Trilha de auditoria"
          description="Resumo das últimas alterações registradas nesta instituição."
          actions={
            can(principal, PERMISSIONS.TENANT_AUDIT_READ, { scope: 'TENANT' }) ? (
              <Link
                href={tenantPath(tenantSlug, '/administracao/auditoria')}
                data-testid="admin-audit-full-link"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted"
              >
                Ver auditoria completa →
              </Link>
            ) : undefined
          }
        />

        {audit.length === 0 ? (
          <EmptyState
            icon={History}
            title="Nenhuma alteração registrada ainda"
            description="Assim que alguém criar ou editar um evento, a entrada aparece aqui com autor e horário."
          />
        ) : (
          <Card className="overflow-hidden">
            <ul className="divide-y divide-border" data-testid="audit-log">
              {audit.slice(0, 5).map((entry) => {
                const fields = Object.keys(entry.changes);

                return (
                  <li key={entry.id} className="space-y-1 px-5 py-4">
                    <p className="flex flex-wrap items-baseline gap-2 text-sm">
                      <Badge tone={auditActionTone(entry.action)} size="sm">
                        {auditActionLabel(entry.action)}
                      </Badge>
                      <span className="font-medium text-foreground">
                        {auditEntityLabel(entry.entityType)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {entry.actorName ?? 'Sistema'} · {formatDateTimePtBr(entry.createdAt)}
                      </span>
                    </p>
                    {fields.length > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Campos: {fields.map(auditFieldLabel).join(', ')}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </section>
    </main>
  );
}
