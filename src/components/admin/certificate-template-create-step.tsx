'use client';

import { useActionState } from 'react';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';

import type { CertificateTemplateActionState } from '@/app/actions/certificate-actions';
import {
  CERTIFICATE_PAGE_FORMAT_LABELS,
  CERTIFICATE_PAGE_FORMATS,
  type CertificatePageFormat,
} from '@/domain/certificates/certificate-layout-rules';
import { Alert, AppLink, Button, Card, CardContent, Field, Input, Select } from '@/components/ui';

export interface PresetOptionView {
  id: string;
  name: string;
  description: string;
  defaultPage: CertificatePageFormat;
  thumbSvg: string;
}

/**
 * Etapa 1 da criação dedicada de modelo de certificado (FASE 148 · ADR-547):
 * coleta apenas Nome, Público-alvo e Formato da folha antes de abrir o estúdio
 * visual já com o modelo salvo no banco e a arte de fundo destravada.
 */
export function CertificateTemplateCreateStep({
  tenantSlug,
  eventId,
  eventTitle,
  basePath,
  selectedPreset,
  presets,
  kinds,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  eventTitle: string | null;
  basePath: string;
  selectedPreset: PresetOptionView;
  presets: readonly PresetOptionView[];
  kinds: readonly { value: string; label: string }[];
  action: (
    prev: CertificateTemplateActionState | null,
    formData: FormData,
  ) => Promise<CertificateTemplateActionState>;
}) {
  const [state, formAction, pending] = useActionState<CertificateTemplateActionState | null, FormData>(
    action,
    null,
  );

  const defaultName = state?.values?.name ?? selectedPreset.name;
  const defaultKind = state?.values?.kind ?? '';
  const defaultPage = state?.values?.page ?? selectedPreset.defaultPage;
  const aspect = selectedPreset.defaultPage === 'A4_PORTRAIT' ? '210 / 297' : '297 / 210';

  return (
    <div className="space-y-6" data-testid="template-create-step">
      <ol
        aria-label="Etapas de criação do modelo"
        className="flex flex-wrap items-center gap-3 text-xs"
      >
        <li className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 font-medium text-brand">
          <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
            1
          </span>
          Identidade e formato
        </li>
        <li className="text-muted-foreground" aria-hidden>→</li>
        <li className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-muted-foreground">
          <span className="inline-flex size-5 items-center justify-center rounded-full bg-surface-high text-foreground">
            2
          </span>
          Arte de fundo e estúdio visual
        </li>
      </ol>

      {state && !state.ok ? (
        <Alert tone="danger" data-testid="template-create-error">
          {state.message}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardContent className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Defina os dados básicos do modelo</h2>
              <p className="text-xs text-muted-foreground">
                {eventTitle
                  ? `Este modelo valerá somente para "${eventTitle}". Na próxima etapa você já poderá enviar a arte de fundo e ajustar os blocos no palco.`
                  : 'Este modelo servirá como padrão da instituição. Na próxima etapa você já poderá enviar a arte de fundo e ajustar os blocos no palco.'}
              </p>
            </div>

            <form action={formAction} className="space-y-4" data-testid="template-create-form">
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="eventId" value={eventId} />
              <input type="hidden" name="presetId" value={selectedPreset.id} />

              <Field
                name="template-name"
                label="Nome do modelo"
                hint="Ex.: Certificado oficial de participação 2026"
                required
              >
                <Input
                  id="template-name"
                  name="name"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  defaultValue={defaultName}
                  data-testid="template-name"
                />
              </Field>

              <Field
                name="template-kind"
                label="Para quem é este certificado?"
                hint="Escolha um tipo específico ou deixe como padrão para todos os tipos."
              >
                <Select
                  id="template-kind"
                  name="kind"
                  defaultValue={defaultKind}
                  data-testid="template-kind"
                >
                  <option value="">Qualquer tipo de certificado</option>
                  {kinds.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field name="template-page" label="Formato da folha">
                <Select
                  id="template-page"
                  name="page"
                  defaultValue={defaultPage}
                  data-testid="template-page"
                >
                  {(Object.keys(CERTIFICATE_PAGE_FORMATS) as CertificatePageFormat[]).map((format) => (
                    <option key={format} value={format}>
                      {CERTIFICATE_PAGE_FORMAT_LABELS[format]}
                    </option>
                  ))}
                </Select>
              </Field>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  type="submit"
                  disabled={pending}
                  data-testid="template-create-step-submit"
                >
                  {pending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <ArrowRight className="size-4" aria-hidden />
                  )}
                  {pending ? 'Criando modelo…' : 'Criar e abrir estúdio'}
                </Button>
                <AppLink
                  href={basePath}
                  className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Cancelar e voltar à galeria
                </AppLink>
              </div>
            </form>
          </CardContent>
        </Card>

        <aside className="space-y-4">
          <Card>
            <CardContent className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="size-4 text-brand" aria-hidden />
                Base escolhida: {selectedPreset.name}
              </p>
              <div
                className="w-full overflow-hidden rounded-md border border-border bg-surface-low [&_svg]:block [&_svg]:size-full"
                style={{ aspectRatio: aspect }}
                // SVG gerado no servidor a partir do catálogo puro de presets.
                dangerouslySetInnerHTML={{ __html: selectedPreset.thumbSvg }}
              />
              <p className="text-xs text-muted-foreground">{selectedPreset.description}</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Trocar modelo base</p>
              <ul className="space-y-1">
                {presets.map((preset) => (
                  <li key={preset.id}>
                    <AppLink
                      href={`${basePath}/novo?preset=${encodeURIComponent(preset.id)}`}
                      className={`block rounded-sm px-2.5 py-1.5 text-xs transition ${
                        preset.id === selectedPreset.id
                          ? 'bg-primary-soft font-medium text-brand'
                          : 'text-muted-foreground hover:bg-surface-low hover:text-foreground'
                      }`}
                    >
                      {preset.name}
                    </AppLink>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
