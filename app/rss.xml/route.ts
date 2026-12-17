import { NextResponse } from 'next/server';
import { Resource, initDb } from '@/db/models';
import { getRecentlyAddedResources } from '@/lib/data';
import { SITE_CONFIG } from '@/lib/seo';

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  let items: Array<{
    id: string;
    title: string;
    url: string;
    description: string;
    category: string;
    subcategory: string;
    dateAdded?: string | null;
    createdAt?: Date;
  }> = [];

  try {
    await initDb();
    const dbRows = await Resource.findAll({
      order: [
        ['dateAdded', 'DESC'],
        ['createdAt', 'DESC'],
      ],
      limit: 50,
    });
    items = dbRows;
  } catch {
    // Fallback to static data
  }

  if (items.length === 0) {
    items = getRecentlyAddedResources(50);
  }

  const rssItems = items
    .map((item) => {
      const resourceLink = `${SITE_CONFIG.url}/resource/${encodeURIComponent(item.id)}`;
      const pubDate = item.createdAt
        ? new Date(item.createdAt).toUTCString()
        : item.dateAdded
        ? new Date(item.dateAdded).toUTCString()
        : new Date().toUTCString();

      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(resourceLink)}</link>
      <guid isPermaLink="true">${escapeXml(resourceLink)}</guid>
      <description>${escapeXml(`${item.description} (${item.url})`)}</description>
      <category>${escapeXml(`${item.category} / ${item.subcategory}`)}</category>
      <pubDate>${pubDate}</pubDate>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_CONFIG.fullName)}</title>
    <link>${escapeXml(SITE_CONFIG.url)}</link>
    <description>${escapeXml(SITE_CONFIG.description)}</description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${escapeXml(`${SITE_CONFIG.url}/rss.xml`)}" rel="self" type="application/rss+xml" />
${rssItems}
  </channel>
</rss>`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    },
  });
}
