import { NextRequest, NextResponse } from 'next/server';
import { Op } from 'sequelize';
import { Resource, initDb } from '@/db/models';

export async function GET(req: NextRequest) {
  try {
    await initDb();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category');
    const starredOnly = searchParams.get('starred') === 'true';
    const superStarredOnly = searchParams.get('superStarred') === 'true';
    const q = searchParams.get('q')?.trim();
    const idsParam = searchParams.get('ids')?.trim();
    const limitParam = searchParams.get('limit');
    const pageParam = searchParams.get('page');

    const whereClause: any = {};
    if (category && category !== 'all') {
      whereClause.category = category;
    }
    if (starredOnly) {
      whereClause.isStarred = true;
    }
    if (superStarredOnly) {
      whereClause.isSuperStarred = true;
    }
    if (idsParam) {
      const ids = idsParam.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 100);
      if (ids.length === 0) {
        return NextResponse.json({ success: true, resources: [], total: 0 });
      }
      whereClause.id = { [Op.in]: ids };
    }
    if (q) {
      const likeTerm = `%${q}%`;
      whereClause[Op.or] = [
        { title: { [Op.like]: likeTerm } },
        { description: { [Op.like]: likeTerm } },
        { url: { [Op.like]: likeTerm } },
        { category: { [Op.like]: likeTerm } },
        { subcategory: { [Op.like]: likeTerm } },
        { tags: { [Op.like]: likeTerm } },
      ];
    }

    const queryOptions: any = {
      where: whereClause,
      order: [
        ['isSuperStarred', 'DESC'],
        ['isStarred', 'DESC'],
        ['score', 'DESC'],
        ['title', 'ASC'],
      ],
    };

    if (limitParam) {
      const limit = Math.min(200, Math.max(1, parseInt(limitParam, 10) || 25));
      const page = Math.max(1, parseInt(pageParam || '1', 10) || 1);
      queryOptions.limit = limit;
      queryOptions.offset = (page - 1) * limit;

      const { rows: resources, count: total } = await Resource.findAndCountAll(queryOptions);
      return NextResponse.json({
        success: true,
        resources,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    }

    const resources = await Resource.findAll(queryOptions);

    return NextResponse.json({
      success: true,
      resources,
      total: resources.length,
    });
  } catch (err: any) {
    console.error('Error fetching public resources:', err);
    return NextResponse.json({ success: false, resources: [] }, { status: 500 });
  }
}
