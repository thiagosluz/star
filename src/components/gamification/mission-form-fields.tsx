import { TASK_KIND_LABELS, parseTaskTarget } from '@/domain/gamification/task-rules';
import { ACTIVITY_TYPES, TASK_KINDS } from '@/domain/gamification/types';
import { MISSION_TRIGGER_KINDS, factForXpSource } from '@/domain/gamification/gamification-facts';
import { MISSION_KIND_HINTS, missionTriggerIsLegacy } from '@/domain/gamification/mission-form-rules';
import { ACTIVITY_TYPE_LABELS } from '@/domain/events/activity-rules';
import { instantToZonedWallTime } from '@/domain/events/scheduling-rules';
import { type AdminMissionRow } from '@/lib/admin/gamification-admin-service';
import { CheckboxField, Field, SelectField } from '@/components/admin/admin-form';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CAMPOS DO FORMULÁRIO DE MISSÃO (FASE 97 · ADR-409 · FASE 178 · ADR-626)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Compartilhado entre `/administracao/missoes/nova` e `.../[missionId]/editar`.
 *
 *  Os gatilhos e seus nomes vêm do catálogo de fatos (`gamification-facts.ts`), na
 *  ordem da jornada de quem participa — o mesmo texto que o álbum e o extrato usam.
 *
 *  Os campos que só valem para alguns gatilhos (tipo de atividade, minutos, trilha)
 *  e a repetição (que não vale para diária e semanal) somem pela classe
 *  `.mission-form` em `globals.css`, com `:has()` — funciona sem JavaScript. O
 *  servidor (`normalizeMissionForm`) descarta o que ficou escondido, porque campo
 *  escondido continua sendo enviado.
 */
export function MissionFormFields({
  eventOptions,
  cardOptions,
  trackOptions,
  prerequisiteOptions = [],
  timezone,
  mission,
}: {
  eventOptions: { value: string; label: string }[];
  cardOptions: { value: string; label: string }[];
  trackOptions: { value: string; label: string }[];
  /** As missões que podem vir antes desta (F180 · ADR-636). */
  prerequisiteOptions?: { value: string; label: string }[];
  timezone: string;
  mission?: AdminMissionRow;
}) {
  const target = mission ? parseTaskTarget(mission.target).target : null;

  const triggerOptions: { value: string; label: string }[] = MISSION_TRIGGER_KINDS.map((source) => ({
    value: source,
    label: factForXpSource(source)?.label ?? source,
  }));
  /** A missão antiga com gatilho que saiu da lista continua salvável como está. */
  if (mission && missionTriggerIsLegacy(mission.trigger)) {
    triggerOptions.push({
      value: mission.trigger,
      label: `${factForXpSource(mission.trigger)?.label ?? mission.trigger} (não avança por ação de quem participa)`,
    });
  }

  return (
    <div className="mission-form space-y-4" data-testid="mission-form-fields">
      <input type="hidden" name="timezone" value={timezone} />
      {mission ? <input type="hidden" name="currentTrigger" value={mission.trigger} /> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" name="name" required placeholder="Presença tripla" defaultValue={mission?.name} />
        <Field
          label="Identificador"
          name="slug"
          required
          placeholder="presenca-tripla"
          hint="Usado no endereço; letras minúsculas e hífen."
          defaultValue={mission?.slug}
        />
        <Field
          label="Descrição"
          name="description"
          placeholder="Participe de três atividades"
          defaultValue={mission?.description ?? undefined}
        />
        <SelectField label="Evento" name="eventId" options={eventOptions} defaultValue={mission?.eventId ?? ''} />
      </div>

      <fieldset className="space-y-3 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-semibold">O que conta</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Gatilho"
            name="trigger"
            options={triggerOptions}
            defaultValue={mission?.trigger ?? 'CHECKIN'}
          />
          <Field label="Quantas vezes" name="targetCount" type="number" min={1} defaultValue={target?.count ?? 1} />
          <div data-mission-field="activity">
            <SelectField
              label="Só atividades do tipo"
              name="targetActivityType"
              options={[
                { value: '', label: 'Qualquer tipo' },
                ...ACTIVITY_TYPES.map((type) => ({ value: type, label: ACTIVITY_TYPE_LABELS[type] })),
              ]}
              defaultValue={target?.activityType ?? ''}
            />
          </div>
          <div data-mission-field="activity">
            <Field
              label="Com pelo menos (minutos de presença)"
              name="targetMinutes"
              type="number"
              min={1}
              hint="Opcional"
              defaultValue={target?.minutes ?? undefined}
            />
          </div>
          <div data-mission-field="track">
            <SelectField
              label="Só na trilha"
              name="targetTrackId"
              options={[{ value: '', label: 'Qualquer trilha' }, ...trackOptions]}
              defaultValue={target?.trackId ?? ''}
            />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-semibold">Quando vale</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Tipo"
            name="kind"
            options={TASK_KINDS.map((kind) => ({ value: kind, label: TASK_KIND_LABELS[kind] }))}
            defaultValue={mission?.kind ?? 'ONE_OFF'}
          />
          <ul className="space-y-1 text-xs text-muted-foreground" data-testid="mission-kind-hints">
            {TASK_KINDS.map((kind) => (
              <li key={kind}>
                <strong className="font-medium text-foreground">{TASK_KIND_LABELS[kind]}:</strong>{' '}
                {MISSION_KIND_HINTS[kind]}
              </li>
            ))}
          </ul>
          <Field
            label="Começa em"
            name="startsAt"
            type="datetime-local"
            hint={`Opcional · no fuso da instituição (${timezone}).`}
            defaultValue={mission?.startsAt ? instantToZonedWallTime(mission.startsAt, timezone) : undefined}
          />
          <Field
            label="Termina em"
            name="endsAt"
            type="datetime-local"
            hint="Opcional · aparece para quem participa como prazo."
            defaultValue={mission?.endsAt ? instantToZonedWallTime(mission.endsAt, timezone) : undefined}
          />
          <div data-mission-field="repeat">
            <Field
              label="Repetir a cada (horas)"
              name="repeatEveryHours"
              type="number"
              min={0}
              hint="0 = não repete. Diária e semanal já recomeçam sozinhas."
              defaultValue={mission?.repeatEveryHours ?? 0}
            />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-semibold">Recompensa</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Recompensa em XP"
            name="xpReward"
            type="number"
            min={0}
            defaultValue={mission?.xpReward ?? 50}
          />
          <SelectField
            label="Carta de prêmio"
            name="rewardCardTemplateId"
            options={cardOptions}
            hint="Só cartas com o gatilho “Concessão pela organização” podem ser prêmio."
            defaultValue={mission?.rewardCardTemplateId ?? ''}
          />
          <Field label="Ordem na lista" name="displayOrder" type="number" defaultValue={mission?.displayOrder ?? 0} />
          <SelectField
            label="Libera depois de"
            name="prerequisiteTaskId"
            options={[{ value: '', label: 'Nenhuma — vale desde já' }, ...prerequisiteOptions]}
            hint="A missão aparece travada até a pessoa concluir a anterior, e começa a contar do zero depois dela."
            defaultValue={mission?.prerequisiteTaskId ?? ''}
          />
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-4">
        <CheckboxField label="Missão ativa" name="isActive" defaultChecked={mission?.isActive ?? true} />
        <CheckboxField
          label="Visível para quem participa"
          name="isVisible"
          defaultChecked={mission?.isVisible ?? true}
        />
        {/**
         * O resgate explícito é o padrão — é o momento da recompensa. Esta opção é
         * para o marco que ninguém precisa resgatar à mão (F179 · ADR-630). O campo
         * oculto diz ao servidor que a caixa existia: desmarcada, ela não é enviada.
         */}
        <input type="hidden" name="autoClaimField" value="1" />
        <CheckboxField
          label="Resgatar sozinha ao concluir"
          name="autoClaim"
          defaultChecked={mission?.autoClaim ?? false}
          hint="O XP e a carta entram na hora; a pessoa não precisa apertar Resgatar."
        />
      </div>
    </div>
  );
}
