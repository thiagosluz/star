import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertTriangle, CalendarRange, CheckCircle2, Clock, QrCode, Users } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import {
  ACTIVITY_DESCRIPTION_MAX,
  ACTIVITY_STATUS_CHOICES,
  ACTIVITY_TYPE_OPTIONS,
  activityLiveStatus,
  activityStatusForForm,
  activityStatusLabel,
  activityTypeLabel,
} from '@/domain/events/activity-rules';
import { roomCapacityLabel } from '@/domain/events/event-rules';
import {
  formatWorkloadHoursInput,
  formatWorkloadHuman,
  groupActivitiesByDay,
  summarizeSchedule,
} from '@/domain/events/schedule-ux-rules';
import { formatTimePtBr } from '@/domain/shared/date-format';
import { concordarPt, pluralPt } from '@/domain/shared/text-rules';
import {
  activitySeatsLabel,
  openActivityOverflowsRoom,
  toLocalInput,
} from '@/lib/events/activity-presentation';
import { deleteActivityAction, saveActivityAction } from '@/app/actions/admin-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { AdminForm, CheckboxField, Field, SelectField, TextareaField } from '@/components/admin/admin-form';
import { onlineRoomFieldVisibility } from '@/domain/events/event-form-defaults';
import { EVENT_MODALITY_OPTIONS } from '@/domain/events/event-modality-rules';
import { ConfirmationFields } from '@/components/admin/confirmation-fields';
import { InlineActionForm } from '@/components/admin/inline-action-form';

/**
 * A lista `MODALITY` que morava AQUI virou a fonte única do domínio (FASE 69):
 * `EVENT_MODALITY_OPTIONS` (`src/domain/events/event-modality-rules.ts`). A mesma lista
 * estava nas três telas de administração — e a ATIVIDADE e o EVENTO compartilham o enum
 * `EventModality` do schema, então as duas telas nunca deveriam ter tido cópias.
 */

/**
 * A dica do campo do endereço NA ATIVIDADE.
 *
 * É diferente da do evento de propósito, e as duas estão certas: no evento, o
 * endereço é mostrado a quem tem inscrição NO EVENTO; aqui, a quem tem lugar NAQUELA
 * atividade (o minicurso fechado exige a inscrição dele; a palestra aberta recebe
 * quem se inscreveu no evento). Uma frase só para os dois mentiria num dos dois.
 */
const DICA_SALA_ONLINE_DA_ATIVIDADE =
  'Só http:// ou https://. Mostrado apenas a quem tem lugar nesta atividade (ou à equipe).';

export const metadata = { title: 'Programação' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PROGRAMAÇÃO — AS ATIVIDADES DO EVENTO (FASE 55, fatia 4)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO VIROU PÁGINA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Era a ÚLTIMA sanfona da raiz do evento — e a maior: cada atividade tem o seu
 *  próprio painel de edição (horário, sala, vagas, confirmação de vaga por item,
 *  carga horária que conta presença e certificado). Com ela fora, a raiz fica sendo
 *  o que sempre deveria ter sido: **prontidão + mapa**.
 *
 *  O que NÃO mudou de lugar, de propósito: as telas que ORQUESTRAM a atividade —
 *  inscrições, fila de confirmações, presenças, certificados — continuam nas suas
 *  rotas. Aqui se CADASTRA a atividade; quem participa dela se inscreve, e quem a
 *  aprovou (chamada) decide convite e palestrante em `/chamadas` e no comitê.
 *
 *  O `data-testid="activities-section"` foi preservado (ADR-302) — é por ele que os
 *  specs de credenciamento, confirmação de vaga, rubricas e palestrantes navegam.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function EventSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams?: Promise<{ criada?: string; incluidas?: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;
  const resolvedSearchParams = (await searchParams) ?? {};
  const createdActivity = resolvedSearchParams.criada === '1';
  const rawAutoEnrolled = Number(resolvedSearchParams.incluidas ?? '0');
  const autoEnrolledCount = Number.isInteger(rawAutoEnrolled) && rawAutoEnrolled > 0 ? rawAutoEnrolled : 0;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_UPDATE,
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  /**
   * A sala vazia é uma ESCOLHA, não um campo em branco: atividade sem sala é
   * permitida (o sistema não sabe onde ela acontece, e não inventa).
   */
  const roomOptions = [
    { value: '', label: 'Sem sala definida' },
    ...event.rooms.map((room) => ({
      value: room.id,
      label: `${room.name} (${roomCapacityLabel(room.capacity)})`,
    })),
  ];

  const scheduleSummary = summarizeSchedule(event.activities);
  const scheduleDays = groupActivitiesByDay(event.activities, event.timezone);
  /** A situação mostrada é a de AGORA (ADR-649): um relógio só para a lista inteira. */
  const agora = new Date();
  const totalPendingConfirmations = event.activities.reduce(
    (sum, item) => sum + item.pendingConfirmations,
    0,
  );
  const plural = (n: number, singular: string, pluralForm: string) =>
    `${n} ${n === 1 ? singular : pluralForm}`;

  return (
    <main className="page-tabela space-y-6" data-testid="event-schedule-page">
      <PageHeader
        title="Programação"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<CalendarRange className="size-6 text-primary" aria-hidden />}
        description="Gerencie horários, salas, vagas, inscritos e listas de presença de cada atividade."
        actions={
          <Link
            href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/programacao/nova`)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            data-testid="btn-nova-atividade"
          >
            Nova atividade
          </Link>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          { label: 'Programação' },
        ]}
      />

      <section data-testid="activities-section" className="space-y-5">
        {createdActivity ? (
          <div
            role="status"
            data-testid="activity-created-notice"
            className="flex items-center gap-2 rounded-lg border border-success/40 bg-success-soft px-4 py-3 text-sm font-medium text-success-strong"
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            <span>
              Atividade criada.
              {autoEnrolledCount > 0
                ? concordarPt(` ${autoEnrolledCount} inscrição(ões) do evento incluída(s) automaticamente.`)
                : ''}
            </span>
          </div>
        ) : null}
        {event.activities.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="schedule-summary">
            <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium text-muted-foreground">Atividades</p>
              <p className="mt-1 text-lg font-semibold text-foreground">
                {plural(scheduleSummary.totalActivities, 'atividade', 'atividades')}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                em {plural(scheduleDays.length, 'dia de grade', 'dias de grade')}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium text-muted-foreground">Carga programada</p>
              <p className="mt-1 text-lg font-semibold text-foreground">
                {scheduleSummary.totalWorkloadLabel}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {scheduleSummary.totalMinutes} min acumulados
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium text-muted-foreground">Confirmações pendentes</p>
              <p
                className={`mt-1 text-lg font-semibold ${
                  totalPendingConfirmations > 0 ? 'text-warning-strong' : 'text-foreground'
                }`}
              >
                {totalPendingConfirmations}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {totalPendingConfirmations > 0 ? (
                  <Link
                    href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/confirmacoes`)}
                    className="font-medium text-primary hover:underline underline-offset-4"
                  >
                    Abrir fila de confirmações →
                  </Link>
                ) : (
                  'Nenhuma vaga aguardando'
                )}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium text-muted-foreground">Alocação de salas</p>
              <p
                className={`mt-1 text-lg font-semibold ${
                  scheduleSummary.withoutRoomCount > 0 ? 'text-warning-strong' : 'text-success-strong'
                }`}
              >
                {scheduleSummary.withoutRoomCount > 0
                  ? `${scheduleSummary.withoutRoomCount} sem sala`
                  : 'Todas alocadas'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Conflitos de horário são bloqueados
              </p>
            </div>
          </div>
        ) : null}

        <div className="space-y-5">
          {event.activities.length > 0 ? (
            <div className="space-y-5" data-testid="activity-list">
              {scheduleDays.map((day) => (
                <div key={day.dateKey} className="space-y-2" data-testid={`schedule-day-${day.dateKey}`}>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {day.label} ({day.items.length})
                  </h2>
                  <ul className="divide-y divide-border rounded-xl border border-border bg-card shadow-sm">
                    {day.items.map((activity) => (
                      <li key={activity.id} className="space-y-3 p-4 text-sm" data-testid={`activity-row-${activity.id}`}>
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1.5">
                              <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                                <span>{activity.title}</span>
                                <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                  {activityStatusLabel(
                                    activityLiveStatus({
                                      status: activity.status,
                                      startsAt: activity.startsAt,
                                      endsAt: activity.endsAt,
                                      capacity: activity.capacity,
                                      confirmedCount: activity.confirmedCount,
                                      now: agora,
                                    }),
                                  )}
                                </span>
                                {!activity.requiresRegistration ? (
                                  <span
                                    className="rounded-full border border-secondary/50 bg-secondary/10 px-2 py-0.5 text-xs font-medium text-secondary-strong"
                                    data-testid={`activity-open-${activity.id}`}
                                  >
                                    Aberta a todos os inscritos
                                  </span>
                                ) : null}
                                {activity.pendingConfirmations > 0 ? (
                                  <span
                                    className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-strong"
                                    data-testid={`activity-pending-badge-${activity.id}`}
                                  >
                                    <Clock className="size-3" aria-hidden />
                                    {plural(activity.pendingConfirmations, 'aguardando confirmação', 'aguardando confirmação')}
                                  </span>
                                ) : null}
                              </p>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <span className="rounded-md bg-primary/10 px-2 py-0.5 font-mono font-medium text-primary">
                                  {formatTimePtBr(activity.startsAt, event.timezone)}–{formatTimePtBr(activity.endsAt, event.timezone)}
                                </span>
                                <span className="font-medium text-foreground">
                                  {activityTypeLabel(activity.type)}
                                </span>
                                <span>·</span>
                                <span>
                                  {formatWorkloadHuman(activity.workloadMinutes)}
                                </span>
                                <span>·</span>
                                <span>{activity.roomName ?? 'Sem sala'}</span>
                                <span>·</span>
                                <span>
                                  {activity.requiresRegistration
                                    ? activitySeatsLabel(activity)
                                    : 'Sem controle de vagas'}
                                  {activity.waitlistEnabled && activity.requiresRegistration ? ' · lista de espera' : ''}
                                </span>
                                {activity.confirmationPolicy === 'REQUIRED' ? (
                                  <>
                                    <span>·</span>
                                    <span>
                                      Confirmação em {plural(activity.confirmationWindowDays ?? 0, 'dia', 'dias')}
                                    </span>
                                  </>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={tenantPath(
                                  tenantSlug,
                                  `/administracao/eventos/${eventId}/programacao/${activity.id}/inscritos`,
                                )}
                                data-testid={`activity-roster-link-${activity.id}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary transition hover:bg-primary/10"
                              >
                                <Users className="size-3.5" aria-hidden />
                                {activity.requiresRegistration
                                  ? `Inscritos (${activity.registrationCount})`
                                  : 'Inscritos e presença'}
                              </Link>

                              {activity.checkInEnabled ? (
                                <Link
                                  href={tenantPath(tenantSlug, `/credenciamento?evento=${eventId}`)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
                                >
                                  <QrCode className="size-3.5 text-muted-foreground" aria-hidden />
                                  Credenciamento
                                </Link>
                              ) : null}
                            </div>
                          </div>

                          {openActivityOverflowsRoom(activity, event.registrationCount) ? (
                            <p
                              className="flex items-start gap-1.5 rounded-lg border border-warning/40 bg-warning-soft/50 px-3 py-2 text-xs text-warning-strong"
                              data-testid={`activity-room-overflow-${activity.id}`}
                            >
                              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                              <span>
                                A sala comporta {activity.roomCapacity} lugares e o evento já tem{' '}
                                {plural(event.registrationCount, 'inscrito', 'inscritos')}: esta atividade é aberta a todos os inscritos, então
                                o público não cabe no espaço. Considere uma sala maior ou uma atividade com inscrição própria
                                e vagas limitadas.
                              </span>
                            </p>
                          ) : null}
                        </div>

                  <div className="flex flex-wrap items-start gap-3">
                    {/* ── Editar: os mesmos campos da criação, preenchidos ─────── */}
                    <details className="min-w-0 flex-1 rounded-lg border border-border bg-background/60 p-2.5">
                      <summary
                        className="cursor-pointer text-xs font-medium text-foreground"
                        data-testid={`edit-activity-${activity.id}`}
                      >
                        Editar atividade
                      </summary>

                      <AdminForm
                        action={saveActivityAction}
                        submitLabel="Salvar atividade"
                        testId={`activity-form-${activity.id}`}
                        compact
                      >
                        <input type="hidden" name="tenantSlug" value={tenantSlug} />
                        <input type="hidden" name="eventId" value={event.id} />
                        <input type="hidden" name="activityId" value={activity.id} />

                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Título" name="title" required defaultValue={activity.title} />
                          <Field label="Identificador" name="slug" required defaultValue={activity.slug} />
                          <SelectField label="Tipo" name="type" options={ACTIVITY_TYPE_OPTIONS} defaultValue={activity.type} />
                          <SelectField
                            label="Situação"
                            name="status"
                            options={ACTIVITY_STATUS_CHOICES}
                            defaultValue={activityStatusForForm(activity.status)}
                            hint="Lotada, em andamento e concluída são calculadas pelas vagas e pelo horário."
                          />
                          <SelectField label="Modalidade" name="modality" options={EVENT_MODALITY_OPTIONS} defaultValue={activity.modality} />
                          <SelectField label="Sala" name="roomId" options={roomOptions} defaultValue={activity.roomId ?? ''} />
                          {/**
                            * ───────────────────────────────────────────────────────────
                            *  O ENDEREÇO DA SALA ONLINE DA ATIVIDADE (FASE 68)
                            * ───────────────────────────────────────────────────────────
                            *  A atividade pode REPETIR o endereço do evento — repetir é
                            *  escolha do organizador, não herança: uma atividade isolada
                            *  tem a própria sala, e herdar faria esta atividade apontar
                            *  para o lugar errado no dia em que o evento trocasse o
                            *  endereço.
                            *
                            *  A PRESENÇA do campo é decidida no SERVIDOR, e olha para a
                            *  modalidade DESTA atividade — nunca a do evento: um evento
                            *  híbrido pode ter uma oficina presencial, e é a oficina que
                            *  decide se faz sentido ter sala online. O campo também
                            *  aparece quando JÁ existe endereço gravado, com a frase que
                            *  explica por que ele está ali (o organizador precisa poder
                            *  ver e limpar o que está salvo).
                            */}
                          {(() => {
                            const salaOnline = onlineRoomFieldVisibility({
                              modality: activity.modality,
                              existingUrl: activity.onlineUrl,
                              hint: DICA_SALA_ONLINE_DA_ATIVIDADE,
                            });

                            /**
                             * `show` falso = o campo NÃO é desenhado. Não há CSS
                             * escondendo nada: é a marcação que não existe, e é por isso
                             * que este formulário funciona igual sem JavaScript — a
                             * decisão é do servidor.
                             */
                            return salaOnline.show ? (
                              <Field
                                label="Endereço da sala online desta atividade"
                                name="onlineUrl"
                                type="url"
                                defaultValue={activity.onlineUrl}
                                placeholder="https://sala.exemplo.com/entrar"
                                notice={salaOnline.notice}
                                hint={salaOnline.hint}
                              />
                            ) : null;
                          })()}
                          <Field
                            label="Início"
                            name="startsAt"
                            type="datetime-local"
                            required
                            defaultValue={toLocalInput(activity.startsAt, event.timezone)}
                          />
                          <Field
                            label="Término"
                            name="endsAt"
                            type="datetime-local"
                            required
                            defaultValue={toLocalInput(activity.endsAt, event.timezone)}
                          />
                          <Field
                            label="Carga horária (horas)"
                            name="workloadHours"
                            required
                            defaultValue={formatWorkloadHoursInput(activity.workloadMinutes)}
                            hint="Ex.: 4, 1,5 ou 1h30. É a carga que vai no certificado."
                          />
                          <Field
                            label="Vagas"
                            name="capacity"
                            type="number"
                            min={0}
                            defaultValue={activity.capacity ?? ''}
                            hint="Em branco = sem limite. A sala escolhida passa a ser o teto destas vagas."
                          />
                        </div>

                        {/**
                         * A descrição VOLTA no formulário de edição (FASE 182, P0-6): a
                         * action lê `description` e grava `null` quando o campo não
                         * chega — sem ele aqui, salvar qualquer outro dado APAGAVA o
                         * texto que a página pública exibe.
                         */}
                        <TextareaField
                          label="Descrição"
                          name="description"
                          rows={3}
                          maxLength={ACTIVITY_DESCRIPTION_MAX}
                          defaultValue={activity.description}
                          hint="Aparece na página pública, abaixo do título da atividade."
                        />

                        <div className="flex flex-wrap gap-4">
                          <CheckboxField
                            label="Exige inscrição individual"
                            name="requiresRegistration"
                            defaultChecked={activity.requiresRegistration}
                          />
                          <CheckboxField
                            label="Habilitar lista de espera"
                            name="waitlistEnabled"
                            defaultChecked={activity.waitlistEnabled}
                          />
                          <CheckboxField
                            label="Destacar na página"
                            name="isFeatured"
                            defaultChecked={activity.isFeatured}
                          />
                          <CheckboxField
                            label="Habilitar credenciamento"
                            name="checkInEnabled"
                            defaultChecked={activity.checkInEnabled}
                          />
                        </div>

                        {/**
                         * Confirmação de vaga (FASE 34): a escolha do organizador no
                         * cadastro. Aberta por padrão quando há pendentes, porque é o
                         * estado que exige ação — e o número de quem espera aparece no
                         * resumo da atividade logo acima.
                         */}
                        <details open={activity.pendingConfirmations > 0} className="rounded-lg border border-border p-3">
                          <summary className="cursor-pointer text-sm font-medium">
                            Confirmação de vaga
                            {activity.confirmationPolicy === 'REQUIRED'
                              ? ` · exige confirmação (${pluralPt(activity.confirmationWindowDays ?? 0, 'dia', 'dias')})`
                              : ' · automática'}
                            {activity.pendingConfirmations > 0
                              ? ` · ${activity.pendingConfirmations} aguardando`
                              : ''}
                          </summary>

                          <div className="mt-3">
                            <ConfirmationFields
                              policy={activity.confirmationPolicy}
                              windowDays={activity.confirmationWindowDays}
                              requirements={activity.confirmationRequirements}
                              place={activity.confirmationPlace}
                              instructions={activity.confirmationInstructions}
                            />
                          </div>
                        </details>
                      </AdminForm>
                    </details>

                    {/**
                      * Excluir recusa quando há gente inscrita ou presença — e diz o que
                      * fazer no lugar (cancelar). O diálogo do sistema explica isso antes
                      * do clique.
                      */}
                    <InlineActionForm
                      action={deleteActivityAction}
                      submitLabel="Excluir"
                      variant="destructive"
                      testId={`delete-activity-${activity.id}`}
                      confirm={{
                        title: `Excluir a atividade “${activity.title}”?`,
                        description:
                          'A atividade sai da programação. Só é possível excluir o que ainda não tem ninguém inscrito nem presença registrada — havendo, o sistema recusa e o caminho é CANCELAR a atividade, que preserva o histórico.',
                        confirmLabel: 'Excluir atividade',
                      }}
                    >
                      <input type="hidden" name="tenantSlug" value={tenantSlug} />
                      <input type="hidden" name="eventId" value={event.id} />
                      <input type="hidden" name="activityId" value={activity.id} />
                    </InlineActionForm>
                  </div>
                </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p
              className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground shadow-sm"
              data-testid="activities-empty"
            >
              Nenhuma atividade programada.{' '}
              <Link
                href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/programacao/nova`)}
                className="font-medium text-primary underline underline-offset-4"
              >
                Cadastrar a primeira atividade
              </Link>
              .
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
