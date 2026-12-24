/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  AS FASES NO ARQUIVO CERTO — a catraca do registro que mudou de lugar (FASE 79)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTE TESTE EXISTE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O `AGENTS.md` encostou no teto de ~64.800 bytes porque a tabela da §9 carregava
 *  TODAS as fases desde a 1 — e o corte do harness (65.244 bytes) apaga conteúdo em
 *  silêncio. A FASE 79 resolveu isso por ESTRUTURA, não por redação: as fases
 *  **1 a 25** foram MOVIDAS (como estavam) para `docs/fases-historico.md`, e o
 *  `AGENTS.md` ficou com a tabela CORRENTE.
 *
 *  Um movimento que ninguém prende volta a acontecer: a próxima fase "só precisa
 *  acrescentar uma linha", alguém reencontra a linha antiga num diff e ela volta —
 *  ou some do histórico —, e o teto volta a apertar sem que ninguém perceba. Por
 *  isso o invariante é teste, e ele morde nos dois sentidos:
 *
 *    • fase MOVIDA NÃO pode aparecer como linha de tabela no `AGENTS.md`;
 *    • TODA fase corrente conhecida precisa estar na tabela do `AGENTS.md`;
 *    • fase que ninguém moveu NÃO pode aparecer no arquivo histórico;
 *    • o arquivo histórico guarda as fases movidas (hoje 1–25, 29, 30, 31–35, 36–42, 43–49,
 *      50–59 e 60), e cada uma tem o seu documento (`docs/fase-NN-*.md`) — o registro não se
 *      apaga, muda de arquivo;
 *    • a §9 do `AGENTS.md` aponta para o arquivo novo (o ponteiro é o que impede
 *      alguém de "consertar" a ausência das fases antigas recolocando as linhas).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE ELA NÃO PROVA (leia antes de confiar nela)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Ela NÃO compara o TEXTO das linhas movidas com o texto de antes — o estado
 *  anterior não vive no repositório. Quem provou o "movido como estava" foi o
 *  script da fase, comparando HEAD/tree com o arquivo novo, byte a byte. Esta
 *  catraca prende o LUGAR das fases, que é o que se degrada numa edição futura.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  QUANDO UMA FASE NOVA ENTRA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Acrescente o número dela em `FASES_CORRENTES`. É de propósito que a lista seja
 *  explícita: o gesto de declarar a fase nova é o que mantém a catraca honesta —
 *  derivar de `docs/fase-NN-*.md` faria um documento de PLANO exigir uma linha de
 *  fase entregue.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const RAIZ = process.cwd();
const AGENTS = 'AGENTS.md';
const HISTORICO = 'docs/fases-historico.md';

/** Linha de tabela cuja PRIMEIRA célula é o número da fase (`| 12 |`, `| 11A |`). */
const LINHA_DE_FASE = /^\|\s*([0-9]+[A-Z]?)\s*\|/;

/** O registro histórico: as fases que saíram da tabela corrente nas FASES 79, 82, 83, 84, 85 e 86. */
const FASES_HISTORICAS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11A',
  '11B',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '21',
  '22',
  '23',
  '24',
  '25',
  // Movidas na FASE 82: as duas mais antigas que restavam na tabela corrente,
  // quando a linha 82 fez o `AGENTS.md` encostar no teto outra vez.
  '29',
  '30',
  // Movidas na FASE 83: as cinco mais antigas que restavam (64.825 bytes com a
  // linha 83; as 31 a 35 desceram para o arquivo histórico).
  '31',
  '32',
  '33',
  '34',
  '35',
  // Movidas na FASE 84: as sete mais antigas que restavam (66.050 bytes com a
  // linha 84 — acima do corte de 65.244 do harness); as 36 a 42 desceram juntas.
  '36',
  '37',
  '38',
  '39',
  '40',
  '41',
  '42',
  // Movidas na FASE 85: as sete mais antigas que restavam (65.986 bytes com a
  // linha 85); as 43 a 49 desceram juntas, como estavam.
  '43',
  '44',
  '45',
  '46',
  '47',
  '48',
  '49',
  // Movidas na FASE 86: as sete mais antigas que restavam (a linha 86 fez o
  // `AGENTS.md` encostar no teto outra vez); as 50 a 56 desceram juntas, como
  // estavam, e a tabela corrente passou a começar na 57.
  '50',
  '51',
  '52',
  '53',
  '54',
  '55',
  '56',
  // Movidas na FASE 86 (segundo movimento): as três seguintes, depois de o
  // fechamento da fase acrescentar o parágrafo de dívidas e o ponteiro da §9.
  '57',
  '58',
  '59',
  // Movida na FASE 87: a mais antiga que restava, quando a linha nova e a
  // narrativa de dívidas encostaram no teto outra vez; a tabela passou a
  // começar na 61 e o `AGENTS.md` terminou em 63.048 bytes.
  '60',
  // Movidas na FASE 89: as duas mais antigas que restavam (65.027 bytes com a
  // linha 89); as 61 e 62 desceram juntas, como estavam, e a tabela passou a
  // começar na 63.
  '61',
  '62',
  // Movidas na FASE 91: as três mais antigas que restavam (quando o cadastro
  // de atividade separado encostou o `AGENTS.md` no teto de novo); as 63 a 65
  // desceram juntas, como estavam, e a tabela passou a começar na 66.
  '63',
  '64',
  '65',
  // Movidas na FASE 92: as duas mais antigas que restavam (quando a padronização
  // dos cards de salas encostou o `AGENTS.md` no teto de novo); as 66 e 67
  // desceram juntas, como estavam, e a tabela passou a começar na 68.
  '66',
  '67',
  // Movidas na FASE 93: as duas mais antigas que restavam (quando o cadastro de
  // chamadas dedicado encostou o `AGENTS.md` no teto de novo); a 68 e a 69 desceram
  // como estavam, e a tabela passou a começar na 70.
  '68',
  '69',
  // Movidas na FASE 94: as duas mais antigas que restavam (quando o cadastro de
  // patrocinadores dedicado encostou o `AGENTS.md` no teto de novo); a 70 e a 71 desceram
  // como estavam, e a tabela passou a começar na 72.
  '70',
  '71',
  // Movidas na FASE 95: as três mais antigas que restavam (quando o cadastro de
  // cartas dedicado encostou o `AGENTS.md` no teto de novo); a 72 a 74 desceram
  // como estavam, e a tabela passou a começar na 75.
  '72',
  '73',
  '74',
  // Movidas na FASE 96: as duas mais antigas que restavam (quando o fechamento
  // de pool, transação única, edição dedicada de carta e catraca de fronteira
  // encostou o `AGENTS.md` no teto de novo); a 75 e a 76 desceram como estavam,
  // e a tabela passou a começar na 77.
  '75',
  '76',
  // Movidas na FASE 97: as duas mais antigas que restavam (quando a unificação
  // de Missões e Palestrantes, loading.tsx e confirmação pós-criação encostou o
  // `AGENTS.md` no teto de novo); a 77 e a 78 desceram como estavam, e a tabela
  // passou a começar na 79.
  '77',
  '78',
  // Movidas na FASE 98: as duas mais antigas que restavam (quando o destravamento
  // de submissões, cockpit do comitê e concorrência de consultas encostou o
  // `AGENTS.md` no teto de novo); a 79 e a 80 desceram como estavam, e a tabela
  // passou a começar na 81.
  '79',
  '80',
  // Movidas na FASE 99: as duas mais antigas que restavam (quando o feedback global
  // de transição, filtros reativos e suspense granular encostou o `AGENTS.md` no teto);
  // a 81 e a 82 desceram como estavam, e a tabela passou a começar na 83.
  '81',
  '82',
  // Movida na FASE 101: a mais antiga que restava (quando as correções empíricas
  // encostaram o `AGENTS.md` no teto de novo); a 83 desceu como estava, e a tabela
  // passou a começar na 84.
  '83',
  // Movida na FASE 102: a mais antiga que restava (quando o progresso unificado
  // encostou o `AGENTS.md` no teto de novo); a 84 desceu como estava, e a tabela
  // passou a começar na 85.
  '84',
  // Movida na FASE 103: a mais antiga que restava (quando as micro-interações otimistas
  // encostaram o `AGENTS.md` no teto de novo); a 85 desceu como estava, e a tabela
  // passou a começar na 86.
  '85',
  // Movida na FASE 104: a mais antiga que restava (quando o refinamento de UX e resiliência
  // encostou o `AGENTS.md` no teto de novo); a 86 desceu como estava, e a tabela
  // passou a começar na 87.
  '86',
  // Movida na FASE 106: a mais antiga que restava (quando o fechamento de UX e a troca do
  // window.confirm pelo UnsavedChangesDialog encostaram o `AGENTS.md` no teto de novo);
  // a 87 desceu como estava, e a tabela passou a começar na 88.
  '87',
  // Movida na FASE 107: a mais antiga que restava (quando o fechamento de preservação de
  // estado, pending em diálogos, AppLink canônico e popstate encostaram no teto);
  // a 88 desceu como estava, e a tabela passou a começar na 89.
  '88',
  // Movida na FASE 108: a mais antiga que restava (quando o polimento final de UX,
  // React 19 & App Router encostou no teto); a 89 desceu como estava, e a tabela
  // passou a começar na 90.
  '89',
  // Movidas na FASE 109: as duas mais antigas que restavam (quando o fechamento final
  // de UX, React 19 & App Router encostou no teto); a 90 e a 91 desceram como estavam,
  // e a tabela passou a começar na 92.
  '90',
  '91',
  // Movidas na FASE 110: 92 e 93 desceram como estavam, e a tabela passou a começar na 94.
  '92',
  '93',
  // Movidas na FASE 111: 94 e 95 desceram como estavam, e a tabela passou a começar na 96.
  '94',
  '95',
  // Movidas na FASE 113: 96 e 97 desceram como estavam, e a tabela passou a começar na 98.
  '96',
  '97',
  // Movidas na FASE 114: 98 e 99 desceram como estavam, e a tabela passou a começar na 100.
  '98',
  '99',
  // Movida na FASE 115: 100 desceu como estava, e a tabela passou a começar na 101.
  '100',
  // Movida na FASE 116: 101 desceu como estava, e a tabela passou a começar na 102.
  '101',
  // Movida na FASE 117: 102 desceu como estava, e a tabela passou a começar na 103.
  '102',
  // Movida na FASE 118: 103 desceu como estava, e a tabela passou a começar na 104.
  '103',
  // Movida na FASE 119: 104 desceu como estava, e a tabela passou a começar na 105.
  '104',
  // Movida na FASE 122: 105 desceu como estava, e a tabela passou a começar na 106.
  '105',
  // Movida na FASE 123: 106 desceu como estava, e a tabela passou a começar na 107.
  '106',
  // Movida na FASE 124: 107 desceu como estava, e a tabela passou a começar na 108.
  '107',
  // Movida na FASE 125: 108 desceu como estava, e a tabela passou a começar na 109.
  '108',
  // Movida na FASE 126: 109 desceu como estava, e a tabela passou a começar na 110.
  '109',
  // Movida na FASE 127: 110 desceu como estava, e a tabela passou a começar na 111.
  '110',
  // Movida na FASE 128: 111 desceu como estava, e a tabela passou a começar na 112.
  '111',
  // Movida na FASE 130: 112 desceu como estava, e a tabela passou a começar na 113.
  '112',
  // Movida na FASE 131: 113 desceu como estava, e a tabela passou a começar na 114.
  '113',
  // Movida na FASE 132: 114 desceu como estava, e a tabela passou a começar na 115.
  '114',
  // Movida na FASE 133: 115 desceu como estava, e a tabela passou a começar na 116.
  '115',
  // Movida na FASE 134: 116 desceu como estava, e a tabela passou a começar na 117.
  '116',
  // Movida na FASE 135: 117 desceu como estava, e a tabela passou a começar na 118.
  '117',
  // Movida na FASE 136: 118 desceu como estava, e a tabela passou a começar na 119.
  '118',
  // Movida na FASE 137: 119 desceu como estava, e a tabela passou a começar na 120.
  '119',
  // Movida na FASE 138: 120 desceu como estava, e a tabela passou a começar na 121.
  '120',
  // Movida na FASE 139: 121 desceu como estava, e a tabela passou a começar na 122.
  '121',
  // Movida na FASE 140: 122 desceu como estava, e a tabela passou a começar na 123.
  '122',
  // Movida na FASE 144: 123 desceu como estava, e a tabela passou a começar na 124.
  '123',
  // Movida na FASE 146: 124 desceu como estava, e a tabela passou a começar na 125.
  '124',
  // Movida na FASE 147: 125 desceu como estava, e a tabela passou a começar na 126.
  '125',
  // Movida na FASE 148: 126 desceu como estava, e a tabela passou a começar na 127.
  '126',
  // Movida na FASE 149: 127 desceu como estava, e a tabela passou a começar na 128.
  '127',
  // Movida na FASE 150: 128 desceu como estava, e a tabela passou a começar na 129.
  '128',
  // Movida na FASE 151: 129 desceu como estava, e a tabela passou a começar na 130.
  '129',
  // Movida na FASE 152: 130 desceu como estava, e a tabela passou a começar na 131.
  '130',
  // Movida na FASE 153: 131 desceu como estava, e a tabela passou a começar na 132.
  '131',
  // Movida na FASE 154: 132 desceu como estava, e a tabela passou a começar na 133.
  '132',
  // Movida na FASE 155: 133 desceu como estava, e a tabela passou a começar na 134.
  '133',
  // Movida na FASE 156: 134 desceu como estava, e a tabela passou a começar na 135.
  '134',
  // Movida na FASE 157: 135 desceu como estava, e a tabela passou a começar na 136.
  '135',
  // Movida na FASE 158: 136 desceu como estava, e a tabela passou a começar na 137.
  '136',
  // Movida na FASE 159: 137 desceu como estava, e a tabela passou a começar na 138.
  '137',
  // Movida na FASE 160: 138 desceu como estava, e a tabela passou a começar na 139.
  '138',
  // Movida na FASE 161: 139 desceu como estava, e a tabela passou a começar na 140.
  '139',
  // Movida na FASE 162: 140 desceu como estava, e a tabela passou a começar na 141.
  '140',
  // Movida na FASE 163: 141 desceu como estava, e a tabela passou a começar na 142.
  '141',
  // Movida na FASE 164: 142 desceu como estava, e a tabela passou a começar na 143.
  '142',
  // Movida na FASE 165: 143 desceu como estava, e a tabela passou a começar na 144.
  '143',
  // Movida na FASE 166: 144 desceu como estava, e a tabela passou a começar na 145.
  '144',
  // Movida na FASE 167: 145 desceu como estava, e a tabela passou a começar na 146.
  '145',
  // Movida na FASE 168: 146 desceu como estava, e a tabela passou a começar na 147.
  '146',
  // Movida na FASE 169: 147 desceu como estava, e a tabela passou a começar na 148.
  '147',
  // Movida na FASE 170: 148 desceu como estava, e a tabela passou a começar na 149.
  '148',
  // Movida na FASE 171: 149 desceu como estava, e a tabela passou a começar na 150.
  '149',
  // Movida na FASE 172: 150 desceu como estava, e a tabela passou a começar na 151.
  '150',
  // Movida na FASE 173: 151 desceu como estava, e a tabela passou a começar na 152.
  '151',
  // Movida na FASE 174: 152 desceu como estava, e a tabela passou a começar na 153.
  '152',
  // Movida na FASE 175: 153 desceu como estava, e a tabela passou a começar na 154.
  '153',
  '154',
  // Movida na FASE 179: 155 desceu como estava, e a tabela passou a começar na 156.
  '155',
  // Movidas na FASE 181: 156 e 157 desceram como estavam, e a tabela passou a começar na 158.
  '156',
  '157',
  // Movidas na FASE 182: 158, 159 e 160 desceram como estavam, e a tabela passou a começar na 161.
  '158',
  '159',
  '160',
  // Movida na FASE 183: 161 desceu como estava, e a tabela passou a começar na 162.
  '161',
  // Movida na FASE 184: 162 desceu como estava, e a tabela passou a começar na 163.
  '162',
  // Movida na FASE 185: 163 desceu como estava, e a tabela passou a começar na 164.
  '163',
  // Movida na FASE 186: 164 desceu como estava, e a tabela passou a começar na 165.
  '164',
  // Movida na FASE 187: 165 desceu como estava, e a tabela passou a começar na 166.
  '165',
  // Movidas na FASE 188: 166 e 167 desceram como estavam, e a tabela passou a começar na 168.
  '166',
  '167',
  // Movida na FASE 189: 168 desceu como estava, e a tabela passou a começar na 169.
  '168',
  // Movida na FASE 190: 169 desceu como estava, e a tabela passou a começar na 170.
  '169',
  // Movida na FASE 191: 170 desceu como estava, e a tabela passou a começar na 171.
  '170',
  // Movida na FASE 192: 171 desceu como estava, e a tabela passou a começar na 172.
  '171',
  // Movida na FASE 193: 172 desceu como estava, e a tabela passou a começar na 173.
  '172',
  // Movida na FASE 194: 173 desceu como estava, e a tabela passou a começar na 174.
  '173',
  // Movida na FASE 195: 174 desceu como estava, e a tabela passou a começar na 175.
  '174',
  // Movidas na FASE 197: 175 e 176 desceram como estavam, e a tabela passou a começar na 177.
  '175',
  '176',
  // Movida na FASE 198.
  '177',
  // Movida na FASE 199.
  '178',
  // Movida na FASE 200.
  '179',
  // Movida na FASE 201.
  '180',
  // Movida na FASE 202.
  '181',
  // Movida na FASE 203.
  '182',
  // Movida na FASE 204.
  '183',
];

/**
 * A tabela corrente começa na F175 — a 26, a 27 e a 28 nunca existiram; a 29 e a
 * 30 desceram na F82, a 31 a 35 na F83, a 36 a 42 na F84, a 43 a 49 na F85, a 50 a 59 na F86, a 60 na F87, a 61 a 62 na F89, a 63 a 65 na F91, a 66 a 67 na F92, a 68 a 69 na F93, a 70 a 71 na F94, a 72 a 74 na F95, a 75 a 76 na F96, a 77 a 78 na F97, a 79 a 80 na F98, a 81 a 82 na F99, a 83 na F101, a 84 na F102, a 85 na F103, a 86 na F104, a 87 na F106, a 88 na F107, a 89 na F108, a 90 a 91 na F109, a 92 a 93 na F110, a 94 a 95 na F111, a 96 a 97 na F113, a 98 a 99 na F114, a 100 na F115, a 101 na F116, a 102 na F117, a 103 na F118, a 104 na F119, a 105 na F122, a 106 na F123, a 107 na F124, a 108 na F125, a 109 na F126, a 110 na F127, a 111 na F128, a 112 na F130, a 113 na F131, a 114 na F132, a 115 na F133, a 116 na F134, a 117 na F135, a 118 na F136, a 119 na F137, a 120 na F138, a 121 na F139, a 122 na F140, a 123 na F144, a 124 na F146, a 125 na F147, a 126 na F148, a 127 na F149, a 128 na F150, a 129 na F151, a 130 na F152, a 131 na F153, a 132 na F154, a 133 na F155, a 134 na F156, a 135 na F157, a 136 na F158, a 137 na F159, a 138 na F160, a 139 na F161, a 140 na F162, a 141 na F163, a 142 na F164, a 143 na F165, a 144 na F166, a 145 na F167 a 146 na F168, a 147 na F169, a 148 na F170, a 149 na F171, a 150 na F172, a 151 na F173 e a 152 na F174, a 153 na F175, a 154 na F178, a 155 na F179, a 156 e a 157 na F181, a 158 a 160 na F182, a 161 na F183, a 162 na F184, a 163 na F185, a 164 na F186, a 165 na F187, a 166 e a 167 na F188, a 168 na F189, a 169 na F190, a 173 na F194, a 174 na F195.
 *
 * A lista é DECLARADA, não derivada do `AGENTS.md`: é o gesto de declarar a fase
 * nova que mantém a catraca honesta (o comentário do cabeçalho explica).
 */
const FASES_CORRENTES = Array.from({ length: 21 }, (_, indice) => String(184 + indice));

/** A ordem da tabela histórica é a CRONOLÓGICA, não a numérica. */
const ORDEM_CRONOLOGICA = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11A', '11B', '12',
  '13', '14', '15', '16', '17', '23', '24', '25', '21', '22', '29', '30', '31', '32', '33', '34',
  '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47', '48', '49', '50',
  '51', '52', '53', '54', '55', '56', '57', '58', '59', '60', '61', '62', '63', '64', '65', '66', '67', '68', '69', '70', '71', '72', '73', '74', '75', '76', '77', '78', '79', '80', '81', '82', '83', '84', '85', '86', '87', '88', '89', '90', '91', '92', '93', '94', '95', '96', '97', '98', '99', '100', '101', '102', '103', '104', '105', '106', '107', '108', '109', '110', '111', '112', '113', '114', '115', '116', '117', '118', '119', '120', '121', '122', '123', '124', '125', '126', '127', '128', '129', '130', '131', '132', '133', '134', '135', '136', '137', '138', '139', '140', '141', '142', '143', '144', '145', '146', '147', '148', '149', '150', '151', '152', '153', '154', '155', '156', '157', '158', '159', '160', '161', '162', '163', '164', '165', '166', '167', '168', '169', '170', '171', '172', '173', '174', '175', '176', '177', '178', '179', '180', '181', '182', '183'];

function ler(caminho: string): string {
  return readFileSync(join(RAIZ, caminho), 'utf8');
}

/** Extrai as linhas `| NN |` de um arquivo, na ordem em que aparecem. */
function tabelaDeFases(caminho: string): { fases: string[]; texto: Map<string, string> } {
  const fases: string[] = [];
  const texto = new Map<string, string>();

  for (const linha of ler(caminho).split(/\r?\n/)) {
    const achado = LINHA_DE_FASE.exec(linha);
    if (!achado) continue;

    const fase = achado[1]!;

    fases.push(fase);
    texto.set(fase, linha);
  }

  return { fases, texto };
}

function numeroDaFase(fase: string): number {
  return Number.parseInt(fase, 10);
}

const agents = tabelaDeFases(AGENTS);
const historico = tabelaDeFases(HISTORICO);

describe('FASE 79 · as fases movidas moram em docs/fases-historico.md', () => {
  it('não há fase do histórico como linha de tabela no AGENTS.md', () => {
    const invasoras = agents.fases.filter((fase) => FASES_HISTORICAS.includes(fase));

    expect(invasoras, 'estas fases voltaram para a tabela da §9; o lugar delas é o histórico').toEqual([]);
  });

  it('todas as fases > 25 estão na tabela corrente do AGENTS.md', () => {
    const ausentes = FASES_CORRENTES.filter((fase) => !agents.texto.has(fase));
    expect(ausentes, 'fases entregues que sumiram da §9').toEqual([]);

    const desconhecidas = agents.fases.filter((fase) => !FASES_CORRENTES.includes(fase));
    expect(desconhecidas, 'linha de fase que a catraca não conhece (declare-a em FASES_CORRENTES)').toEqual([]);
  });

  it('o arquivo histórico guarda as 57 fases movidas, na ordem cronológica, e só elas', () => {
    const emOrdemNumerica = [...historico.fases].sort(
      (a, b) => numeroDaFase(a) - numeroDaFase(b) || a.localeCompare(b),
    );

    // O CONJUNTO: as 25 fases históricas, sem sobra e sem falta.
    expect(emOrdemNumerica).toEqual(FASES_HISTORICAS);

    // A ORDEM: a cronológica da tabela original (a 21 e a 22 vêm depois da 25;
    // a 29 e a 30, movidas na F82, entram no fim).
    expect(historico.fases).toEqual(ORDEM_CRONOLOGICA);
  });

  it('o arquivo histórico não recebe fase que ninguém moveu (ele não cresce sozinho)', () => {
    const jovens = historico.fases.filter((fase) => !FASES_HISTORICAS.includes(fase));

    expect(jovens, 'fase recente no arquivo histórico: a tabela corrente é a do AGENTS.md').toEqual([]);
  });

  it('a §9 aponta para o arquivo histórico e cada fase histórica tem o seu documento', () => {
    const agentsInteiro = ler(AGENTS);
    const inicioDaSecao9 = agentsInteiro.indexOf('## 9.');
    const inicioDaSecao10 = agentsInteiro.indexOf('## 10.');

    expect(inicioDaSecao9, 'não achei a §9').toBeGreaterThan(-1);
    expect(inicioDaSecao10, 'não achei a §10').toBeGreaterThan(inicioDaSecao9);

    const secao9 = agentsInteiro.slice(inicioDaSecao9, inicioDaSecao10);
    expect(secao9, 'o ponteiro da §9 precisa apontar para docs/fases-historico.md').toContain(HISTORICO);

    // O registro não se apaga: cada fase histórica tem o documento dela em `docs/`.
    const documentos = readdirSync(join(RAIZ, 'docs'));
    const semDocumento = historico.fases.filter((fase) => {
      const prefixo = `fase-${fase.padStart(2, '0').toLowerCase()}-`;

      return !documentos.some((arquivo) => arquivo.startsWith(prefixo) && arquivo.endsWith('.md'));
    });

    expect(semDocumento, 'fase histórica sem docs/fase-NN-*.md: o registro completo se perdeu').toEqual([]);
  });
});
