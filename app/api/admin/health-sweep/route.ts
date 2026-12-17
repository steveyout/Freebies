import { NextRequest, NextResponse } from 'next/server';
import { Resource, AuditLog, initDb } from '@/db/models';
import { getAuthenticatedAdmin } from '@/lib/auth';

interface SweepResult {
  id: string;
  title: string;
  url: string;
  category: string;
  status: number | 'error';
  reason: string;
}

async function checkUrl(url: string): Promise<{ ok: boolean; status: number | 'error'; reason: string }> {
  try {
    let res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'FreebiesHealthBot/1.0' },
    });

    if (res.status === 405 || res.status === 403) {
      res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
        headers: { 'User-Agent': 'FreebiesHealthBot/1.0' },
      });
    }

    if (res.status >= 400 && res.status !== 403) {
      return { ok: false, status: res.status, reason: `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, reason: 'OK' };
  } catch (err: any) {
    return {
      ok: false,
      status: 'error',
      reason: err?.name === 'TimeoutError' ? 'Timeout (>5s)' : (err?.message || 'Unreachable').slice(0, 80),
    };
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await initDb();
    const body = await req.json().catch(() => ({}));
    const limit = Math.min(60, Math.max(1, Number(body?.limit) || 25));
    const category = body?.category && body.category !== 'all' ? String(body.category) : undefined;
    const offset = Math.max(0, Number(body?.offset) || 0);

    const whereClause: any = {};
    if (category) {
      whereClause.category = category;
    }

    const resources = await Resource.findAll({
      where: whereClause,
      attributes: ['id', 'title', 'url', 'category'],
      order: [['updatedAt', 'ASC']],
      limit,
      offset,
    });

    const broken: SweepResult[] = [];
    let online = 0;

    // Run checks with bounded concurrency (10 at a time)
    const CONCURRENCY = 10;
    for (let i = 0; i < resources.length; i += CONCURRENCY) {
      const batch = resources.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map(async (r) => ({ resource: r, check: await checkUrl(r.url) }))
      );
      for (const { resource, check } of results) {
        if (check.ok) {
          online++;
        } else {
          broken.push({
            id: resource.id,
            title: resource.title,
            url: resource.url,
            category: resource.category,
            status: check.status,
            reason: check.reason,
          });
        }
      }
    }

    await AuditLog.create({
      adminUsername: admin.username,
      action: 'LINK_HEALTH_SWEEP',
      targetType: 'SYSTEM',
      details: `Swept ${resources.length} resources (${category || 'all'}): ${online} online, ${broken.length} broken/unreachable.`,
    });

    return NextResponse.json({
      success: true,
      checked: resources.length,
      online,
      broken,
    });
  } catch (err: any) {
    console.error('Error in health-sweep:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
