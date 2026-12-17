import { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/lib/seo';
import { getAllResources } from '@/lib/data';

export default function robots(): MetadataRoute.Robots {
  const resources = getAllResources();
  const nonPriorityCount = resources.filter((r) => !r.isSuperStarred && !r.isStarred).length;
  const totalSitemaps = 1 + Math.max(1, Math.ceil(nonPriorityCount / 5000));
  const sitemaps = Array.from(
    { length: totalSitemaps },
    (_, idx) => `${SITE_CONFIG.url}/sitemap/${idx}.xml`
  );

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/admin/'],
    },
    sitemap: sitemaps,
  };
}
