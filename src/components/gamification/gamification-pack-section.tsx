import { Sparkles } from 'lucide-react';

import { GAMIFICATION_PACKS } from '@/domain/gamification/gamification-packs';
import { pluralPt } from '@/domain/shared/text-rules';
import { AdminForm, SelectField } from '@/components/admin/admin-form';
import { applyGamificationPackAction } from '@/app/actions/gamification-pack-actions';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PACOTE PRONTO NA TELA (FASE 179 · ADR-632)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Aparece ABERTO quando o catálogo está vazio (é a barreira que a fase remove) e
 *  recolhido quando já há missões — aplicar de novo só cria o que falta, então o
 *  atalho continua útil, mas não disputa espaço com o catálogo de quem já montou o
 *  seu. Cada pacote diz o que cria antes do clique: nada nasce de surpresa.
 */
export function GamificationPackSection({
  tenantSlug,
  events,
  open,
}: {
  tenantSlug: string;
  events: readonly { id: string; title: string }[];
  open: boolean;
}) {
  return (
    <details
      className="group rounded-xl border border-border bg-card p-5 text-sm shadow-sm"
      open={open}
      data-testid="gamification-pack-section"
    >
      <summary className="flex cursor-pointer items-center gap-2 font-semibold">
        <Sparkles className="size-4 text-primary" aria-hidden />
        Começar com um pacote pronto
      </summary>

      <div className="mt-4 space-y-4">
        <ul className="grid gap-3 sm:grid-cols-3" data-testid="gamification-pack-list">
          {GAMIFICATION_PACKS.map((pack) => (
            <li key={pack.id} className="rounded-lg border border-border p-3" data-testid={`gamification-pack-${pack.id}`}>
              <p className="font-medium">{pack.label}</p>
              <p className="text-xs text-muted-foreground">{pack.description}</p>
              <p className="mt-2 text-xs">
                {pluralPt(pack.missions.length, 'missão', 'missões')} · {pluralPt(pack.cards.length, 'carta', 'cartas')}
              </p>
              <p className="text-xs text-muted-foreground">{pack.missions.map((mission) => mission.name).join(' · ')}</p>
            </li>
          ))}
        </ul>

        <AdminForm action={applyGamificationPackAction} submitLabel="Aplicar pacote" testId="apply-gamification-pack">
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Pacote"
              name="packId"
              options={GAMIFICATION_PACKS.map((pack) => ({ value: pack.id, label: pack.label }))}
            />
            <SelectField
              label="Vale para"
              name="eventId"
              hint="Num evento, as missões contam só o que acontece nele, e o pacote pode ser aplicado em outro evento sem colidir."
              options={[
                { value: '', label: 'Toda a instituição' },
                ...events.map((event) => ({ value: event.id, label: event.title })),
              ]}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            O que já existir com o mesmo identificador fica como está. Tudo pode ser editado ou arquivado depois.
          </p>
        </AdminForm>
      </div>
    </details>
  );
}
