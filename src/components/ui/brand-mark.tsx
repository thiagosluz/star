import { useId } from "react";

import { cn } from "@/lib/utils/cn";

/**
 * Nome canônico da plataforma.
 *
 * Mantido em constante única para que cabeçalhos públicos, casca autenticada,
 * metadados e rodapés não espalhem literais divergentes.
 */
export const PLATFORM_BRAND_NAME = "Koveno";

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SÍMBOLO OFICIAL DA MARCA KOVENO — "CONVERGÊNCIA"
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  ANATOMIA E REGRAS DO DESIGN.MD
 *  ─────────────────────────────────────────────────────────────────────────────
 *  • Pilar vertical esquerdo: a Instituição (base multi-tenant isolada por RLS).
 *  • Braços diagonais do "K": as duas trilhas (Ciência e Operação) convergindo.
 *  • Nó central: um "olho" de QR girado 45° (contorno + miolo), o ponto de
 *    encontro e validação (credenciamento / assinatura).
 *
 *  É o mesmo símbolo do app (koveno-mobile, `lib/core/theme/koveno_mark.dart`) e do
 *  ícone (`src/app/icon.svg`): ladrilho obsidiana, K claro e nó menta.
 *
 *  O componente é Server Component puro e não usa hexadecimal literal (preso pela
 *  catraca `tests/unit/design-system-guard.test.ts`): o corpo herda `currentColor`
 *  e o nó consome `--ef-brand-node` (menta escuro no claro, menta elétrico no
 *  escuro). Os braços são recortados por máscara sob o nó, então o símbolo funciona
 *  sobre qualquer fundo. `mono={true}` é a variante P&B 1-bit para PDF/ZPL.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function KovenoMark({
  className = "size-5",
  mono = false,
}: {
  className?: string;
  /** Variante monocromática 1-bit para impressão P&B (certificados PDF e crachás ZPL). */
  mono?: boolean;
}) {
  // Um id por instância: o mesmo símbolo aparece várias vezes na página.
  const maskId = `koveno-mark-${useId().replace(/:/g, "")}`;

  if (mono) {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={cn("shrink-0", className)}
      >
        <rect
          x="6"
          y="5"
          width="5.5"
          height="22"
          rx="1.8"
          fill="currentColor"
        />
        <path
          d="M15.5 14.2L23.2 6.2C24.1 5.2 25.8 5.9 25.8 7.3V11.2L19.8 17.2L15.5 14.2Z"
          fill="currentColor"
        />
        <path
          d="M15.5 17.8L19.8 14.8L25.8 20.8V24.7C25.8 26.1 24.1 26.8 23.2 25.8L15.5 17.8Z"
          fill="currentColor"
        />
        <rect
          x="13.2"
          y="13.6"
          width="4.8"
          height="4.8"
          rx="0.8"
          transform="rotate(45 15.6 16)"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <rect
          x="14.7"
          y="15.1"
          width="1.8"
          height="1.8"
          rx="0.3"
          transform="rotate(45 15.6 16)"
          fill="currentColor"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <defs>
        {/* Recorte do nó: os braços não aparecem sob o olho de QR, em qualquer fundo. */}
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="32"
          height="32"
        >
          <rect width="32" height="32" fill="white" />
          <rect
            x="12.4"
            y="12.8"
            width="6.4"
            height="6.4"
            rx="1.2"
            transform="rotate(45 15.6 16)"
            fill="black"
          />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        {/* Pilar esquerdo: Instituição / Base */}
        <rect x="6" y="5" width="5.5" height="22" rx="2" fill="currentColor" />
        {/* Braço superior: Ciência / Chamada */}
        <path
          d="M14.5 15.5L23.2 6.2C24.1 5.2 25.8 5.9 25.8 7.3V11C25.8 11.6 25.5 12.2 25.1 12.6L19.2 18.5L14.5 15.5Z"
          fill="currentColor"
        />
        {/* Braço inferior: Operação / Certificado */}
        <path
          d="M14.5 16.5L19.2 13.5L25.1 19.4C25.5 19.8 25.8 20.4 25.8 21V24.7C25.8 26.1 24.1 26.8 23.2 25.8L14.5 16.5Z"
          fill="currentColor"
          fillOpacity="0.82"
        />
      </g>
      {/* Nó central: olho de QR (contorno + miolo) */}
      <g transform="rotate(45 15.6 16)" className="text-[var(--ef-brand-node)]">
        <rect
          x="12.4"
          y="12.8"
          width="6.4"
          height="6.4"
          rx="1.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="14.4"
          y="14.8"
          width="2.4"
          height="2.4"
          rx="0.4"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}
