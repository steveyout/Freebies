import { Op } from 'sequelize';
import { initDb, Resource, Comment, Vote } from './models';
import { normalizeResourceUrl } from '../lib/urlUtils';

function pickWinner(rows: Resource[]): Resource {
  return [...rows].sort((a, b) => {
    if (Boolean(a.isSuperStarred) !== Boolean(b.isSuperStarred)) {
      return a.isSuperStarred ? -1 : 1;
    }
    if (Boolean(a.isStarred) !== Boolean(b.isStarred)) {
      return a.isStarred ? -1 : 1;
    }
    if ((b.score ?? 0) !== (a.score ?? 0)) {
      return (b.score ?? 0) - (a.score ?? 0);
    }
    const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    if (timeB !== timeA) return timeB - timeA;
    // Prefer shorter non-prefixed custom IDs when tied
    return a.id.length - b.id.length;
  })[0];
}

export async function dedupeResourcesInDatabase() {
  console.log('🔍 Scanning database for duplicate URLs...');
  await initDb();

  const all = await Resource.findAll();
  const byNormalizedUrl = new Map<string, Resource[]>();

  for (const row of all) {
    const norm = normalizeResourceUrl(row.url);
    if (!norm) continue;
    const bucket = byNormalizedUrl.get(norm);
    if (bucket) {
      bucket.push(row);
    } else {
      byNormalizedUrl.set(norm, [row]);
    }
  }

  let groupsWithDupes = 0;
  let removedCount = 0;

  for (const [, group] of byNormalizedUrl) {
    if (group.length <= 1) continue;
    groupsWithDupes++;

    const winner = pickWinner(group);
    const losers = group.filter((r) => r.id !== winner.id);
    const loserIds = losers.map((r) => r.id);

    const anySuperStarred = group.some((r) => Boolean(r.isSuperStarred));
    const anyStarred = group.some((r) => Boolean(r.isStarred));
    const maxUpvotes = Math.max(...group.map((r) => r.upvotesCount ?? 0));
    const maxDownvotes = Math.max(...group.map((r) => r.downvotesCount ?? 0));
    const bestScore = Math.max(winner.score ?? 0, maxUpvotes - maxDownvotes);

    await winner.update({
      isSuperStarred: anySuperStarred,
      isStarred: anyStarred,
      upvotesCount: maxUpvotes,
      downvotesCount: maxDownvotes,
      score: bestScore,
    });

    // Reassign comments to winner and clean up duplicate votes/resources
    await Comment.update({ resourceId: winner.id }, { where: { resourceId: { [Op.in]: loserIds } } });
    await Vote.destroy({ where: { resourceId: { [Op.in]: loserIds } } });
    await Resource.destroy({ where: { id: { [Op.in]: loserIds } } });

    removedCount += losers.length;
    console.log(
      `  ✓ Merged ${group.length} entries for "${winner.title}" (${winner.url}) -> kept "${winner.id}", removed [${loserIds.join(', ')}]`
    );
  }

  console.log(`✅ Deduplication complete! Duplicate groups: ${groupsWithDupes}, Removed rows: ${removedCount}`);
}

if (import.meta.url === `file://${process.argv[1]}`.replace(/\\/g, '/')) {
  dedupeResourcesInDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error during deduplication:', err);
      process.exit(1);
    });
}
