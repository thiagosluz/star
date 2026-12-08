import { AppLink as Link } from '@/components/ui/app-link';
import { AlertTriangle, Lightbulb } from 'lucide-react';

import type { HelpBlock, HelpInline } from '@/domain/help/help-markdown-rules';
import { resolveHelpLink } from '@/domain/help/help-rules';
import { cn } from '@/lib/utils/cn';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O CORPO DO ARTIGO — nó por nó, sem HTML pronto (FASE 189 · ADR-681)
 *
 *  Sem diretiva: a página do artigo (servidor) e o painel "?" (cliente) desenham com
 *  o MESMO componente, e o passo lido no painel é idêntico ao da central.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export interface HelpLinkContext {
  /** Onde moram os artigos: `/ajuda` (público) ou `/t/<slug>/ajuda`. */
  basePath: string;
  /** A instituição da pessoa; `null` na ajuda pública. */
  tenantSlug: string | null;
}

/** Endereço da captura gerada por `npm run ajuda:capturas`. */
export function helpCaptureSrc(id: string): string {
  return `/ajuda/capturas/${id}.jpg`;
}

function Inlines({ inlines, context }: { inlines: readonly HelpInline[]; context: HelpLinkContext }) {
  return (
    <>
      {inlines.map((inline, index) => {
        switch (inline.kind) {
          case 'strong':
            return (
              <strong key={index} className="font-semibold text-foreground">
                {inline.text}
              </strong>
            );
          case 'code':
            return (
              <kbd key={index} className="rounded border border-border bg-surface-low px-1.5 py-0.5 font-sans text-xs font-medium text-foreground">
                {inline.text}
              </kbd>
            );
          case 'link': {
            const href = resolveHelpLink(inline.href, {
              articleHref: (slug) => `${context.basePath}/${slug}`,
              tenantSlug: context.tenantSlug,
            });
            // Sem destino possível (tela da instituição na ajuda pública): fica o texto.
            if (!href) return <span key={index}>{inline.text}</span>;
            return (
              <Link key={index} href={href} className="font-medium text-brand underline underline-offset-4">
                {inline.text}
              </Link>
            );
          }
          default:
            return <span key={index}>{inline.text}</span>;
        }
      })}
    </>
  );
}

function Capture({ id, alt, compact }: { id: string; alt: string; compact: boolean }) {
  return (
    <figure className={cn('overflow-hidden rounded-lg border border-border bg-surface-low', compact ? 'mt-2' : 'mt-3')}>
      {/* eslint-disable-next-line @next/next/no-img-element -- captura estática em /public, já gerada em JPEG no tamanho certo */}
      <img
        src={helpCaptureSrc(id)}
        alt={alt}
        width={1280}
        height={800}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
        data-testid="help-capture"
        data-capture={id}
      />
      {alt && !compact ? (
        <figcaption className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{alt}</figcaption>
      ) : null}
    </figure>
  );
}

export function HelpBlocks({
  blocks,
  context,
  compact = false,
}: {
  blocks: readonly HelpBlock[];
  context: HelpLinkContext;
  /** No painel "?": letra menor e títulos de seção como subtítulos. */
  compact?: boolean;
}) {
  return (
    <div className={cn('space-y-4 text-foreground', compact ? 'text-sm' : 'text-body-lg')}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'heading':
            return block.level === 2 && !compact ? (
              <h2 key={index} id={block.id} className="scroll-mt-24 border-t border-border pt-6 font-display text-title text-foreground first:border-t-0 first:pt-0">
                {block.text}
              </h2>
            ) : (
              <h3 key={index} id={compact ? undefined : block.id} className="pt-2 font-display text-body-lg font-semibold text-foreground">
                {block.text}
              </h3>
            );
          case 'paragraph':
            return (
              <p key={index} className="leading-relaxed text-on-surface-variant">
                <Inlines inlines={block.inlines} context={context} />
              </p>
            );
          case 'image':
            return <Capture key={index} id={block.id} alt={block.alt} compact={compact} />;
          case 'callout': {
            const Icon = block.tone === 'atencao' ? AlertTriangle : Lightbulb;
            return (
              <div
                key={index}
                role="note"
                className={cn(
                  'flex gap-3 rounded-lg border p-3 leading-relaxed',
                  block.tone === 'atencao' ? 'border-warning/50 bg-warning-soft' : 'border-border bg-surface-low',
                )}
              >
                <Icon className={cn('mt-0.5 size-4 shrink-0', block.tone === 'atencao' ? 'text-warning-strong' : 'text-brand')} aria-hidden />
                <p className="text-foreground">
                  <Inlines inlines={block.inlines} context={context} />
                </p>
              </div>
            );
          }
          case 'list':
            if (!block.ordered) {
              return (
                <ul key={index} className="list-disc space-y-2 pl-5 leading-relaxed text-on-surface-variant marker:text-muted-foreground">
                  {block.items.map((item, itemIndex) => (
                    <li key={itemIndex}>
                      <Inlines inlines={item.inlines} context={context} />
                      {item.image ? <Capture id={item.image.id} alt={item.image.alt} compact={compact} /> : null}
                    </li>
                  ))}
                </ul>
              );
            }
            // Passos: o número é DADO (`start`) e vem no círculo, não no marcador do navegador.
            return (
              <ol key={index} className="space-y-4" start={block.start} data-testid="help-steps">
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex} className="flex gap-3">
                    <span
                      aria-hidden
                      className={cn(
                        'flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground',
                        compact ? 'size-6 text-xs' : 'size-7 text-sm',
                      )}
                    >
                      {block.start + itemIndex}
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5 leading-relaxed">
                      <span className="sr-only">Passo {block.start + itemIndex}: </span>
                      <Inlines inlines={item.inlines} context={context} />
                      {item.image ? <Capture id={item.image.id} alt={item.image.alt} compact={compact} /> : null}
                    </div>
                  </li>
                ))}
              </ol>
            );
        }
      })}
    </div>
  );
}
