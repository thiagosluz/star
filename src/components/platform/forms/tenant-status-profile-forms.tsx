'use client';

import { useActionState, useState } from 'react';
import { Ban, CheckCircle2, ShieldCheck } from 'lucide-react';

import { setTenantStatusAction, updateTenantProfileAction } from '@/app/actions/platform-actions';
import { Feedback, INITIAL, Submit, inputClass, labelClass } from './platform-form-primitives';

export function TenantStatusForm({
  tenantId,
  status,
}: {
  tenantId: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
}) {
  const [state, action] = useActionState(setTenantStatusAction, INITIAL);
  const [reason, setReason] = useState('');

  const suspended = status === 'SUSPENDED';

  return (
    <section className="rounded-xl border border-border bg-card p-6" data-testid="tenant-status-section">
      <header className="flex items-center gap-2">
        {suspended ? (
          <CheckCircle2 className="size-4 text-muted-foreground" aria-hidden />
        ) : (
          <Ban className="size-4 text-muted-foreground" aria-hidden />
        )}
        <h2 className="text-base font-semibold text-foreground">
          {suspended ? 'Reativar instituição' : 'Suspender instituição'}
        </h2>
      </header>

      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {suspended
          ? 'A reativação devolve o acesso imediatamente e a instituição volta à vitrine pública.'
          : 'A suspensão corta o acesso na requisição seguinte — vitrine e painel — e exige uma justificativa que o dono vai ler na tela de bloqueio.'}
      </p>

      <form action={action} className="mt-4 space-y-3" data-testid="tenant-status-form">
        <input type="hidden" name="tenantId" value={tenantId} />
        <input type="hidden" name="status" value={suspended ? 'ACTIVE' : 'SUSPENDED'} />

        {suspended ? null : (
          <div>
            <label className={labelClass} htmlFor="reason">
              Motivo (mínimo de 8 caracteres)
            </label>
            <textarea
              id="reason"
              name="reason"
              rows={3}
              maxLength={400}
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex.: pendência financeira do plano PROFESSIONAL em aberto desde 01/09."
              data-testid="suspend-reason"
              className={inputClass}
            />
          </div>
        )}

        <Submit
          label={suspended ? 'Reativar' : 'Suspender'}
          pendingLabel="Aplicando…"
          testId={suspended ? 'reactivate-submit' : 'suspend-submit'}
          variant={suspended ? 'primary' : 'danger'}
          icon={suspended ? <CheckCircle2 className="size-4" aria-hidden /> : <Ban className="size-4" aria-hidden />}
        />
      </form>

      <Feedback state={state} testId="tenant-status-feedback" />
    </section>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
//  Perfil público
// ───────────────────────────────────────────────────────────────────────────────
export function TenantProfileForm({
  tenantId,
  description,
  logoUrl,
  websiteUrl,
  coverImageUrl,
  segment,
  city,
  state,
  isPublic,
}: {
  tenantId: string;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  coverImageUrl?: string | null;
  segment?: string | null;
  city?: string | null;
  state?: string | null;
  isPublic: boolean;
}) {
  const [actionState, action] = useActionState(updateTenantProfileAction, INITIAL);
  const [values, setValues] = useState({
    description: description ?? '',
    logoUrl: logoUrl ?? '',
    websiteUrl: websiteUrl ?? '',
    coverImageUrl: coverImageUrl ?? '',
    segment: segment ?? '',
    city: city ?? '',
    state: state ?? '',
    isPublic,
  });

  return (
    <section className="rounded-xl border border-border bg-card p-6" data-testid="tenant-profile-section">
      <h2 className="text-base font-semibold text-foreground">Perfil público</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        O que aparece no diretório. As URLs precisam ser absolutas e usar http ou https.
      </p>

      <form action={action} className="mt-4 space-y-4" data-testid="tenant-profile-form">
        <input type="hidden" name="tenantId" value={tenantId} />

        <div>
          <label className={labelClass} htmlFor="profile-description">
            Apresentação
          </label>
          <textarea
            id="profile-description"
            name="description"
            rows={3}
            maxLength={600}
            value={values.description}
            onChange={(event) => setValues((c) => ({ ...c, description: event.target.value }))}
            data-testid="profile-description"
            className={inputClass}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="profile-logo">
              Logotipo (URL)
            </label>
            <input
              id="profile-logo"
              name="logoUrl"
              value={values.logoUrl}
              onChange={(event) => setValues((c) => ({ ...c, logoUrl: event.target.value }))}
              data-testid="profile-logo"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass} htmlFor="profile-cover">
              Imagem de capa (URL)
            </label>
            <input
              id="profile-cover"
              name="coverImageUrl"
              value={values.coverImageUrl}
              onChange={(event) => setValues((c) => ({ ...c, coverImageUrl: event.target.value }))}
              data-testid="profile-cover"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="profile-segment">
              Segmento / Atuação
            </label>
            <input
              id="profile-segment"
              name="segment"
              placeholder="Ex: Universidade, Empresa..."
              value={values.segment}
              onChange={(event) => setValues((c) => ({ ...c, segment: event.target.value }))}
              data-testid="profile-segment"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass} htmlFor="profile-city">
              Cidade
            </label>
            <input
              id="profile-city"
              name="city"
              placeholder="Ex: São Paulo"
              value={values.city}
              onChange={(event) => setValues((c) => ({ ...c, city: event.target.value }))}
              data-testid="profile-city"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass} htmlFor="profile-state">
              Estado (UF)
            </label>
            <input
              id="profile-state"
              name="state"
              placeholder="Ex: SP"
              value={values.state}
              onChange={(event) => setValues((c) => ({ ...c, state: event.target.value }))}
              data-testid="profile-state"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="profile-website">
            Site institucional (URL)
          </label>
          <input
            id="profile-website"
            name="websiteUrl"
            value={values.websiteUrl}
            onChange={(event) => setValues((c) => ({ ...c, websiteUrl: event.target.value }))}
            data-testid="profile-website"
            className={inputClass}
          />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isPublic"
            checked={values.isPublic}
            onChange={(event) => setValues((c) => ({ ...c, isPublic: event.target.checked }))}
            data-testid="profile-is-public"
            className="size-4 rounded border-border"
          />
          Exibir no diretório público
        </label>

        <Submit
          label="Salvar perfil"
          pendingLabel="Salvando…"
          testId="profile-submit"
          icon={<ShieldCheck className="size-4" aria-hidden />}
        />
      </form>

      <Feedback state={actionState} testId="tenant-profile-feedback" />
    </section>
  );
}
