'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ImageUp, Loader2, Trash2 } from 'lucide-react';

import { Field, TextareaField } from '@/components/admin/admin-form';
import { uploadAssetFile, type AssetUploadAction } from '@/components/admin/asset-upload';
import { ImageCropDialog } from '@/components/admin/image-crop-dialog';
import { Button, Input, MediaImage, toast } from '@/components/ui';
import {
  ASSET_RECOMMENDED_DIMENSIONS,
  IMAGE_ACCEPT_ATTRIBUTE,
  MAX_IMAGE_BYTES,
  formatBytes,
  webpSavingsLabel,
} from '@/domain/events/image-rules';
import { slugifyTitle } from '@/domain/events/schedule-ux-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  OS CAMPOS DA CARTA QUE PRECISAM DE ESTADO
 *
 *  O resto do formulário (`card-form-fields.tsx`) é servidor. Aqui ficam o nome que
 *  gera o identificador, os textos com contador, o envio de imagem com recorte e o
 *  bloco recolhido que se abre sozinho quando há erro dentro dele.
 *
 *  Todo campo daqui ouve o `reset` do formulário: depois de "Carta criada", o painel
 *  limpa os campos nativos — sem isto, a imagem e o identificador da carta anterior
 *  ficariam para a próxima.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
function useFormReset(anchor: React.RefObject<HTMLElement | null>, onReset: () => void) {
  const latest = useRef(onReset);
  useEffect(() => {
    latest.current = onReset;
  });
  useEffect(() => {
    const form = anchor.current?.closest('form');
    if (!form) return;
    const handle = () => latest.current();
    form.addEventListener('reset', handle);
    return () => form.removeEventListener('reset', handle);
  }, [anchor]);
}

/** Nome primeiro; o identificador acompanha o nome até alguém escrever nele. */
export function CardIdentityFields({ name: initialName, slug: initialSlug }: { name?: string; slug?: string }) {
  const editing = Boolean(initialSlug);
  const anchor = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(initialName ?? '');
  const [slug, setSlug] = useState(initialSlug ?? '');
  const [touched, setTouched] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  useFormReset(anchor, () => {
    setName(initialName ?? '');
    setSlug(initialSlug ?? '');
    setTouched(false);
    setUnlocked(false);
  });

  return (
    <div ref={anchor} className="grid gap-4 sm:grid-cols-2">
      <Field
        label="Nome"
        name="name"
        required
        placeholder="Guardião do Método"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          if (!editing && !touched) setSlug(slugifyTitle(event.target.value));
        }}
        hint="Até umas 30 letras cabe inteiro na carta."
      />

      {editing && !unlocked ? (
        <div className="space-y-1.5 text-sm font-medium text-foreground">
          <p>Identificador</p>
          <input type="hidden" name="slug" value={slug} />
          <div className="flex min-h-11 flex-wrap items-center gap-3">
            <span className="code-data min-w-0 truncate" data-testid="card-slug-locked">
              {slug}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => setUnlocked(true)} data-testid="card-slug-unlock">
              Alterar
            </Button>
          </div>
          <p className="text-xs font-normal text-muted-foreground">É o endereço da carta no álbum.</p>
        </div>
      ) : (
        <Field
          label="Identificador"
          name="slug"
          required
          placeholder="guardiao-do-metodo"
          value={slug}
          onChange={(event) => {
            setSlug(event.target.value);
            // Apagou tudo: volta a acompanhar o nome.
            setTouched(event.target.value !== '');
          }}
          hint={
            editing
              ? 'Mudar troca o endereço da carta: quem guardou o link antigo não a encontra mais.'
              : 'É o endereço da carta. Preenchido pelo nome; mude só se precisar.'
          }
        />
      )}
    </div>
  );
}

/** Caixa de texto que diz quanto cabe. O limite é de leitura: o verso da carta é pequeno. */
export function CountedTextarea({
  label,
  name,
  defaultValue,
  placeholder,
  hint,
  maxLength,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  placeholder: string;
  hint: string;
  maxLength: number;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const initial = defaultValue ?? '';
  const [length, setLength] = useState(initial.length);
  useFormReset(anchor, () => setLength(initial.length));
  /** Texto antigo maior que o limite continua editável: não se corta o que já foi gravado. */
  const limit = Math.max(maxLength, initial.length);

  return (
    <div ref={anchor}>
      <TextareaField
        label={label}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        rows={3}
        maxLength={limit}
        onChange={(event) => setLength(event.target.value.length)}
        hint={`${hint} ${length}/${limit}`}
      />
    </div>
  );
}

/** Regras que quase nunca mudam. Abre sozinho se o navegador recusar um campo de dentro. */
export function AdvancedFields({
  title,
  description,
  defaultOpen,
  children,
}: {
  title: string;
  description: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details
      ref={ref}
      open={defaultOpen}
      className="rounded-lg border border-border p-4"
      data-testid="card-advanced"
      onInvalidCapture={() => {
        // Campo inválido num bloco fechado bloqueia o envio sem dizer nada.
        if (ref.current) ref.current.open = true;
      }}
    >
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        {title}
        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{description}</span>
      </summary>
      <div className="pt-4">{children}</div>
    </details>
  );
}

export interface CardUploadActions {
  request: AssetUploadAction;
  confirm: AssetUploadAction;
}

/**
 * A imagem da carta: escolher o arquivo abre o recorte na proporção certa, e aplicar o
 * recorte já envia. O acervo da instituição e o endereço externo continuam possíveis.
 */
export function CardImageField({
  label,
  name,
  target,
  initialUrl,
  hint,
  tenantSlug,
  upload,
  library,
}: {
  label: string;
  name: string;
  target: 'CARD_ART' | 'CARD_BACK';
  initialUrl: string | null;
  hint: string;
  tenantSlug: string;
  upload?: CardUploadActions;
  library: readonly { value: string; label: string }[];
}) {
  const spec = ASSET_RECOMMENDED_DIMENSIONS[target];
  const valueRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLFieldSetElement>(null);
  const [url, setUrl] = useState(initialUrl ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFormReset(anchor, () => {
    setUrl(initialUrl ?? '');
    setFile(null);
    setError(null);
  });

  /** Estado do React não gera evento no DOM: a prévia e o aviso de saída ouvem o formulário. */
  function change(next: string) {
    flushSync(() => setUrl(next));
    valueRef.current?.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function closeCrop() {
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function send(cropped: File) {
    closeCrop();
    if (!upload) return;
    setUploading(true);
    setError(null);
    const result = await uploadAssetFile({
      file: cropped,
      tenantSlug,
      target,
      requestUploadAction: upload.request,
      confirmUploadAction: upload.confirm,
    });
    setUploading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    change(result.url);
    const savings = webpSavingsLabel(result.sourceBytes, result.sizeBytes);
    toast.success(savings ? `${label} enviada (${savings}). Salve a carta para valer.` : `${label} enviada. Salve a carta para valer.`);
  }

  return (
    <fieldset ref={anchor} className="min-w-0 space-y-3 rounded-lg border border-border p-4" data-testid={`card-image-${target}`}>
      <legend className="px-1 text-sm font-medium text-foreground">{label}</legend>
      <input ref={valueRef} type="hidden" name={name} value={url} data-testid={`card-image-${target}-value`} />

      <div className="flex gap-4">
        <div
          className="flex w-24 shrink-0 items-center self-start justify-center overflow-hidden rounded-md border border-border bg-muted text-center text-xs text-muted-foreground"
          style={{ aspectRatio: String(spec.aspectRatio) }}
        >
          <MediaImage src={url} alt={`${label} atual`} sizes="6rem" className="size-full object-cover" fallback="Sem imagem" />
        </div>
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">{hint}</p>
          {upload ? (
            <p className="text-xs text-muted-foreground">
              {spec.width} × {spec.height} px ({spec.ratioLabel}), até {formatBytes(MAX_IMAGE_BYTES[target])}. Você ajusta o
              recorte antes de enviar.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {upload ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                data-testid={`card-image-${target}-pick`}
              >
                {uploading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ImageUp className="size-3.5" aria-hidden />}
                {uploading ? 'Enviando…' : url ? 'Trocar imagem' : 'Enviar imagem'}
              </Button>
            ) : null}
            {url ? (
              <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => change('')}>
                <Trash2 className="size-3.5" aria-hidden />
                Remover
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_ACCEPT_ATTRIBUTE}
        className="hidden"
        aria-label={`Arquivo: ${label}`}
        data-testid={`card-image-${target}-file`}
        onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
      />

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {library.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none hover:text-foreground">Escolher do acervo</summary>
          <ul className="mt-2 grid max-h-48 grid-cols-4 gap-2 overflow-y-auto p-1">
            {library.map((item) => (
              <li key={item.value}>
                <button
                  type="button"
                  onClick={() => change(item.value)}
                  aria-pressed={item.value === url}
                  title={item.label}
                  className="block aspect-square w-full overflow-hidden rounded-md border border-border aria-pressed:ring-2 aria-pressed:ring-primary"
                >
                  <MediaImage src={item.value} alt={item.label} sizes="5rem" className="size-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">Usar um endereço da internet</summary>
        <div className="space-y-1.5 pt-2">
          <Input
            value={url}
            onChange={(event) => change(event.target.value)}
            placeholder="https://…"
            aria-label={`Endereço: ${label}`}
          />
          <p>Imagem de fora do Koveno não aparece na imagem para story. Prefira enviar o arquivo.</p>
        </div>
      </details>

      {file ? (
        <ImageCropDialog file={file} title={label} spec={spec} onApply={(cropped) => void send(cropped)} onClose={closeCrop} />
      ) : null}
    </fieldset>
  );
}
