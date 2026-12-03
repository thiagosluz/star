/**
 * O zod testa se pode compilar código (`Function('')`) e, se não puder, interpreta. Sob a
 * política de conteúdo o teste sempre falha e vira uma violação por página: desligado, o
 * relatório volta a mostrar só o que interessa (FASE 169 · ADR-593).
 */
import { config } from 'zod/v4/core';

import { reportClientError } from '@/components/shell/report-client-error';

config({ jitless: true });

window.addEventListener('error', (event) => {
  // Falha de carga de imagem ou script não traz o erro, e extensão de terceiro também não.
  if (event.error) reportClientError(event.error);
});
window.addEventListener('unhandledrejection', (event) => reportClientError(event.reason));
