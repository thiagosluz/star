# FASE 163 — Crachá Virtual com Verso Personalizável e Giro 3D (`Event.settings.badgeBack`)

## 1. Sumário Executivo

Esta fase transforma o crachá virtual (`/t/[slug]/meu-cracha`) em um cartão interativo com frente e verso giratório em 3D (`rotateY(180deg)`), preservando a frente 100% focada na leitura rápida do QR Code na portaria e oferecendo ao organizador um espaço personalizável no verso — inspirado nas cartas colecionáveis da plataforma — com arte própria, efeito foil, Wi-Fi do evento (com cópia de senha em 1 clique), avisos rápidos e patrocinador master.

### Entregas

| Área | Artefato | Finalidade |
|---|---|---|
| Domínio | `src/domain/events/badge-back-rules.ts` | `readEventBadgeBack` (fail-open), `sanitizeBadgeBackInput` (sanitização de URL + clamp + fallback), `hasBadgeBackContent` e 3 estilos (`THEME_GRADIENT`, `CUSTOM_ART`, `MINIMAL`) |
| Aplicação | `src/lib/events/badge-back-service.ts`, `src/app/actions/badge-back-actions.ts`, `credential-service.ts`, `catalog-service.ts` | Persistência em `Event.settings.badgeBack` (sem migração de schema, com trilha `UPDATE`) e exposição sem query extra em `OwnCredential` e `AdminEventDetail` |
| Estilo 3D | `src/app/globals.css` | `.badge-flip-scene`, `.badge-flip-card`, `.badge-flip-face`, `.badge-flip-back` e `.badge-foil-sheen`, com fallback completo para `prefers-reduced-motion: reduce` |
| UI | `src/components/credentials/badge-back-face.tsx`, `own-badge.tsx`, `src/components/admin/event-badge-back-panel.tsx`, `dados/page.tsx`, `meu-cracha/page.tsx` | Renderizador único do verso (com `<MediaImage />` + `<CopyButton />`), giro 3D em `/meu-cracha` e painel de personalização com prévia ao vivo em `/dados#cracha-verso` |
| Testes | `tests/unit/f163-verso-cracha-virtual-3d.test.ts` (5), `tests/e2e/f163-verso-cracha-virtual.spec.ts` (1) | Regras puras, catracas CSS/UI e E2E real configurando o verso, girando em `/meu-cracha` e copiando a senha do Wi-Fi com Toast global |

### Números da fase

- **Arquivos criados:** 7 (1 domínio, 1 serviço, 1 Server Action, 2 componentes UI, 1 unitário, 1 E2E — além deste documento)
- **Arquivos alterados:** 6 (`credential-service.ts`, `catalog-service.ts`, `globals.css`, `own-badge.tsx`, `meu-cracha/page.tsx`, `dados/page.tsx`) + índices (`AGENTS.md`, `README.md`, `docs/fases-historico.md`, `tests/unit/f79-fases-no-arquivo-certo.test.ts`)
- **Migrações Prisma:** 0
- **Testes adicionados:** +5 Vitest (unitários) + 1 Playwright E2E
- **ADRs:** `ADR-572` … `ADR-573`

---

## 2. O Problema Mais Difícil da Fase

Equilibrar o efeito visual chamativo do verso (giro 3D, arte personalizada e foil estilo cartas) com duas restrições reais do dia do evento:
1. **Zero fricção na portaria:** ao abrir `/meu-cracha`, a frente com o QR Code precisa aparecer sempre primeiro (`data-flipped="false"`), e eventos que não configuram o verso não exibem botão de virar à toa.
2. **Acessibilidade e conforto visual:** `prefers-reduced-motion: reduce` desliga o giro 3D e o brilho animado, fazendo troca limpa entre faces sem causar tontura, além de manter apenas tokens semânticos do design system (`f61` + `design-system-guard`).

---

## 3. Decisões Técnicas

- **Persistência em `Event.settings.badgeBack`:** mesma estratégia *fail-open* e sem migração de banco da FASE 158 (`Event.settings.modules`), preservando todas as demais chaves do JSON.
- **Renderizador único (`<BadgeBackFace />`):** garante fidelidade total entre a prévia ao vivo no painel do organizador (`/dados#cracha-verso`) e o crachá real no celular do participante (`/meu-cracha`).
- **Wi-Fi acionável com `<CopyButton />`:** ao tocar em *"Copiar senha"* no verso do crachá, dispara automaticamente o Toast global acessível da FASE 160 (*"Senha do Wi-Fi copiada."*).

---

## 4. ADRs

### ADR-572 — Verso Personalizável do Crachá Virtual em `Event.settings.badgeBack` (Zero Migração, Fail-Open)

- **Contexto:** O crachá virtual precisava de personalização visual e utilidades de bolso (Wi-Fi, avisos, patrocinador) sem impactar a frente operacional do QR Code nem exigir migração de tabela.
- **Decisão:** Armazenar `BadgeBackConfig` em `Event.settings.badgeBack` com leitor fail-open (`enabled: false` por padrão), sanitização de URLs via `sanitizeMediaImageSrc` e auditoria `UPDATE` em `saveEventBadgeBack`.
- **Consequências:** Eventos existentes seguem intocados até o organizador ativar o verso; zero consulta adicional ao Postgres em `/meu-cracha` e `/dados`.

### ADR-573 — Giro 3D Acessível (`rotateY(180deg)`) com Fallback `prefers-reduced-motion` e Prévia Única

- **Contexto:** Efeitos 3D mal construídos quebram acessibilidade, causam conflito em leitores de tela e duplicam marcação entre preview e produção.
- **Decisão:** Implementar `.badge-flip-scene`/`.badge-flip-card` em `globals.css` com fallback estático em `@media (prefers-reduced-motion: reduce)`, controle explícito `aria-hidden` por face e componente único `<BadgeBackFace />` reutilizado em `/meu-cracha` e `/dados#cracha-verso`.
- **Consequências:** UX tátil no mobile, 100% acessível por teclado/leitor de tela e manutenção em um único componente.

---

## 5. Lições Aprendidas

| Sintoma | Causa Raiz | Correção |
|---|---|---|
| `TS2352` ao converter `{ ...previousSettings, badgeBack: sanitized }` para `Prisma.InputJsonValue` | Interface `BadgeBackConfig` não tem assinatura de índice exigida diretamente por `InputJsonObject` | Conversão explícita via `as unknown as Prisma.InputJsonValue` após sanitização completa em `sanitizeBadgeBackInput` |

---

## 6. Evidência de Verificação

- `npm run typecheck`: **0 erros**
- `npm run lint`: **0 erros** (1 warning pré-existente em `.dsh-analysis/forms.mjs`)
- `npx vitest run f163 + design-system-guard + f61-varredura-escuro + f96 + f79 + f119`: **100% verde**
- `docker compose --profile app up -d --build web`: build Next.js 16 + container `eventflow-web` saudáveis
- `npx playwright test tests/e2e/f163-verso-cracha-virtual.spec.ts`: **1/1 passando** (personalização em `/dados#cracha-verso`, giro 3D em `/meu-cracha`, cópia de senha do Wi-Fi com Toast e retorno ao QR)

---

## 7. Comandos Operacionais

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/f163-verso-cracha-virtual-3d.test.ts tests/unit/f79-fases-no-arquivo-certo.test.ts tests/unit/f119-previa-api-paginacao-midia-modularizacao-e-dividas.test.ts
docker compose --profile app up -d --build web
npx playwright test tests/e2e/f163-verso-cracha-virtual.spec.ts
```

---

## 8. Dívidas Técnicas e Pontos de Atenção

- Nenhuma dívida nova aberta; **36 dívidas abertas** mantidas (avança sobre a frente visual da E42 para o crachá virtual).

---

## 9. Checklist de Aceite

- [x] Domínio puro `badge-back-rules.ts` com 3 estilos, sanitização de URLs e fail-open
- [x] Serviço + Server Action com auditoria `UPDATE` e zero migração de banco
- [x] Giro 3D acessível com fallback `prefers-reduced-motion` em `globals.css`
- [x] `<BadgeBackFace />` único em `/meu-cracha` e prévia ao vivo em `/dados#cracha-verso`
- [x] Testes unitários (`f163`: 5) e E2E (`f163`: 1) verdes contra o container `web` reconstruído
- [x] `AGENTS.md` (< 64.800 bytes), `README.md`, `docs/fases-historico.md` e `f79` sincronizados
