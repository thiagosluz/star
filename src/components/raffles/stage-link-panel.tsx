'use client';

import { useActionState } from 'react';
import { ExternalLink, Loader2, MonitorOff, MonitorPlay, ShieldCheck } from 'lucide-react';

import { bigscreenStateLabel } from '@/domain/raffles/raffle-screen-rules';

import { Alert, AppLink, Button, CopyButton } from '@/components/ui';
import type { BigscreenActionState } from '@/app/actions/bigscreen-actions';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  LINK DO PALCO E DA AUDITORIA (FASE 29)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O QR CODE FICA NA TELA DE SORTEIOS
 *  ─────────────────────────────────────────────────────────────────────────────
 *  No dia do evento ninguém vai digitar um UUID. O organizador abre esta tela, copia
 *  o endereço ou aponta a câmera do computador do telão para o QR — e é o MESMO
 *  endereço que ele testou antes do evento, porque o link existe desde a criação do
 *  sorteio. O QR é gerado no servidor (o projeto já usa `qrcode` nos certificados) e
 *  chega aqui como imagem: nenhuma chamada a serviço externo, nada do endereço
 *  saindo para terceiros.
 *
 *  O aviso do cofre não é decorativo: um telão sem compromisso de semente mostra o
 *  resultado, mas a conferência que ele promete não existe — e é melhor descobrir
 *  isso aqui, com a internet calma, do que no palco.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O INTERRUPTOR DO TELÃO MORA AQUI (FASE 51 · dívida E37)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  É esta a tela em que o organizador CONFERE o endereço antes do evento — então é
 *  aqui que ele precisa poder negar o acesso até decidir ligar o telão. O palco
 *  responde desde a criação do sorteio e anuncia o título do prêmio: quem
 *  descobrisse o link cedo demais veria o que ainda não devia.
 *
 *  Desligado, o endereço CONTINUA respondendo — com o aviso de que a organização
 *  desligou. Se virasse 404, o organizador não teria como distinguir "eu desliguei"
 *  de "o endereço está errado" na hora de testar.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export interface StageLinkRaffle {
  raffleId: string;
  title: string;
  status: 'DRAFT' | 'DRAWN' | 'CANCELED';
  stagePath: string;
  stageUrl: string;
  auditPath: string;
  auditUrl: string;
  qrDataUrl: string;
  /** Rodada em cartaz no telão: a preparada ou, sem pendente, a última apurada. */
  roundNumber: number | null;
  /** Prêmio anunciado nessa rodada, quando informado (FASE 30). */
  prizeTitle: string | null;
  seedCommitment: string | null;
  /** O telão está no ar? (E37) */
  bigscreenVisible: boolean;
}

type BigscreenAction = (
  prev: BigscreenActionState | null,
  formData: FormData,
) => Promise<BigscreenActionState>;

/**
 * O interruptor do telão: um formulário de servidor, como o resto da tela.
 *
 * Funciona SEM JavaScript (é um `<form>` com ação de servidor — o envio é um POST),
 * e quem decide é o serviço, que também grava a virada na trilha com autor e hora.
 */
function BigscreenSwitch({
  tenantSlug,
  eventId,
  raffleId,
  visible,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  raffleId: string;
  visible: boolean;
  action: BigscreenAction;
}) {
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <div
      className="space-y-2"
      data-testid={`stage-switch-${raffleId}`}
      data-bigscreen-visible={visible ? 'true' : 'false'}
    >
      <form action={formAction} className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="raffleId" value={raffleId} />
        <input type="hidden" name="visible" value={visible ? 'false' : 'true'} />

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${
            visible ? 'border-success/40 text-success-strong' : 'border-border text-muted-foreground'
          }`}
        >
          {visible ? <MonitorPlay className="size-3.5" aria-hidden /> : <MonitorOff className="size-3.5" aria-hidden />}
          {bigscreenStateLabel(visible)}
        </span>

        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={pending}
          data-testid={`stage-switch-submit-${raffleId}`}
        >
          {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {visible ? 'Desligar o telão' : 'Ligar o telão'}
        </Button>

        <span className="text-xs text-muted-foreground">
          {visible
            ? 'quem tem o endereço vê o sorteio ao vivo, com o prêmio anunciado.'
            : 'quem tem o endereço vê só o aviso de que a organização desligou.'}
        </span>
      </form>

      {state?.message ? (
        <Alert tone={state.ok ? 'success' : 'danger'} data-testid={`stage-switch-feedback-${raffleId}`}>
          <span>{state.message}</span>
        </Alert>
      ) : null}
    </div>
  );
}

/**
 * ─── ENDEREÇO EM UMA LINHA, NÃO EM CINCO ─────────────────────────────────────────────
 * O endereço inteiro quebrava em cinco linhas no celular. Quem projeta precisa COPIAR ou
 * ABRIR, não ler: a linha fica cortada com reticências e o endereço completo segue no
 * `title` e no botão de copiar.
 */
function LinkRow({
  label,
  value,
  path,
  testId,
  openTestId,
  icon,
}: {
  label: string;
  value: string;
  path: string;
  testId: string;
  openTestId: string;
  icon: 'stage' | 'audit';
}) {
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <AppLink
          href={path}
          target="_blank"
          className="inline-flex min-h-6 items-center gap-1 text-sm font-medium underline underline-offset-4"
          data-testid={openTestId}
        >
          {icon === 'stage' ? (
            <ExternalLink className="size-3.5" aria-hidden />
          ) : (
            <ShieldCheck className="size-3.5" aria-hidden />
          )}
          {label}
        </AppLink>
        <CopyButton value={value} data-testid={`${testId}-copy`} />
      </div>
      <code className="code-data block truncate text-xs text-muted-foreground" title={value} data-testid={`${testId}-value`}>
        {value}
      </code>
    </div>
  );
}

/**
 * O telão de UM sorteio, para morar dentro do cartão dele (FASE 195 · ADR-698): o
 * interruptor no topo, os dois endereços e o QR. O compromisso da rodada fica nos
 * detalhes técnicos — ele é prova, não instrução.
 */
export function StageBlock({
  raffle,
  tenantSlug,
  eventId,
  bigscreenAction,
}: {
  raffle: StageLinkRaffle;
  tenantSlug: string;
  eventId: string;
  bigscreenAction: BigscreenAction;
}) {
  return (
    <div
      className="space-y-3 rounded-lg border border-border bg-surface-low p-3"
      data-testid={`stage-link-${raffle.raffleId}`}
      data-stage-status={raffle.status}
    >
      <BigscreenSwitch
        tenantSlug={tenantSlug}
        eventId={eventId}
        raffleId={raffle.raffleId}
        visible={raffle.bigscreenVisible}
        action={bigscreenAction}
      />

      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1 space-y-3">
          <LinkRow
            label="Abrir o telão"
            value={raffle.stageUrl}
            path={raffle.stagePath}
            testId={`stage-url-${raffle.raffleId}`}
            openTestId={`open-stage-${raffle.raffleId}`}
            icon="stage"
          />
          <LinkRow
            label="Abrir a auditoria"
            value={raffle.auditUrl}
            path={raffle.auditPath}
            testId={`audit-url-${raffle.raffleId}`}
            openTestId={`open-audit-${raffle.raffleId}`}
            icon="audit"
          />
          {raffle.prizeTitle ? (
            <p className="text-xs text-muted-foreground">
              No telão{raffle.roundNumber === null ? '' : `, rodada ${raffle.roundNumber}`}:{' '}
              <strong className="font-medium text-foreground">{raffle.prizeTitle}</strong>
            </p>
          ) : null}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Compromisso da semente</summary>
            <p className="mt-1 break-all code-data">
              {raffle.roundNumber === null
                ? 'compromisso: sem rodada preparada'
                : `compromisso da rodada ${raffle.roundNumber}: ${
                    raffle.seedCommitment ?? 'sem compromisso (cofre de sementes não configurado)'
                  }`}
            </p>
          </details>
        </div>

        {/* O QR é para a câmera do computador da projeção: o endereço não é digitado. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={raffle.qrDataUrl}
          alt={`QR Code do telão do sorteio ${raffle.title}`}
          className="size-24 shrink-0 rounded-md border border-border bg-surface-lowest p-1 sm:size-28"
          data-testid={`stage-qr-${raffle.raffleId}`}
        />
      </div>
    </div>
  );
}

/**
 * Os telões que o histórico não mostra agora (filtro ou outra página). O endereço que vai
 * ser projetado não pode sumir porque a pessoa filtrou a lista — a garantia é da FASE 29.
 */
export function StageLinkPanel({
  raffles,
  tenantSlug,
  eventId,
  bigscreenAction,
}: {
  raffles: readonly StageLinkRaffle[];
  tenantSlug: string;
  eventId: string;
  bigscreenAction: BigscreenAction;
}) {
  if (raffles.length === 0) return null;

  return (
    <section className="space-y-3" aria-labelledby="telao-fora" data-testid="stage-links">
      <h2 id="telao-fora" className="flex items-center gap-2 text-sm font-semibold">
        <MonitorPlay className="size-4" aria-hidden />
        Telão de sorteios fora desta lista
      </h2>
      <ul className="space-y-3">
        {raffles.map((raffle) => (
          <li key={raffle.raffleId} className="space-y-2">
            <p className="text-sm font-medium">{raffle.title}</p>
            <StageBlock
              raffle={raffle}
              tenantSlug={tenantSlug}
              eventId={eventId}
              bigscreenAction={bigscreenAction}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
