import { SITE_CONFIG } from '@/lib/seo';

interface DiscordResourcePayload {
  id: string;
  title: string;
  url: string;
  description: string;
  category: string;
  subcategory: string;
  addedBy?: string | null;
}

/**
 * Posts a rich embed notification to the configured DISCORD_WEBHOOK_URL when a new resource is published.
 * Safe no-op when DISCORD_WEBHOOK_URL is not set.
 */
export async function notifyDiscordNewResource(resource: DiscordResourcePayload): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl || !webhookUrl.trim()) return;

  try {
    const pageUrl = `${SITE_CONFIG.url}/resource/${encodeURIComponent(resource.id)}`;
    await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        embeds: [
          {
            title: `🆕 ${resource.title}`,
            url: pageUrl,
            description: (resource.description || '').slice(0, 350),
            color: 0xf59e0b,
            fields: [
              { name: 'Category', value: `${resource.category} / ${resource.subcategory}`, inline: true },
              { name: 'Direct URL', value: resource.url, inline: true },
              { name: 'Added By', value: resource.addedBy || 'community', inline: true },
            ],
            footer: { text: 'Freebies Directory' },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
  } catch (err) {
    console.warn('Discord webhook notification failed (non-fatal):', err);
  }
}
