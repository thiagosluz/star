'use client';

import { useActionState, useState } from 'react';
import { Plus } from 'lucide-react';

import { provisionTenantAction } from '@/app/actions/platform-actions';
import { TENANT_PLANS, PLAN_DEFINITIONS, type TenantPlan } from '@/domain/platform/platform-rules';
import { Feedback, INITIAL, Submit, inputClass, labelClass } from './platform-form-primitives';

export function ProvisionTenantForm() {
  const [state, action] = useActionState(provisionTenantAction, INITIAL);

  const [values, setValues] = useState({
    name: '',
    slug: '',
    plan: 'FREE' as TenantPlan,
    ownerEmail: '',
    customDomain: '',
    description: '',
    maxEvents: '',
    maxMembers: '',
    isPublic: true,
  });

  function update<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const plan = PLAN_DEFINITIONS[values.plan];

  return (
    <section className="rounded-xl border border-border bg-card p-6" data-testid="provision-section">
      <header className="flex items-center gap-2">
        <Plus className="size-4 text-muted-foreground" aria-hidden />
        <h2 className="text-base font-semibold text-foreground">Nova instituição</h2>
      </header>
      <p className="mt-1 text-xs text-muted-foreground">
        A instituição nasce ativa e com um proprietário (OWNER) já vinculado. O dono precisa ter
        conta na plataforma — a identidade é única por pessoa.
      </p>

      <form action={action} className="mt-5 grid gap-4 sm:grid-cols-2" data-testid="provision-form">
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="name">
            Nome da instituição
          </label>
          <input
            id="name"
            name="name"
            required
            minLength={3}
            maxLength={160}
            value={values.name}
            onChange={(event) => update('name', event.target.value)}
            data-testid="provision-name"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="slug">
            Identificador (slug)
          </label>
          <input
            id="slug"
            name="slug"
            required
            maxLength={63}
            placeholder="ufba"
            value={values.slug}
            onChange={(event) => update('slug', event.target.value)}
            data-testid="provision-slug"
            className={inputClass}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Vira o endereço: /t/{values.slug || 'identificador'}. Nomes de sistema são reservados.
          </p>
        </div>

        <div>
          <label className={labelClass} htmlFor="plan">
            Plano
          </label>
          <select
            id="plan"
            name="plan"
            value={values.plan}
            onChange={(event) => update('plan', event.target.value as TenantPlan)}
            data-testid="provision-plan"
            className={inputClass}
          >
            {TENANT_PLANS.map((option) => (
              <option key={option} value={option}>
                {PLAN_DEFINITIONS[option].label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            Quotas do plano: {plan.maxEvents ?? 'ilimitados'} eventos ·{' '}
            {plan.maxMembers ?? 'ilimitados'} membros
          </p>
        </div>

        <div>
          <label className={labelClass} htmlFor="ownerEmail">
            E-mail do proprietário
          </label>
          <input
            id="ownerEmail"
            name="ownerEmail"
            type="email"
            required
            value={values.ownerEmail}
            onChange={(event) => update('ownerEmail', event.target.value)}
            data-testid="provision-owner-email"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="customDomain">
            Domínio personalizado (opcional)
          </label>
          <input
            id="customDomain"
            name="customDomain"
            placeholder="eventos.instituicao.br"
            value={values.customDomain}
            onChange={(event) => update('customDomain', event.target.value)}
            data-testid="provision-domain"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="maxEvents">
            Quota de eventos (vazio = do plano)
          </label>
          <input
            id="maxEvents"
            name="maxEvents"
            type="number"
            min={0}
            value={values.maxEvents}
            onChange={(event) => update('maxEvents', event.target.value)}
            data-testid="provision-max-events"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="maxMembers">
            Quota de membros (vazio = do plano)
          </label>
          <input
            id="maxMembers"
            name="maxMembers"
            type="number"
            min={0}
            value={values.maxMembers}
            onChange={(event) => update('maxMembers', event.target.value)}
            data-testid="provision-max-members"
            className={inputClass}
          />
        </div>

        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="description">
            Apresentação pública (opcional)
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={600}
            value={values.description}
            onChange={(event) => update('description', event.target.value)}
            data-testid="provision-description"
            className={inputClass}
          />
        </div>

        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            name="isPublic"
            checked={values.isPublic}
            onChange={(event) => update('isPublic', event.target.checked)}
            data-testid="provision-is-public"
            className="size-4 rounded border-border"
          />
          Exibir esta instituição no diretório público
        </label>

        <div className="sm:col-span-2">
          <Submit
            label="Provisionar instituição"
            pendingLabel="Provisionando…"
            testId="provision-submit"
            icon={<Plus className="size-4" aria-hidden />}
          />
        </div>
      </form>

      <Feedback state={state} testId="provision-feedback" />

      {state?.ok && state.data?.slug ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Endereço público: <span className="code-data">/t/{String(state.data.slug)}</span>
        </p>
      ) : null}
    </section>
  );
}
