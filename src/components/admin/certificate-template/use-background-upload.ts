'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import type { CertificateTemplateActionState } from '@/app/actions/certificate-actions';
import {
  backgroundUploadPath,
  type BackgroundUploadNotice,
} from '@/domain/certificates/background-upload-rules';

/**
 * Envio da arte de fundo pela rota própria (FASE 198 · ADR-712). Com JavaScript o
 * resultado aparece na tela; sem ele, o MESMO formulário posta para a mesma rota, que
 * devolve a pessoa ao modelo com o aviso na URL.
 */
export function useBackgroundUpload(input: {
  tenantSlug: string;
  /** Vazio (ou nulo) enquanto o modelo não foi salvo: a tela nem desenha o envio. */
  templateId: string | null;
  /** Vazio no modelo padrão da instituição. */
  eventId: string;
  notice: BackgroundUploadNotice | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<CertificateTemplateActionState | null>(input.notice);
  const [isUploading, startUpload] = useTransition();
  const href = `${backgroundUploadPath(input.tenantSlug, input.templateId ?? '')}${
    input.eventId ? `?evento=${input.eventId}` : ''
  }`;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isUploading) return;
    const body = new FormData(event.currentTarget);

    startUpload(async () => {
      try {
        const response = await fetch(href, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body,
        });
        const result = (await response.json()) as CertificateTemplateActionState;
        setState(result);
        if (result.ok) router.refresh();
      } catch {
        setState({ ok: false, message: 'O envio não terminou. Confira a conexão e tente de novo.' });
      }
    });
  }

  return { href, state, isUploading, onSubmit };
}
