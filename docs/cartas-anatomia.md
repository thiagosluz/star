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

## O momento de ganhar (Cartas · Fase 3)

Cada concessão de carta — nova ou repetida — soma 1 em `UserCard.toReveal`. O
álbum devolve, em cada carta, `reveal: { copies, foil, isNew }` enquanto houver
cópia não vista, e a revelação em tela cheia abre:

- **Web:** ao abrir o álbum (`/cartas`). O aviso da central de notificações e o
  e-mail "Carta conquistada" levam para lá enquanto a carta não foi vista.
- **App:** assim que chega uma resposta da rede com carta a revelar — ao abrir o
  app, ao voltar do segundo plano e ao sair da aba do crachá (o credenciamento
  acontece com o crachá aberto).

A carta chega virada; o verso carrega na cor da raridade e gira sozinho. A
ordem vai da menos à mais rara, a holográfica depois da comum.

| Raridade | Espera | Ao girar |
|---|---|---|
| Comum | 0,5 s | vibração leve |
| Rara | 0,75 s | vibração média |
| Épica | 1 s | explosão de luz e confete · vibração forte |
| Lendária | 1,4 s | + raios dourados · o verso treme e o celular pulsa · 2 vibrações |
| Mítica | 1,8 s | + raios em arco-íris · 3 vibrações |

Fechar — "Ver no álbum", "Pular", Esc ou o voltar do Android — marca TODAS como
vistas (`markCardsRevealed`; no app, `POST …/gamificacao/cartas/revelar`). No
app, se a tela sair sem a pessoa fechar (o roteador trocou a página de baixo),
nada é marcado e a revelação volta. A troca de repetidas por holográfica não
entra na fila: quem troca está vendo a carta.

Movimento reduzido: sem espera, giro, explosão nem raios — a frente aparece
direto. A vibração do app continua (não é movimento na tela).

Push no celular ainda não existe (o star não tem FCM): o aviso fora do app é o
e-mail.

| | Web | App |
|---|---|---|
| Regras | `src/domain/gamification/card-reveal.ts` | `lib/features/participant/domain/card_reveal.dart` |
| Tela | `src/components/gamification/card-reveal.tsx` | `card_reveal_screen.dart` |
| Teste | `tests/{unit,componentes,integration}/cartas-revelacao.*` | `test/cartas_revelacao_test.dart` |

## Coleções e compartilhamento (Fase 4)

**Coleção por evento.** O evento que tem uma carta-bônus (`COLLECTION_COMPLETE`,
F180) vira coleção: "Congresso 2026 — 3 de 8", com a barra, o que falta e o
prêmio de quem completa. Web e app mostram os mesmos textos; o app recebe as
coleções em `album.collections` (`GET …/gamificacao`).

**Imagem para story.** A carta compartilhada tem uma imagem 9:16 (1080×1920) em
`/t/[tenantSlug]/carta/[token]/story`: a carta na anatomia da tela, com um quadro
congelado do brilho (o reflexo e, na foil, a faixa arco-íris), quem conquistou,
o evento e a marca Koveno. Ela segue a porta do link: revogou, a imagem some; o
nome é o da régua pública; o evento só aparece se for público. Na web, o botão
"Imagem para story" abre a folha de compartilhar do celular com o arquivo (ou
baixa a imagem no computador). No app, compartilhar a carta já manda a imagem
junto com o link.

A prévia do link (`opengraph-image.tsx`) usa a mesma carta desenhada
(`CardImageFigure` em `src/lib/gamification/card-image.tsx`).

**As cores da imagem são as do CSS.** O desenhista do `next/og` não lê variáveis
CSS: as cores estão em `src/domain/gamification/card-image-colors.ts`, e
`design-system-guard.test.ts` confere que batem com os tokens `--ef-card-*`.

**Destacadas no perfil público.** As três cartas destacadas aparecem no tamanho do
álbum, com a paleta, a foil e o nível de verdade.

| | Web | App |
|---|---|---|
| Coleções | `album-collections.tsx` | `album/album_collections.dart` |
| Story | `card-image.tsx`, `story-image-button.tsx`, `carta/[token]/story/route.ts` | `_shareCard` em `participant_shell_screen.dart` |
| Teste | `tests/{unit,integration}/cartas-story.test.ts` | `test/cartas_colecoes_test.dart` |

## Efeito especial e artes (formulário da carta)

A instituição escolhe UM efeito por carta. Regras em
`src/domain/gamification/card-effect.ts`; o app recebe `isHolo`, `effect`
(`none`, `float`, `sparkle`) e `sheen` em cada carta do álbum.

| Efeito | Web | App |
|---|---|---|
| Nenhum | só o brilho da raridade | igual |
| Holográfica | foco de luz e faixa que seguem o ponteiro, na intensidade `sheen` | arco-íris do foil, na intensidade `sheen` |
| Flutuar | sobe 5 px e volta | igual, ciclo de 4 s |
| Faíscas | estrelas de quatro pontas que acendem e apagam | `SparklePainter`, mesmas posições |

A intensidade Suave, Média ou Forte grava `sheen` 35, 60 ou 90. A cópia foil é
sempre holográfica e soma 25. Com movimento reduzido nada se mexe; as faíscas
ficam acesas.

Cartas antigas podem ter combinações que o formulário não oferece mais (poeira,
órbita, pulsar, dois efeitos juntos). Editar sem trocar o efeito preserva tudo;
trocar grava só o efeito escolhido.

Artes, com recorte no envio: frente 1024 × 1024 (1:1), verso 768 × 1024 (3:4). No
verso, um véu escuro de 62% garante a leitura do texto sobre qualquer imagem.
