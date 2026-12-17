import { NextResponse } from 'next/server';
import { getAllCategories } from '@/lib/data';

export async function GET() {
  try {
    const categories = getAllCategories();
    let totalResources = 0;

    const lightweightCategories = categories.map((cat) => {
      const subcategories = (cat.subcategories || []).map((sub) => {
        const count = sub.items?.length || 0;
        return {
          id: sub.id,
          name: sub.name,
          description: sub.description,
          icon: sub.icon,
          itemCount: count,
          items: [],
        };
      });

      const catCount = subcategories.reduce((sum, s) => sum + s.itemCount, 0);
      totalResources += catCount;

      return {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        icon: cat.icon,
        iconName: cat.iconName,
        githubFile: cat.githubFile,
        itemCount: catCount,
        subcategories,
      };
    });

    return NextResponse.json({
      success: true,
      categories: lightweightCategories,
      totalResources,
    });
  } catch (err: any) {
    console.error('Error fetching categories metadata:', err);
    return NextResponse.json({ success: false, categories: [], totalResources: 0 }, { status: 500 });
  }
}
