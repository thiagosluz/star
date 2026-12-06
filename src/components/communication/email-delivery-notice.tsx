import { Alert } from '@/components/ui';

/**
 * ─── O AVISO FALA COM QUEM LÊ (FASE 183 · ADR-650) ─────────────────────────
 *  A tela de Comunicação é do dono da instituição, não de quem opera o servidor.
 *  O aviso dizia "defina EMAIL_DRIVER=resend e RESEND_API_KEY" — instrução que a
 *  pessoa não tem como seguir. Agora ele diz o que acontece (os e-mails não chegam)
 *  e o que fazer (falar com o suporte); o nome das variáveis fica recolhido, para
 *  quem dá suporte.
 */
export function EmailDeliveryNotice({
  driver,
  sandbox,
  from,
}: {
  driver: string;
  sandbox: boolean;
  from: string;
}) {
  if (driver === 'log') {
    return (
      <Alert tone="warning" title="Os e-mails não estão saindo" data-testid="communication-driver-notice">
        As mensagens desta instituição ficam registradas aqui, mas{' '}
        <strong className="font-medium">não chegam a ninguém</strong>. Avise o suporte da plataforma.
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer">Detalhe para o suporte</summary>
          <p className="mt-1">
            O envio está no modo de registro (<code className="code-data">EMAIL_DRIVER=log</code>). Para
            enviar de verdade: <code className="code-data">EMAIL_DRIVER=resend</code> e{' '}
            <code className="code-data">RESEND_API_KEY</code>.
          </p>
        </details>
      </Alert>
    );
  }
  if (driver === 'resend' && sandbox) {
    return (
      <Alert tone="warning" title="Só um endereço recebe os e-mails" data-testid="communication-sandbox-notice">
        O envio está ligado, mas o remetente ainda é o de teste: os e-mails só chegam ao endereço dono da
        conta de envio. Os demais voltam e aparecem em <strong className="font-medium">Falhas</strong>. Avise o
        suporte da plataforma.
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer">Detalhe para o suporte</summary>
          <p className="mt-1">
            Remetente atual: <code className="code-data">{from}</code> (teste do Resend). Verifique um domínio em
            resend.com/domains e troque <code className="code-data">EMAIL_FROM</code>.
          </p>
        </details>
      </Alert>
    );
  }
  return null;
}
