import Link from 'next/link';
import { AlertTriangle, BadgeCheck, Ban, FileText, QrCode, ShieldCheck, XCircle } from 'lucide-react';

import { safeDecodeURIComponent } from '@/domain/shared/safe-decode';
import { PublicLegalLinks } from '@/components/privacy/public-legal-links';
import { ThemeChoice } from '@/components/theme/theme-choice';
import { PageHeader } from '@/components/ui';
import { PLATFORM_NAV_GROUP } from '@/components/shell/tenant-nav';
import { getPublicCertificate } from '@/lib/certificates/certificate-service';
import { CERTIFICATE_KIND_LABELS } from '@/domain/certificates/certificate-rules';
import { concordarPt } from '@/domain/shared/text-rules';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

export const metadata = { title: 'Validação de certificado' };
export const dynamic = 'force-dynamic';

/**
 * O rodapé de aparência desta página — nas DUAS respostas.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ELE É UMA FUNÇÃO LOCAL, E NÃO DUAS CÓPIAS DO `<footer>`
 * ─────────────────────────────────────────────────────────────────────────────
 *  A recusa não é um detalhe: código digitado errado, certificado revogado e
 *  documento expirado são o caminho MAIS comum de quem confere, e é uma página
 *  pública inteira (o portão de acessibilidade varre justamente ela). Deixá-la sem
 *  o controle seria dar a escolha só a quem acertou o código. O que muda entre as
 *  respostas é o conteúdo; o rodapé é o mesmo, e por isso ele existe uma vez aqui.
 */
function RodapeDeAparencia() {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6 text-muted-foreground">
      <PublicLegalLinks />
      <ThemeChoice variant="public" />
    </footer>
  );
}

const STATUS_STYLE: Record<string, { border: string; text: string; icon: typeof BadgeCheck }> = {
  VALID: { border: 'border-success/40', text: 'text-success-strong', icon: BadgeCheck },
  REVOKED: { border: 'border-destructive/50', text: 'text-destructive', icon: Ban },
  EXPIRED: { border: 'border-warning/50', text: 'text-warning-strong', icon: AlertTriangle },
  NOT_ISSUED: { border: 'border-warning/50', text: 'text-warning-strong', icon: AlertTriangle },
  NOT_FOUND: { border: 'border-destructive/50', text: 'text-destructive', icon: XCircle },
};

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  VALIDAÇÃO PÚBLICA DE CERTIFICADO
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  ESTA PÁGINA NÃO TEM LOGIN E NÃO TEM CONTEXTO DE INSTITUIÇÃO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Quem valida é, tipicamente, um TERCEIRO: um empregador, uma banca, um órgão de
 *  fomento. Exigir cadastro para conferir um documento destruiria o propósito da
 *  validação — e o código impresso no certificado é a credencial.
 *
 *  A leitura acontece pela policy `certificate_public_validation`, que libera
 *  exatamente a linha cujo código está na variável de sessão. Sem o código, nada é
 *  visível.
 *
 *  O que a página NÃO mostra: e-mail, documento, endereço, id interno. Mostra o
 *  que está IMPRESSO no certificado — nome, evento, carga horária, código e hash.
 *  Publicar mais do que o documento já expõe seria vazamento disfarçado de
 *  transparência.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function ValidateCertificatePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  const result = await getPublicCertificate(safeDecodeURIComponent(code) ?? '');

  if (!result.ok) {
    return (
      <main className="mx-auto max-w-2xl space-y-6 px-6 py-16">
        <PageHeader
          eyebrow={PLATFORM_NAV_GROUP}
          title="Validação de certificado"
        />

        <p className="rounded-lg border border-destructive/40 bg-card p-6 text-sm text-destructive">
          {result.message}
        </p>

        <RodapeDeAparencia />
      </main>
    );
  }

  const { verdict, certificate } = result;
  const style = STATUS_STYLE[verdict.status] ?? STATUS_STYLE.NOT_FOUND!;
  const Icon = style.icon;

  const countedActivities = certificate?.workloadBreakdown.filter((entry) => entry.counted) ?? [];

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-12">
      <PageHeader
        eyebrow={PLATFORM_NAV_GROUP}
        title="Validação de certificado"
      />

      <section
        className={`space-y-2 rounded-xl border ${style.border} bg-card p-6`}
        data-testid="validation-verdict"
        data-status={verdict.status}
      >
        <p className={`flex items-center gap-2 text-lg font-semibold ${style.text}`}>
          <Icon className="size-5" aria-hidden />
          {verdict.status === 'VALID' ? 'Certificado autêntico' : verdict.message}
        </p>

        {verdict.status === 'VALID' ? (
          <p className="text-sm text-muted-foreground">
            O documento confere com o registro da instituição e a assinatura digital foi verificada.
          </p>
        ) : null}
      </section>

      {certificate ? (
        <>
          <section className="space-y-3 rounded-xl border border-border bg-card p-6" data-testid="certificate-data">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Dados do documento
            </h2>

            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  Participante
                </dt>
                <dd className="text-sm font-medium" data-testid="certificate-recipient">
                  {certificate.recipientName}
                </dd>
              </div>

              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  Instituição
                </dt>
                <dd className="text-sm font-medium">{certificate.tenantName || '—'}</dd>
              </div>

              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Evento</dt>
                <dd className="text-sm font-medium">{certificate.eventTitle || '—'}</dd>
              </div>

              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  Carga horária
                </dt>
                <dd className="text-sm font-medium" data-testid="certificate-workload">
                  {certificate.workloadLabel}
                </dd>
              </div>

              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Tipo</dt>
                <dd className="text-sm font-medium">{CERTIFICATE_KIND_LABELS[certificate.kind]}</dd>
              </div>

              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Emissão</dt>
                <dd className="text-sm font-medium">
                  {certificate.issuedAt
                    ? certificate.issuedAt.toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE })
                    : '—'}
                </dd>
              </div>
            </dl>

            <p className="border-t border-border pt-3 text-sm text-muted-foreground">
              {certificate.bodyText}
            </p>
          </section>

          {countedActivities.length > 0 ? (
            <section
              className="space-y-2 rounded-xl border border-border bg-card p-6"
              data-testid="workload-breakdown"
            >
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Composição da carga horária
              </h2>
              <ul className="divide-y divide-border text-sm">
                {countedActivities.map((entry) => (
                  <li key={`${entry.activityId}-${entry.title}`} className="flex justify-between py-2">
                    <span className="truncate">{entry.title}</span>
                    <span className="code-data text-muted-foreground">
                      {entry.countedMinutes} min
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="space-y-2 rounded-xl border border-border bg-card p-6" data-testid="certificate-crypto">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Integridade e assinatura
            </h2>

            <p
              className={`flex items-center gap-2 text-sm ${
                certificate.signatureValid ? 'text-success-strong' : 'text-destructive'
              }`}
              data-testid="signature-status"
            >
              <ShieldCheck className="size-4" aria-hidden />
              {certificate.signatureValid
                ? `Assinatura ${certificate.signatureAlg} verificada (chave ${certificate.signatureKeyId}).`
                : 'A assinatura NÃO confere: o conteúdo pode ter sido alterado.'}
            </p>

            <p className="break-all code-data text-muted-foreground">
              SHA-256: {certificate.contentHash}
            </p>

            <p className="flex items-center gap-2 code-data text-muted-foreground">
              <QrCode className="size-3.5" aria-hidden />
              {certificate.validationCode}
            </p>

            <p className="text-xs text-muted-foreground">
              {concordarPt(`Validado ${certificate.validationCount} vez(es). Cada consulta é registrada.`)}
            </p>
          </section>

          {verdict.isUsable ? (
            <p className="flex flex-wrap items-center gap-3 text-sm">
              <a
                href={`/api/certificados/${certificate.validationCode}/arquivo`}
                data-testid="public-download"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground transition hover:opacity-90"
              >
                <FileText className="size-4" aria-hidden />
                Baixar o PDF
              </a>
              <span className="text-muted-foreground">
                O arquivo é servido por link assinado e temporário.
              </span>
            </p>
          ) : (
            <p className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive">
              Este documento <strong>não deve ser aceito</strong>: {verdict.message}
            </p>
          )}
        </>
      ) : null}

      <nav className="space-y-1 text-sm">
        {/*
          O caminho para a CONFERÊNCIA EM LOTE (dívida E7) fica aqui porque é aqui que
          quem confere chega: a pessoa valida um documento, percebe que tem uma pilha
          deles e precisa do próximo passo — colar a lista inteira. Sem este link, a tela
          de lote existiria sem porta de entrada.
        */}
        <p>
          <Link href="/validar/lote" className="font-medium underline underline-offset-4">
            Conferir vários certificados de uma vez (lista de até 50 códigos)
          </Link>
        </p>
        <p>
          <Link href="/" className="font-medium underline underline-offset-4">
            Ir para a página inicial
          </Link>
        </p>
      </nav>

      <RodapeDeAparencia />
    </main>
  );
}
