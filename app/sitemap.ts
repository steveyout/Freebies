import { MetadataRoute } from 'next';
import { getAllCategories, getAllResources } from '@/lib/data';
import { SITE_CONFIG } from '@/lib/seo';

const CHUNK_SIZE = 5000;

export async function generateSitemaps() {
  const resources = getAllResources();
  const nonPriorityCount = resources.filter((r) => !r.isSuperStarred && !r.isStarred).length;
  const extraChunks = Math.max(1, Math.ceil(nonPriorityCount / CHUNK_SIZE));
  return Array.from({ length: 1 + extraChunks }, (_, idx) => ({ id: idx }));
}

export default function sitemap({ id }: { id: number }): MetadataRoute.Sitemap {
  const categories = getAllCategories();
  const resources = getAllResources();
  const now = new Date();

  // Sitemap 0: High-priority hub (static pages, categories, subcategories, Super Starred & Starred resources)
  if (id === 0) {
    const staticRoutes: MetadataRoute.Sitemap = [
      { url: SITE_CONFIG.url, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
      { url: `${SITE_CONFIG.url}/explore`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
      { url: `${SITE_CONFIG.url}/audit`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
      { url: `${SITE_CONFIG.url}/contribute`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    ];

    const categoryRoutes: MetadataRoute.Sitemap = categories.map((cat) => ({
      url: `${SITE_CONFIG.url}/category/${cat.slug}`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    }));

    const subcategoryRoutes: MetadataRoute.Sitemap = categories.flatMap((cat) =>
      cat.subcategories.map((sub) => {
        const subSlug = sub.id.replace(`${cat.id}-`, '') || sub.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        return {
          url: `${SITE_CONFIG.url}/category/${cat.slug}/${subSlug}`,
          lastModified: now,
          changeFrequency: 'daily',
          priority: 0.85,
        };
      })
    );

    const priorityResources: MetadataRoute.Sitemap = resources
      .filter((res) => res.isSuperStarred || res.isStarred)
      .map((res) => ({
        url: `${SITE_CONFIG.url}/resource/${res.id}`,
        lastModified: res.lastVerified ? new Date(res.lastVerified) : now,
        changeFrequency: 'weekly',
        priority: 0.9,
      }));

    return [...staticRoutes, ...categoryRoutes, ...subcategoryRoutes, ...priorityResources];
  }

  // Sitemaps 1..N: Remaining resources in chunks of 5,000
  const remaining = resources.filter((res) => !res.isSuperStarred && !res.isStarred);
  const start = (id - 1) * CHUNK_SIZE;
  const slice = remaining.slice(start, start + CHUNK_SIZE);

  return slice.map((res) => ({
    url: `${SITE_CONFIG.url}/resource/${res.id}`,
    lastModified: res.lastVerified ? new Date(res.lastVerified) : now,
    changeFrequency: 'weekly',
    priority: 0.7,
  }));
}
