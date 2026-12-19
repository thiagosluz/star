import type { MetadataRoute } from 'next';

/**
 * O site na Tela de Início. Existe por causa do iPhone: lá, só recebe aviso o site que a
 * pessoa adicionou à Tela de Início e que abre em janela própria (`standalone`).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Koveno',
    short_name: 'Koveno',
    start_url: '/',
    display: 'standalone',
    lang: 'pt-BR',
    icons: [
      { src: '/avisos-icone.png', sizes: '192x192', type: 'image/png' },
      { src: '/koveno-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
