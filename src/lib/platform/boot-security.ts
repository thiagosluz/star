import { decideBoot, type BootProcess } from '@/domain/platform/boot-security-rules';
import { isEmailDeliveryConfigured } from '@/domain/communication/email-rules';
import { logger } from '@/lib/observability/logger';

/** Aplica a decisão de subida (FASE 168 · ADR-585). O porquê está no domínio. */
export function enforceBootSecurity(processKind: BootProcess): void {
  const decision = decideBoot(process.env, processKind);

  if (processKind === 'web' && process.env.NODE_ENV === 'production' && !process.env.TRUSTED_PROXY_HOPS?.trim()) {
    logger.warn('[segurança] TRUSTED_PROXY_HOPS não definida: auditoria e limites ficam sem IP de cliente');
  }

  if (
    process.env.NODE_ENV === 'production' &&
    !isEmailDeliveryConfigured(process.env) &&
    process.env.ALLOW_INSECURE_LOCAL !== 'true'
  ) {
    logger.warn(
      '[segurança] e-mail operando em driver log em produção: defina EMAIL_DRIVER=resend e RESEND_API_KEY para entregas reais',
    );
  }

  if (decision.action === 'ALLOW') return;

  if (decision.action === 'ALLOW_INSECURE_LOCAL') {
    logger.warn('[segurança] subindo com configuração de desenvolvimento (ALLOW_INSECURE_LOCAL em endereço local)', {
      process: processKind,
      problems: decision.problems,
    });
    return;
  }

  logger.error('[segurança] subida RECUSADA', {
    process: processKind,
    problems: decision.problems,
    help: 'Defina os segredos no ambiente. Em máquina local: ALLOW_INSECURE_LOCAL=true com APP_URL em localhost ou lvh.me.',
  });
  process.exit(1);
}
