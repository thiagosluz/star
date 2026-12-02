'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, Trash2, Upload, XCircle } from 'lucide-react';

import { Button, ConfirmDialog } from '@/components/ui';
import { uploadAssetFile } from '@/components/admin/asset-upload';
import type { AccountActionState } from '@/app/actions/account-actions';
import type { AccountFormAction as Action } from './account-feedback';
import {
  IMAGE_INPUT_LABEL,
  MAX_IMAGE_BYTES,
  USER_AVATAR_TARGET,
  WEBP_STORAGE_NOTICE,
  formatBytes,
  webpSavingsLabel,
} from '@/domain/events/image-rules';

export function AccountAvatarField({
  currentUrl,
  name,
  requestAction,
  confirmAction,
  removeAction,
}: {
  currentUrl: string | null;
  name: string;
  requestAction: Action;
  confirmAction: Action;
  removeAction: () => Promise<AccountActionState>;
}) {
  const [url, setUrl] = useState(currentUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; tone: 'success' | 'danger' } | null>(
    null,
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const maxBytes = MAX_IMAGE_BYTES[USER_AVATAR_TARGET];
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusy(true);
    setFeedback(null);

    const result = await uploadAssetFile({
      file,
      target: USER_AVATAR_TARGET,
      requestUploadAction: requestAction,
      confirmUploadAction: confirmAction,
    });

    setBusy(false);

    if (!result.ok) {
      setFeedback({ message: result.message, tone: 'danger' });
      return;
    }

    setUrl(result.url);

    const savings = webpSavingsLabel(result.sourceBytes, result.sizeBytes);
    setFeedback({
      message: `Foto atualizada e guardada em WebP (${formatBytes(result.sizeBytes)}${
        savings ? ` — ${savings}` : ''
      }).`,
      tone: 'success',
    });

    router.refresh();
  }

  async function handleRemove() {
    setBusy(true);
    setFeedback(null);

    const result = await removeAction();

    setBusy(false);

    if (!result.ok) {
      setFeedback({ message: result.message ?? 'Não foi possível remover.', tone: 'danger' });
      return;
    }

    setUrl('');
    setFeedback({ message: 'Foto removida da sua conta.', tone: 'success' });
    router.refresh();
  }

  return (
    <div className="space-y-3" data-testid="account-avatar-field">
      <div className="flex flex-wrap items-center gap-4">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- host do storage é dinâmico
          <img
            src={url}
            alt="Sua foto atual"
            width={72}
            height={72}
            className="size-18 rounded-full object-cover"
            data-testid="account-avatar-preview"
          />
        ) : (
          <span
            className="flex size-18 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground"
            data-testid="account-avatar-initials"
          >
            {initials || 'sem foto'}
          </span>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            data-testid="account-avatar-upload"
          >
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Upload className="size-3.5" aria-hidden />
            )}
            {url ? 'Trocar foto' : 'Enviar foto'}
          </Button>

          {url ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
              data-testid="account-avatar-remove"
            >
              <Trash2 className="size-3.5" aria-hidden />
              Remover
            </Button>
          ) : null}
        </div>

        <div className="min-w-52 space-y-0.5">
          <p className="text-xs text-muted-foreground">
            {IMAGE_INPUT_LABEL} · até {formatBytes(maxBytes)}
          </p>
          <p className="text-xs text-muted-foreground">{WEBP_STORAGE_NOTICE}</p>
        </div>
      </div>

      {/*
        O aviso de que a foto é pública não é rodapé: é a informação que a pessoa
        precisa para decidir. A matriz de visibilidade do perfil público decide se ela
        APARECE na página; a imagem em si fica no bucket público, e é honesto dizer.
      */}
      <p className="text-xs text-muted-foreground">
        A foto fica guardada para aparecer no seu perfil público e nos cartões de equipe. Quem
        decide se ela aparece na página é o campo <strong>Foto</strong> do seu perfil público —
        removê-la aqui tira o arquivo do servidor.
      </p>

      <input
        ref={fileRef}
        type="file"
        aria-label="Sua foto"
        accept="image/png,image/jpeg,image/webp,image/avif"
        className="sr-only"
        onChange={handleFile}
      />

      <ConfirmDialog
        open={confirmOpen}
        tone="danger"
        title="Remover a sua foto?"
        description="A imagem sai da sua conta e do servidor. O perfil público e os cartões de equipe passam a mostrar as iniciais."
        confirmLabel="Remover foto"
        testId="account-avatar-remove-dialog"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          void handleRemove();
        }}
      />

      {feedback ? (
        <p
          role={feedback.tone === 'danger' ? 'alert' : 'status'}
          data-testid="account-avatar-feedback"
          className={`flex items-start gap-1.5 text-xs ${
            feedback.tone === 'danger' ? 'text-destructive' : 'text-success-strong'
          }`}
        >
          {feedback.tone === 'danger' ? (
            <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          ) : (
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          )}
          {feedback.message}
        </p>
      ) : null}
    </div>
  );
}
