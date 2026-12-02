import { NextResponse } from 'next/server';

import { MOBILE_API_VERSION } from '@/domain/mobile/mobile-api-rules';
import { buildMobileOpenApiSpec } from '@/domain/mobile/mobile-openapi-spec';
import { publicBaseUrl } from '@/lib/public-url';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/openapi.json
 * Publica a especificação OpenAPI 3.1.0 da API Mobile v1 para geração de clientes Flutter.
 */
export async function GET() {
  const spec = buildMobileOpenApiSpec({ serverUrl: publicBaseUrl() });
  return NextResponse.json(spec, {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=300',
      'X-Koveno-Mobile-Api': MOBILE_API_VERSION,
    },
  });
}
