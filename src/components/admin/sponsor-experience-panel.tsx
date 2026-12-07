import { Check, ChevronRight, Circle, Plus, QrCode, ShieldCheck, Users } from 'lucide-react';

import { AdminForm, Field } from '@/components/admin/admin-form';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import { SponsorQrCreateForm } from '@/components/admin/sponsor-qr-create-form';
import { SponsorQrShare } from '@/components/sponsors/sponsor-qr-share';
import { ExportPanel } from '@/components/exports/export-panel';
import { AppLink, Button, Select } from '@/components/ui';
import { Disclosure } from '@/components/ui/disclosure';
import type { ExportRecordView } from '@/lib/exports/export-service';
import type { SponsorQrSheet } from '@/lib/sponsors/sponsor-qr-sheet';
import type {
  SponsorQrPanelRow,
  SponsorPortalLead,
  SponsorTeamRow,
} from '@/lib/sponsors/sponsor-portal-service';
import { saveSponsorQrWithConfirmationAction } from '@/app/actions/sponsor-qr-actions';
import {
  deleteSponsorQrAction,
  grantSponsorAccessAction,
  removeSponsorUserAction,
  setSponsorQrActiveAction,
} from '@/app/actions/sponsor-portal-actions';
import { concordarPt } from '@/domain/shared/text-rules';
import { sponsorStandStatus, sponsorStandSummary } from '@/domain/events/sponsor-experience-rules';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PAINEL DA EXPERIÊNCIA DO PATROCINADOR (FASE 42 · evoluído na FASE 125)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function SponsorExperiencePanel({
  tenantSlug,
  eventId,
  sponsors,
  selectedSponsorId = null,
  clearFilterHref,
  qrRows,
  qrSheets,
  teamRows,
  leads,
  eventOptions,
  cardOptions,
  recentExports,
  createdExport,
  returnTo,
  exportError,
  confirmarQr,
}: {
  tenantSlug: string;
  eventId: string;
  sponsors: { id: string; name: string; contactEmail?: string | null }[];
  selectedSponsorId?: string | null;
  clearFilterHref?: string;
  qrRows: SponsorQrPanelRow[];
  /** A imagem de cada QR (gerada no servidor), por id — ver `sponsor-qr-sheet`. */
  qrSheets: Record<string, SponsorQrSheet>;
  teamRows: (SponsorTeamRow & { sponsorId: string })[];
  leads: (SponsorPortalLead & { sponsorId: string })[];
  eventOptions: { value: string; label: string }[];
  cardOptions: { value: string; label: string }[];
  recentExports: ExportRecordView[];
  createdExport: ExportRecordView | null;
  returnTo: string;
  exportError: string | null;
  confirmarQr: string | null;
}) {
  if (sponsors.length === 0) {
    return (
      <section
        className="rounded-xl border border-border bg-card p-6 text-center shadow-sm"
        data-testid="sponsor-experience-empty"
      >
        <QrCode className="mx-auto size-8 text-muted-foreground" aria-hidden />
        <p className="mt-2 text-sm font-medium">Nenhum patrocinador cadastrado neste evento</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Cadastre um patrocinador primeiro para gerar QRs de estande, liberar acesso B2B e acompanhar leads.
        </p>
      </section>
    );
  }

  const activeFilterSponsor = selectedSponsorId
    ? sponsors.find((sponsor) => sponsor.id === selectedSponsorId) ?? null
    : null;
  const visibleSponsors = activeFilterSponsor ? [activeFilterSponsor] : sponsors;

  const qrDe = (sponsorId: string) => qrRows.filter((row) => row.sponsorId === sponsorId);
  const equipeDe = (sponsorId: string) => teamRows.filter((row) => row.sponsorId === sponsorId);
  const contatosDe = (sponsorId: string) => leads.filter((row) => row.sponsorId === sponsorId);
  const statusDe = (sponsorId: string) => {
    const equipe = equipeDe(sponsorId);
    return sponsorStandStatus({
      activeQrCount: qrDe(sponsorId).filter((qr) => qr.isActive).length,
      activeAccessCount: equipe.filter((line) => line.status === 'ACTIVE').length,
      pendingInviteCount: equipe.filter((line) => line.status === 'INVITED').length,
      contactCount: contatosDe(sponsorId).length,
    });
  };
  const summary = sponsorStandSummary(sponsors.map((sponsor) => statusDe(sponsor.id)));
  /** Com um patrocinador só (ou filtrado), não há lista para varrer: o cartão já abre. */
  const openByDefault = visibleSponsors.length === 1;

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-sm"
      data-testid="sponsor-experience"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <QrCode className="size-4" aria-hidden />
            Estandes e contatos dos patrocinadores
          </h2>
          <p className="text-sm text-muted-foreground" data-testid="sponsor-experience-summary">
            {summary}
          </p>
        </div>

        {sponsors.length > 1 ? (
          <form method="get" className="flex items-end gap-2" data-testid="sponsor-experience-picker">
            <input type="hidden" name="aba" value="estandes" />
            <label className="space-y-1 text-xs font-medium text-muted-foreground">
              <span className="block">Patrocinador</span>
              <Select name="patrocinador" defaultValue={selectedSponsorId ?? ''} className="h-9 text-sm">
                <option value="">Todos</option>
                {sponsors.map((sponsor) => (
                  <option key={sponsor.id} value={sponsor.id}>
                    {sponsor.name}
                  </option>
                ))}
              </Select>
            </label>
            <Button type="submit" variant="outline" size="sm">
              Ver
            </Button>
          </form>
        ) : null}
      </div>

      {activeFilterSponsor ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-low px-3 py-2 text-xs"
          data-testid="sponsor-experience-filter-banner"
        >
          <span>
            Mostrando só <strong>{activeFilterSponsor.name}</strong>
          </span>
          <AppLink
            href={clearFilterHref ?? returnTo}
            className="font-medium underline underline-offset-4"
            data-testid="sponsor-experience-clear-filter"
          >
            Ver todos os patrocinadores ({sponsors.length})
          </AppLink>
        </div>
      ) : null}

      <ul className="space-y-2">
        {visibleSponsors.map((sponsor) => {
          const qrCodes = qrDe(sponsor.id);
          const equipe = equipeDe(sponsor.id);
          const contatos = contatosDe(sponsor.id);
          const status = statusDe(sponsor.id);
          const exportsDoPatrocinador = recentExports.filter((record) => record.sponsorId === sponsor.id);
          const totalVisits = qrCodes.reduce((total, qr) => total + qr.visits, 0);
          const creatingQr = confirmarQr === sponsor.id;

          return (
            <li key={sponsor.id}>
              <Disclosure
                className="group rounded-lg border border-border"
                initialOpen={openByDefault || creatingQr}
                testId={`sponsor-stand-${sponsor.id}`}
                dataAttributes={{ 'data-next': status.next }}
                summaryClassName="flex flex-wrap items-center justify-between gap-3 p-4"
                summary={
                  <>
                  <div className="min-w-0 space-y-1">
                    <h3 className="flex items-center gap-2 text-base font-semibold" data-testid={`sponsor-experience-${sponsor.id}`}>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition group-open:rotate-90" aria-hidden />
                      {sponsor.name}
                    </h3>
                    <p
                      className={`pl-6 text-xs ${status.ready ? 'text-muted-foreground' : 'font-medium text-foreground'}`}
                      data-testid={`sponsor-stand-next-${sponsor.id}`}
                    >
                      {status.nextLabel}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pl-6 sm:pl-0">
                    <StepChip done={status.qrDone} label={concordarPt(`${qrCodes.length} QR`)} />
                    <StepChip
                      done={status.accessDone}
                      label={
                        equipe.length === 0
                          ? 'sem acesso'
                          : concordarPt(`${equipe.length} com acesso`)
                      }
                    />
                    <StepChip
                      done={status.contactsDone}
                      label={concordarPt(`${totalVisits} visita(s) · ${contatos.length} contato(s)`)}
                    />
                  </div>
                  </>
                }
              >
                <div className="space-y-5 border-t border-border p-4">
                  {/* ── 1. QR do estande ─────────────────────────────────────── */}
                  <div className="space-y-2">
                    <SectionTitle icon={QrCode} title="QR do estande" />
                    {qrCodes.length > 0 ? (
                      <ul className="space-y-2" data-testid={`sponsor-qr-${sponsor.id}`}>
                        {qrCodes.map((qr) => (
                          <li key={qr.id} className="space-y-3 rounded-md border border-border p-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 space-y-0.5">
                                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                                  {qr.label}
                                  {!qr.isActive ? (
                                    <span className="text-xs font-normal text-muted-foreground">desativado</span>
                                  ) : null}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {qr.formattedCode} · {qr.xpAmount > 0 ? `${qr.xpAmount} XP` : 'sem XP'}
                                  {qr.cardName ? ` · carta "${qr.cardName}"` : ''} ·{' '}
                                  {concordarPt(`${qr.consentDays} dia(s) de autorização`)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {concordarPt(`${qr.visits} visita(s) · ${qr.leads} contato(s)`)}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <InlineActionForm
                                  action={setSponsorQrActiveAction}
                                  submitLabel={qr.isActive ? 'Desativar' : 'Reativar'}
                                  testId={`qr-toggle-${qr.id}`}
                                >
                                  <input type="hidden" name="tenantSlug" value={tenantSlug} />
                                  <input type="hidden" name="eventId" value={eventId} />
                                  <input type="hidden" name="qrId" value={qr.id} />
                                  <input type="hidden" name="isActive" value={qr.isActive ? 'false' : 'true'} />
                                </InlineActionForm>

                                <InlineActionForm
                                  action={deleteSponsorQrAction}
                                  submitLabel="Excluir"
                                  variant="destructive"
                                  testId={`qr-delete-${qr.id}`}
                                  confirm={{
                                    title: `Excluir o QR “${qr.label}”?`,
                                    description:
                                      'As leituras deste QR saem junto, e com elas as autorizações dadas por ele. Para apenas parar de creditar, use "Desativar".',
                                    confirmLabel: 'Excluir QR',
                                  }}
                                >
                                  <input type="hidden" name="tenantSlug" value={tenantSlug} />
                                  <input type="hidden" name="eventId" value={eventId} />
                                  <input type="hidden" name="qrId" value={qr.id} />
                                </InlineActionForm>
                              </div>
                            </div>

                            {qrSheets[qr.id] ? (
                              <SponsorQrShare
                                tenantSlug={tenantSlug}
                                qrId={qr.id}
                                label={qr.label}
                                isActive={qr.isActive}
                                sheet={qrSheets[qr.id]!}
                              />
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <ActionDisclosure
                      label={qrCodes.length > 0 ? 'Criar outro QR' : 'Criar QR do estande'}
                      primary={status.next === 'CREATE_QR'}
                      open={creatingQr || (openByDefault && status.next === 'CREATE_QR')}
                      testId={`sponsor-qr-create-${sponsor.id}`}
                    >
                      <p className="mb-3 text-xs text-muted-foreground">
                        Cada QR vale <strong>um crédito por pessoa</strong>: ler de novo não soma XP. O contato
                        só chega ao patrocinador se a pessoa autorizar na leitura.
                      </p>
                      <SponsorQrCreateForm
                        action={saveSponsorQrWithConfirmationAction}
                        tenantSlug={tenantSlug}
                        eventId={eventId}
                        sponsorId={sponsor.id}
                        cardOptions={cardOptions}
                        returnTo={returnTo}
                        confirmedByNavigation={creatingQr}
                        eventLabel={eventOptions[0]?.label ?? 'o desta tela'}
                      />
                    </ActionDisclosure>
                  </div>

                  {/* ── 2. Acesso do patrocinador ─────────────────────────────── */}
                  <div className="space-y-2">
                    <SectionTitle icon={Users} title="Quem acessa a área do patrocinador" />

                    {equipe.length > 0 ? (
                      <ul className="space-y-2" data-testid={`sponsor-team-${sponsor.id}`}>
                        {equipe.map((line) => (
                          <li
                            key={line.linkId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2 text-xs"
                          >
                            <span>
                              {line.name ?? line.email}
                              <span className="text-muted-foreground">
                                {' '}
                                · {line.status === 'ACTIVE' ? 'ativo' : 'convite pendente'}
                              </span>
                            </span>
                            <InlineActionForm
                              action={removeSponsorUserAction}
                              submitLabel="Remover acesso"
                              variant="destructive"
                              testId={`sponsor-unlink-${line.linkId}`}
                            >
                              <input type="hidden" name="tenantSlug" value={tenantSlug} />
                              <input type="hidden" name="eventId" value={eventId} />
                              <input type="hidden" name="linkId" value={line.linkId} />
                            </InlineActionForm>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <ActionDisclosure
                      label={equipe.length > 0 ? 'Dar acesso a outra pessoa' : 'Dar acesso ao patrocinador'}
                      primary={status.next === 'GRANT_ACCESS'}
                      open={openByDefault && status.next === 'GRANT_ACCESS'}
                      testId={`sponsor-access-toggle-${sponsor.id}`}
                    >
                      <AdminForm
                        action={grantSponsorAccessAction}
                        submitLabel="Dar acesso"
                        testId={`sponsor-access-${sponsor.id}`}
                        compact
                      >
                        <input type="hidden" name="tenantSlug" value={tenantSlug} />
                        <input type="hidden" name="eventId" value={eventId} />
                        <input type="hidden" name="sponsorId" value={sponsor.id} />
                        <Field
                          label="E-mail de quem vai acessar"
                          name="email"
                          type="email"
                          required
                          defaultValue={equipe.length === 0 ? sponsor.contactEmail ?? undefined : undefined}
                          hint="Se a pessoa já tem conta na instituição, o acesso vale na hora. Se não tem, geramos um convite que só essa conta de e-mail aceita. Quem entra vê a cota, o contrato e os contatos autorizados — nada além."
                        />
                      </AdminForm>
                    </ActionDisclosure>
                  </div>

                  {/* ── 3. Contatos autorizados ───────────────────────────────── */}
                  <div className="space-y-2">
                    <SectionTitle icon={ShieldCheck} title={concordarPt(`Contatos autorizados (${contatos.length})`)} />

                    {contatos.length === 0 ? (
                      <p className="text-xs text-muted-foreground" data-testid={`sponsor-leads-empty-${sponsor.id}`}>
                        Os contatos aparecem aqui quando alguém autorizar no estande. Visitas sem autorização não
                        aparecem.
                      </p>
                    ) : (
                      <div className="relative overflow-x-auto">
                        <table className="w-full min-w-[520px] text-xs">
                          <thead className="text-left text-muted-foreground">
                            <tr>
                              <th className="p-1">Nome</th>
                              <th className="p-1">E-mail</th>
                              <th className="p-1">QR</th>
                              <th className="p-1">Vale até</th>
                            </tr>
                          </thead>
                          <tbody>
                            {contatos.map((contato) => (
                              <tr key={contato.scanId} className="border-t border-border">
                                <td className="p-1">{contato.sharedName}</td>
                                <td className="p-1">{contato.sharedEmail}</td>
                                <td className="p-1 text-muted-foreground">{contato.qrLabel}</td>
                                <td className="p-1 text-muted-foreground">
                                  {contato.expiresAt ? contato.expiresAt.toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE }) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/*
                      Exportar sem contato gera um arquivo vazio com marca-d'água — a
                      caixa só aparece quando há o que exportar, ou quando já houve
                      exportação (o link de 24 h dela continua valendo).
                    */}
                    {contatos.length > 0 || exportsDoPatrocinador.length > 0 ? (
                      <ExportPanel
                        tenantSlug={tenantSlug}
                        kinds={['SPONSOR_CONTACTS_CSV']}
                        returnTo={returnTo}
                        sponsorId={sponsor.id}
                        created={createdExport}
                        recent={exportsDoPatrocinador}
                        title="Exportar contatos (CSV)"
                        testId={`sponsor-leads-csv-${sponsor.id}`}
                        error={exportError}
                      />
                    ) : null}
                  </div>
                </div>
              </Disclosure>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Um passo do estande: ✓ feito, ○ por fazer — a cor não é o único sinal. */
function StepChip({ done, label }: { done: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
        done ? 'border-success/40 text-foreground' : 'border-border text-muted-foreground'
      }`}
      data-done={done}
    >
      {done ? <Check className="size-3 text-success-strong" aria-hidden /> : <Circle className="size-3" aria-hidden />}
      <span className="sr-only">{done ? 'Feito: ' : 'Por fazer: '}</span>
      {label}
    </span>
  );
}

function SectionTitle({ icon: Icon, title }: { icon: typeof QrCode; title: string }) {
  return (
    <h4 className="flex items-center gap-2 text-sm font-medium text-foreground">
      <Icon className="size-4 text-muted-foreground" aria-hidden />
      {title}
    </h4>
  );
}

/**
 * Ação que abre um formulário: parece BOTÃO (ícone "+", borda de botão), e não um
 * campo com triângulo. O passo seguinte do patrocinador vem em destaque (`primary`);
 * os outros ficam discretos. Continua sendo `<details>`: funciona sem JavaScript.
 */
function ActionDisclosure({
  label,
  primary,
  open,
  testId,
  children,
}: {
  label: string;
  primary: boolean;
  open: boolean;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <Disclosure
      className="group/action"
      initialOpen={open}
      testId={testId}
      summaryClassName={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
        primary
          ? 'bg-primary text-primary-foreground hover:bg-primary/90'
          : 'border border-border bg-background hover:bg-accent'
      }`}
      summary={
        <>
          <Plus className="size-4 transition group-open/action:rotate-45" aria-hidden />
          {label}
        </>
      }
    >
      <div className="mt-3 rounded-md border border-border p-3">{children}</div>
    </Disclosure>
  );
}
