import type { MetadataRoute } from 'next';

import { robotsDisallowList } from '@/domain/platform/crawl-rules';
import { publicBaseUrl } from '@/lib/public-url';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = publicBaseUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/'],
        disallow: robotsDisallowList(),
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
