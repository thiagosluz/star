/**
 * O zod testa se pode compilar código (`Function('')`) e, se não puder, interpreta. Sob a
 * política de conteúdo o teste sempre falha e vira uma violação por página: desligado, o
 * relatório volta a mostrar só o que interessa (FASE 169 · ADR-593).
 */
import { config } from 'zod/v4/core';

config({ jitless: true });
