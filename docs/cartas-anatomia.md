# Anatomia da carta colecionável (Cartas · Fase 1)

A carta é a mesma na web e no app (`koveno-mobile`). Este documento é a régua
comum: mudou aqui, muda nos dois lados.

## Camadas

1. **Moldura** — o material diz a raridade. 5 px na web, 4 px lógicos no app.
2. **Miolo** — escuro nos dois temas (`#0b0f14`), como uma carta impressa.
3. **Janela da arte** — a imagem aparece **descoberta**. Sem imagem, é o gradiente
   da paleta da carta (`secondary` → `primary`, 160°).
4. **Foil** — arco-íris sobre a arte (`color-dodge`). Qualquer raridade pode ter.
5. **Rodapé** — nome, gemas (◆), número na coleção (`#005/008`) e nível (5 marcadores).

Carta não conquistada: a moldura aparece inteira; a arte fica cinza, escura e
desfocada (silhueta), com cadeado. A Mítica não gira enquanto é silhueta.

## Raridades

| Raridade | Gemas | Moldura (160°) | Gema |
|---|---|---|---|
| Comum | ◆ | `#9ca3af` → `#4b5563` 50% → `#6b7280` | `#cbd5e1` |
| Rara | ◆◆ | `#e2e8f0` → `#64748b` 45% → `#38bdf8` | `#7dd3fc` |
| Épica | ◆◆◆ | `#c084fc` → `#4c1d95` 50% → `#a78bfa` | `#d8b4fe` |
| Lendária | ◆◆◆◆ | `#fde68a` → `#b45309` 40% → `#fbbf24` 70% → `#92400e` | `#fcd34d` |
| Mítica | ◆◆◆◆◆ | prisma que gira (6 s/volta): `#ff6b9d` `#ffd36b` `#6bffb0` `#6bc8ff` `#c46bff` | `#ffffff` |

Com movimento reduzido (`prefers-reduced-motion` / "remover animações"), a
Mítica fica parada.

## Nível

O nível (1 a 5) sobe com a troca de repetidas. Os marcadores acesos usam a cor
da gema. A moldura ganha acabamento: filete na cor da gema a partir do nível 3,
filete cheio no 5.

## Número na coleção

Posição da carta na ordem do álbum (raridade, depois nome), sobre o total de
cartas visíveis. Secretas não descobertas ficam fora, como no progresso. A API
mobile manda `collectorNumber` e `collectionTotal` em cada carta.

## Onde está

| | Web (`star`) | App (`koveno-mobile`) |
|---|---|---|
| Regras | `src/domain/gamification/card-anatomy.ts` | `lib/core/theme/koveno_card_tiers.dart` |
| Cores | `--ef-card-*` em `src/app/globals.css` | `KovenoCardTiers` |
| Componente | `src/components/gamification/card-visual.tsx` | `CollectibleCardTile` |
| Teste | `tests/unit/cartas-anatomia.test.ts` | `test/cartas_anatomia_test.dart` |

## Brilho por raridade (Cartas · Fase 2)

Sobre a arte de toda carta conquistada vai o brilho da raridade. Ele segue a mão:
na web, a posição do ponteiro no palco 3D (`--ef-holo-x/y`, `--ef-holo-active`);
no app, a inclinação do celular (acelerômetro, relativa à pose em que a pessoa
segura o aparelho) somada ao arrasto do dedo no detalhe da carta.

| Raridade | Padrão |
|---|---|
| Comum | só o reflexo |
| Rara | linhas finas a 120° que acendem perto da luz |
| Épica | campo de estrelas, com leve paralaxe |
| Lendária | glitter dourado (tramas de passos primos) e uma faixa de ouro |
| Mítica | prisma arco-íris (`overlay`, para não lavar a arte) |

O foil é uma camada à parte, sobre qualquer raridade, e desliza com a luz.
Silhueta não brilha. Com movimento reduzido, a luz fica no centro e o sensor
do celular nem é ligado.

Animações escolhidas pela instituição (`art.animation`): `float` flutua devagar,
`pulse` pulsa o brilho da paleta, `shimmer` passa uma faixa de luz pela arte.

| | Web | App |
|---|---|---|
| Brilho | `.koveno-card-shine` em `globals.css` | `RarityShinePainter` |
| Inclinação | `HoloCard` | `CardTiltScope` (`card_tilt.dart`) |
| Teste | `tests/componentes/cartas-brilho.test.tsx` | `test/cartas_brilho_test.dart` |
