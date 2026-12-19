'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Category, SubCategory, LinkItem } from '@/types/directory';
import { LinkCard } from '@/components/LinkCard';
import { LinkCardSkeleton } from '@/components/LinkCardSkeleton';
import { QuickFilters } from '@/components/QuickFilters';
import { useModal } from '@/context/ModalContext';
import { useTheme } from '@/context/ThemeContext';
import { useSocket } from '@/hooks/useSocket';
import { normalizeResourceUrl } from '@/lib/urlUtils';
import { 
  Filter, 
  Search, 
  Sparkles, 
  CheckCircle2, 
  Layers, 
  ExternalLink,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Flame,
  ArrowUpDown,
  Star,
  Crown,
  Award
} from 'lucide-react';

interface CategoryContentClientProps {
  category: Category;
}

export const CategoryContentClient: React.FC<CategoryContentClientProps> = ({
  category,
}) => {
  const { config } = useTheme();
  const { bookmarkedItems = [], toggleBookmark, openReportBroken } = useModal();
  const { socket } = useSocket();

  const [activeSubId, setActiveSubId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlySuperStarred, setOnlySuperStarred] = useState(false);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [onlyOpenSource, setOnlyOpenSource] = useState(false);
  const [onlyNoReg, setOnlyNoReg] = useState(false);
  const [onlySafe, setOnlySafe] = useState(false);
  const [sortBy, setSortBy] = useState<'ranking' | 'name' | 'newest'>('ranking');
  const [viewMode, setViewMode] = useState<'grid' | 'compact'>('grid');
  const [showAllSuperStarred, setShowAllSuperStarred] = useState(false);
  const [showAllPriority, setShowAllPriority] = useState(false);
  const [visibleItemsLimit, setVisibleItemsLimit] = useState(24);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Dynamic overrides from database (for live starred priority and vote ranking)
  const [dynamicOverrides, setDynamicOverrides] = useState<Map<string, any>>(new Map());

  // Horizontal scroll container ref
  const badgesScrollRef = useRef<HTMLDivElement>(null);

  const scrollBadges = (offset: number) => {
    if (badgesScrollRef.current) {
      badgesScrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  const handleBadgesWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY !== 0 && badgesScrollRef.current) {
      badgesScrollRef.current.scrollLeft += e.deltaY;
    }
  };

  // Fetch live database resources for this category to reflect stars & votes
  useEffect(() => {
    let isMounted = true;
    async function loadDynamicCategoryResources() {
      try {
        const res = await fetch(`/api/resources?category=${category?.slug || category?.id}`);
        if (res.ok) {
          const data = await res.json();
          if (data?.resources && isMounted) {
            const map = new Map<string, any>();
            data.resources.forEach((r: any) => {
              map.set(r.id, r);
            });
            setDynamicOverrides(map);
          }
        }
      } catch (err) {
        console.error('Failed to load category dynamic resources:', err);
      }
    }

    if (category?.slug || category?.id) {
      loadDynamicCategoryResources();
    }

    return () => {
      isMounted = false;
    };
  }, [category?.slug, category?.id]);

  // Realtime updates for stars and scores
  useEffect(() => {
    if (!socket) return;

    const handleResourceUpdated = (updatedResource: any) => {
      if (updatedResource?.id) {
        setDynamicOverrides((prev) => {
          const next = new Map(prev);
          next.set(updatedResource.id, {
            ...next.get(updatedResource.id),
            ...updatedResource,
          });
          return next;
        });
      }
    };

    const handleVoteUpdated = (payload: any) => {
      if (payload?.resourceId) {
        setDynamicOverrides((prev) => {
          const next = new Map(prev);
          const existing = next.get(payload.resourceId) || {};
          next.set(payload.resourceId, {
            ...existing,
            score: payload.score,
            upvotesCount: payload.upvotesCount,
            downvotesCount: payload.downvotesCount,
          });
          return next;
        });
      }
    };

    const handleResourceCreated = (newResource: any) => {
      if (newResource?.id && (newResource.category === category?.id || newResource.category === category?.slug)) {
        setDynamicOverrides((prev) => {
          const next = new Map(prev);
          next.set(newResource.id, newResource);
          return next;
        });
      }
    };

    const handleResourceDeleted = (payload: any) => {
      if (payload?.id) {
        setDynamicOverrides((prev) => {
          const next = new Map(prev);
          next.delete(payload.id);
          return next;
        });
      }
    };

    socket.on('resource_created', handleResourceCreated);
    socket.on('resource_updated', handleResourceUpdated);
    socket.on('resource_deleted', handleResourceDeleted);
    socket.on('vote_updated', handleVoteUpdated);

    return () => {
      socket.off('resource_created', handleResourceCreated);
      socket.off('resource_updated', handleResourceUpdated);
      socket.off('resource_deleted', handleResourceDeleted);
      socket.off('vote_updated', handleVoteUpdated);
    };
  }, [socket]);

  const bookmarkedIds = useMemo(
    () => new Set((bookmarkedItems || []).map((i) => i?.id).filter(Boolean)),
    [bookmarkedItems]
  );

  // Build subcategories merged with dynamic DB overrides AND newly created DB resources
  const mergedSubcategories = useMemo(() => {
    const rawSubs = category?.subcategories || [];
    const seenIds = new Set<string>();
    const seenUrls = new Set<string>();

    const pickBestOverride = (a: any, b: any) => {
      if (!a) return b;
      if (!b) return a;
      if (Boolean(a.isSuperStarred) !== Boolean(b.isSuperStarred)) {
        return a.isSuperStarred ? a : b;
      }
      if (Boolean(a.isStarred) !== Boolean(b.isStarred)) {
        return a.isStarred ? a : b;
      }
      const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      if (timeA !== timeB) return timeA > timeB ? a : b;
      return (b.score ?? 0) > (a.score ?? 0) ? b : a;
    };

    // Index dynamicOverrides by both id and normalized url so DB rows match even if IDs differ
    const overridesByUrl = new Map<string, any>();
    dynamicOverrides.forEach((r) => {
      const norm = normalizeResourceUrl(r?.url);
      if (!norm) return;
      overridesByUrl.set(norm, pickBestOverride(overridesByUrl.get(norm), r));
    });

    const subsWithOverrides = rawSubs.map((sub) => ({
      ...sub,
      items: [] as LinkItem[],
    }));
    const reassignedItems: LinkItem[] = [];

    for (const sub of rawSubs) {
      const targetSub = subsWithOverrides.find((s) => s.id === sub.id)!;
      for (const item of sub?.items || []) {
        const normUrl = normalizeResourceUrl(item.url);
        if (seenIds.has(item.id) || (normUrl && seenUrls.has(normUrl))) {
          continue;
        }
        seenIds.add(item.id);
        if (normUrl) seenUrls.add(normUrl);

        const override = pickBestOverride(
          dynamicOverrides.get(item.id),
          normUrl ? overridesByUrl.get(normUrl) : undefined
        );
        if (!override) {
          targetSub.items.push(item);
          continue;
        }

        // If admin moved this resource to another category, skip it here
        if (
          override.category &&
          override.category !== category.id &&
          override.category !== category.slug
        ) {
          continue;
        }

        const mergedItem: LinkItem = {
          ...item,
          title: override.title ?? item.title,
          url: override.url ?? item.url,
          description: override.description ?? item.description,
          category: override.category ?? item.category,
          subcategory: override.subcategory ?? item.subcategory,
          safetyRating: override.safetyRating ?? item.safetyRating,
          isOpenSource: override.isOpenSource !== undefined ? Boolean(override.isOpenSource) : item.isOpenSource,
          isSuperStarred: override.isSuperStarred !== undefined ? Boolean(override.isSuperStarred) : Boolean(item.isSuperStarred),
          isStarred: override.isStarred !== undefined ? Boolean(override.isStarred) : Boolean(item.isStarred),
          score: override.score !== undefined ? override.score : item.score,
          upvotesCount: override.upvotesCount !== undefined ? override.upvotesCount : item.upvotesCount,
          downvotesCount: override.downvotesCount !== undefined ? override.downvotesCount : item.downvotesCount,
        };

        const overrideSubName = (override.subcategory || '').trim().toLowerCase();
        if (
          overrideSubName &&
          overrideSubName !== sub.name.toLowerCase() &&
          overrideSubName !== sub.id.toLowerCase()
        ) {
          reassignedItems.push(mergedItem);
        } else {
          targetSub.items.push(mergedItem);
        }
      }
    }

    const placeIntoSubcategory = (itemToPlace: LinkItem) => {
      const targetSubName = (itemToPlace.subcategory || 'General').trim().toLowerCase();
      const targetSub = subsWithOverrides.find(
        (s) => s.name.toLowerCase() === targetSubName || s.id.toLowerCase() === targetSubName
      );
      if (targetSub) {
        targetSub.items.push(itemToPlace);
      } else {
        const newSub = {
          id: `${category.id}-${targetSubName.replace(/[^a-z0-9]+/g, '-')}`,
          name: itemToPlace.subcategory || 'General',
          items: [itemToPlace],
        };
        subsWithOverrides.push(newSub);
      }
    };

    reassignedItems.forEach(placeIntoSubcategory);

    // Append any DB resources not present in static subcategories
    dynamicOverrides.forEach((dbItem) => {
      if (!dbItem?.id) return;
      if (seenIds.has(dbItem.id)) return;
      const normDbUrl = normalizeResourceUrl(dbItem.url);
      if (normDbUrl && seenUrls.has(normDbUrl)) return;
      if (
        dbItem.category &&
        dbItem.category !== category.id &&
        dbItem.category !== category.slug
      ) {
        return;
      }

      placeIntoSubcategory(dbItem);
      seenIds.add(dbItem.id);
      if (normDbUrl) seenUrls.add(normDbUrl);
    });

    return subsWithOverrides;
  }, [category, dynamicOverrides]);

  // All merged items with dynamic database properties (stars and votes)
  const allMergedCategoryItems = useMemo(() => {
    return mergedSubcategories.flatMap((sub) => sub.items || []);
  }, [mergedSubcategories]);

  // Super Starred items (Tier 1: Crown / Highest Priority)
  const superStarredItems = useMemo(() => {
    return allMergedCategoryItems
      .filter((i) => Boolean(i.isSuperStarred))
      .sort((a, b) => {
        const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
        if (scoreDiff !== 0) return scoreDiff;
        return (a.title || '').localeCompare(b.title || '');
      });
  }, [allMergedCategoryItems]);

  // Starred items excluding Super Starred (Tier 2: Priority Starred)
  const starredOnlyItems = useMemo(() => {
    return allMergedCategoryItems
      .filter((i) => Boolean(i.isStarred) && !i.isSuperStarred)
      .sort((a, b) => {
        const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
        if (scoreDiff !== 0) return scoreDiff;
        return (a.title || '').localeCompare(b.title || '');
      });
  }, [allMergedCategoryItems]);

  // Filtered subcategories and items with vote ranking & Super Star -> Star priority
  const filteredSubcategories = useMemo(() => {
    let subs = mergedSubcategories;
    if (activeSubId !== 'all') {
      subs = subs.filter((s) => s.id === activeSubId);
    }

    const mapped = subs.map((sub, originalIndex) => {
      const mergedItems = sub?.items || [];

      const filteredItems = mergedItems.filter((item) => {
        if (!item) return false;
        if (onlySuperStarred && !item.isSuperStarred) return false;
        if (onlyStarred && (!item.isStarred || item.isSuperStarred)) return false;
        if (onlyOpenSource && !item.isOpenSource) return false;
        if (onlyNoReg && !item.isNoReg) return false;
        if (onlySafe && item.safetyRating !== 'Safe') return false;

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchTitle = (item.title || '').toLowerCase().includes(q);
          const matchDesc = (item.description || '').toLowerCase().includes(q);
          const matchTags = Array.isArray(item.tags) && item.tags.some((t) => (t || '').toLowerCase().includes(q));
          if (!matchTitle && !matchDesc && !matchTags) return false;
        }

        return true;
      });

      // Sort items: Super Starred first, then Starred priority resources ALWAYS on top
      const sortedItems = [...filteredItems].sort((a, b) => {
        if (a.isSuperStarred && !b.isSuperStarred) return -1;
        if (!a.isSuperStarred && b.isSuperStarred) return 1;
        if (a.isStarred && !b.isStarred) return -1;
        if (!a.isStarred && b.isStarred) return 1;

        if (sortBy === 'ranking') {
          const scoreA = a.score ?? 0;
          const scoreB = b.score ?? 0;
          if (scoreB !== scoreA) {
            return scoreB - scoreA;
          }
          return (a.title || '').localeCompare(b.title || '');
        }

        if (sortBy === 'name') {
          return (a.title || '').localeCompare(b.title || '');
        }

        if (sortBy === 'newest') {
          const dateA = a.dateAdded || '2026-01-01';
          const dateB = b.dateAdded || '2026-01-01';
          return dateB.localeCompare(dateA);
        }

        return 0;
      });

      return {
        ...sub,
        items: sortedItems,
        _originalIndex: originalIndex,
        _superStarCount: sortedItems.filter((i) => Boolean(i.isSuperStarred)).length,
        _starCount: sortedItems.filter((i) => Boolean(i.isStarred) && !i.isSuperStarred).length,
      };
    }).filter((sub) => sub.items.length > 0);

    // Float subcategories containing Super Starred items first, then Starred items
    return mapped.sort((a, b) => {
      if (a._superStarCount !== b._superStarCount) {
        return b._superStarCount - a._superStarCount;
      }
      if (a._starCount !== b._starCount) {
        return b._starCount - a._starCount;
      }
      return a._originalIndex - b._originalIndex;
    });
  }, [mergedSubcategories, activeSubId, searchQuery, onlySuperStarred, onlyStarred, onlyOpenSource, onlyNoReg, onlySafe, sortBy]);

  useEffect(() => {
    setVisibleItemsLimit(24);
  }, [activeSubId, searchQuery, onlySuperStarred, onlyStarred, onlyOpenSource, onlyNoReg, onlySafe, sortBy]);

  const totalFilteredItems = useMemo(
    () => filteredSubcategories.reduce((acc, s) => acc + s.items.length, 0),
    [filteredSubcategories]
  );

  const visibleSubcategories = useMemo(() => {
    let remaining = visibleItemsLimit;
    const result: typeof filteredSubcategories = [];
    for (const sub of filteredSubcategories) {
      if (remaining <= 0) break;
      if (sub.items.length <= remaining) {
        result.push(sub);
        remaining -= sub.items.length;
      } else {
        result.push({ ...sub, items: sub.items.slice(0, remaining) });
        remaining = 0;
      }
    }
    return result;
  }, [filteredSubcategories, visibleItemsLimit]);

  const hasMoreItems = visibleItemsLimit < totalFilteredItems;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMoreItems) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isLoadingMore) {
          setIsLoadingMore(true);
          setTimeout(() => {
            setVisibleItemsLimit((prev) => Math.min(prev + 24, totalFilteredItems));
            setIsLoadingMore(false);
          }, 150);
        }
      },
      { rootMargin: '250px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreItems, isLoadingMore, totalFilteredItems]);

  const allSubcategories = category?.subcategories || [];

  return (
    <div className="space-y-8">
      {/* Scrollable Subcategory Badges Bar with Arrow Buttons & Wheel Support */}
      <div className="relative group/nav border-b border-slate-200 dark:border-zinc-800 pb-2">
        {/* Left Scroll Chevron Button */}
        <button
          type="button"
          onClick={() => scrollBadges(-220)}
          aria-label="Scroll options left"
          className="hidden sm:flex absolute -left-3 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 shadow-md items-center justify-center text-slate-600 dark:text-zinc-300 hover:text-amber-500 opacity-0 group-hover/nav:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Scrollable Badges Container */}
        <div
          ref={badgesScrollRef}
          onWheel={handleBadgesWheel}
          className="scroll-badges-container flex items-center gap-2 pb-1.5 px-0.5"
        >
          <button
            onClick={() => setActiveSubId('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold transition-all shrink-0 cursor-pointer ${
              activeSubId === 'all'
                ? `${config?.bgActive || 'bg-amber-500/10'} ${config?.textAccent || 'text-amber-500'} border ${config?.borderActive || 'border-amber-500/30'} shadow-xs`
                : 'bg-slate-100 dark:bg-zinc-800/80 text-slate-600 dark:text-zinc-400 hover:bg-slate-200 dark:hover:bg-zinc-700'
            }`}
          >
            All Subcategories ({allSubcategories.reduce((acc, s) => acc + (s.items?.length || 0), 0)})
          </button>

          {allSubcategories.map((sub) => {
            const isActive = activeSubId === sub.id;
            const subSlug = sub.id.replace(`${category.id}-`, '') || sub.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

            return (
              <div key={sub.id} className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => setActiveSubId(sub.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? `${config?.bgActive || 'bg-amber-500/10'} ${config?.textAccent || 'text-amber-500'} border ${config?.borderActive || 'border-amber-500/30'} font-bold shadow-xs`
                      : 'bg-slate-100 dark:bg-zinc-800/80 text-slate-600 dark:text-zinc-400 hover:bg-slate-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  <span>{sub.name}</span>
                  <span className="ml-1.5 font-mono text-[10px] opacity-75">({sub.items?.length || 0})</span>
                </button>

                <Link
                  href={`/category/${category.slug}/${subSlug}`}
                  className="text-[10px] font-mono text-slate-400 hover:text-amber-500 px-1 py-1"
                  title={`Dedicated subcategory page for ${sub.name}`}
                >
                  &rarr;
                </Link>
              </div>
            );
          })}
        </div>

        {/* Right Scroll Chevron Button */}
        <button
          type="button"
          onClick={() => scrollBadges(220)}
          aria-label="Scroll options right"
          className="hidden sm:flex absolute -right-3 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 shadow-md items-center justify-center text-slate-600 dark:text-zinc-300 hover:text-amber-500 opacity-0 group-hover/nav:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* TIER 1: SUPER STARRED SECTION (Crown Elite Picks in this Category) */}
      {superStarredItems.length > 0 && activeSubId === 'all' && !searchQuery.trim() && !onlyStarred && (
        <section className="relative overflow-hidden p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-violet-500/15 via-fuchsia-500/5 to-slate-100/50 dark:to-zinc-900/50 border border-violet-500/40 dark:border-violet-500/30 shadow-md space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-violet-500/20 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center text-white shadow-md shadow-violet-500/25 shrink-0">
                <Crown className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                    Super Starred {category.name} Picks
                  </h2>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-violet-500/20 text-violet-800 dark:text-violet-300 border border-violet-500/40 px-2 py-0.5 rounded-full">
                    👑 {superStarredItems.length} Super Starred
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Elite top-tier {category.name} favorites promoted above all other listings.
                </p>
              </div>
            </div>

            <div className="text-[11px] font-mono text-violet-700 dark:text-violet-300 flex items-center gap-1.5 self-start sm:self-center font-bold">
              <Crown className="w-3.5 h-3.5" />
              <span>Tier 1 Spotlight</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(showAllSuperStarred ? superStarredItems : superStarredItems.slice(0, 6)).map((item) => (
              <LinkCard
                key={`super-star-${item.id}`}
                item={item}
                isBookmarked={bookmarkedIds.has(item.id)}
                onToggleBookmark={toggleBookmark}
                onReportBroken={openReportBroken}
              />
            ))}
          </div>

          {superStarredItems.length > 6 && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setShowAllSuperStarred((prev) => !prev)}
                className="px-4 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 text-violet-800 dark:text-violet-300 border border-violet-500/30 text-xs font-mono font-bold transition-colors cursor-pointer"
              >
                {showAllSuperStarred
                  ? 'Show Fewer Super Starred'
                  : `Show All ${superStarredItems.length} Super Starred`}
              </button>
            </div>
          )}
        </section>
      )}

      {/* TIER 2: STARRED SECTION (Priority Starred Resources in this Category) */}
      {starredOnlyItems.length > 0 && activeSubId === 'all' && !searchQuery.trim() && !onlySuperStarred && (
        <section className="relative overflow-hidden p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-amber-500/10 via-rose-500/5 to-slate-100/50 dark:to-zinc-900/50 border border-amber-500/30 dark:border-amber-500/20 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-500/20 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 flex items-center justify-center text-white shadow-md shadow-amber-500/20 shrink-0">
                <Star className="w-5 h-5 fill-white text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                    Starred {category.name} Picks
                  </h2>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full">
                    ⭐ {starredOnlyItems.length} Starred
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Priority-voted and staff-verified essentials in {category.name} pinned for instant access.
                </p>
              </div>
            </div>

            <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 flex items-center gap-1.5 self-start sm:self-center">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Tier 2 Priority</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(showAllPriority ? starredOnlyItems : starredOnlyItems.slice(0, 6)).map((item) => (
              <LinkCard
                key={`priority-${item.id}`}
                item={item}
                isBookmarked={bookmarkedIds.has(item.id)}
                onToggleBookmark={toggleBookmark}
                onReportBroken={openReportBroken}
              />
            ))}
          </div>

          {starredOnlyItems.length > 6 && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setShowAllPriority((prev) => !prev)}
                className="px-4 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-xs font-mono font-bold transition-colors cursor-pointer"
              >
                {showAllPriority
                  ? 'Show Fewer Starred Picks'
                  : `Show All ${starredOnlyItems.length} Starred Picks`}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Filter ${category?.name || 'resources'}...`}
            className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none focus:border-amber-500"
          />
        </div>

        {/* Sorting & Filter Toggles */}
        <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
          {/* Sort Selector */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 px-2 py-1 rounded-lg border border-slate-200 dark:border-zinc-700">
            <ArrowUpDown className="w-3 h-3 text-amber-500" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent text-[11px] font-bold text-slate-700 dark:text-zinc-300 focus:outline-none cursor-pointer"
            >
              <option value="ranking">Ranked by Votes &amp; Stars</option>
              <option value="name">Alphabetical (A-Z)</option>
              <option value="newest">Recently Added</option>
            </select>
          </div>

          <button
            onClick={() => {
              const next = !onlySuperStarred;
              setOnlySuperStarred(next);
              if (next) setOnlyStarred(false);
            }}
            className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer flex items-center gap-1.5 ${
              onlySuperStarred
                ? 'bg-violet-100 dark:bg-violet-950/80 text-violet-800 dark:text-violet-300 border-violet-400 font-bold'
                : 'bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800'
            }`}
          >
            <Crown className={`w-3 h-3 ${onlySuperStarred ? 'text-violet-500' : ''}`} />
            <span>Super Stars ({superStarredItems.length})</span>
          </button>

          <button
            onClick={() => {
              const next = !onlyStarred;
              setOnlyStarred(next);
              if (next) setOnlySuperStarred(false);
            }}
            className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer flex items-center gap-1.5 ${
              onlyStarred
                ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border-amber-300 font-bold'
                : 'bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800'
            }`}
          >
            <Star className={`w-3 h-3 ${onlyStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
            <span>Starred ({starredOnlyItems.length})</span>
          </button>

          <button
            onClick={() => setOnlyOpenSource(!onlyOpenSource)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer ${
              onlyOpenSource
                ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border-emerald-300 font-bold'
                : 'bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800'
            }`}
          >
            Open Source
          </button>

          <button
            onClick={() => setOnlyNoReg(!onlyNoReg)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer ${
              onlyNoReg
                ? 'bg-sky-100 dark:bg-sky-950/80 text-sky-800 dark:text-sky-300 border-sky-300 font-bold'
                : 'bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800'
            }`}
          >
            No Signup
          </button>

          <div className="flex items-center gap-1 border-l border-slate-200 dark:border-zinc-800 pl-2">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1 rounded text-xs cursor-pointer ${viewMode === 'grid' ? 'text-amber-500 font-bold' : 'text-slate-400'}`}
              title="Grid View"
            >
              Grid
            </button>
            <span className="text-slate-300 dark:text-zinc-700">|</span>
            <button
              onClick={() => setViewMode('compact')}
              className={`p-1 rounded text-xs cursor-pointer ${viewMode === 'compact' ? 'text-amber-500 font-bold' : 'text-slate-400'}`}
              title="Compact View"
            >
              Compact
            </button>
          </div>
        </div>
      </div>

      {/* Subcategory Sections & Ranked Link Cards */}
      {filteredSubcategories.length === 0 ? (
        <div className="text-center py-12 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-400 space-y-3">
          <p>No resources found matching your active filter criteria.</p>
          {(onlySuperStarred || onlyStarred || onlyOpenSource || onlyNoReg || searchQuery) && (
            <button
              onClick={() => {
                setOnlySuperStarred(false);
                setOnlyStarred(false);
                setOnlyOpenSource(false);
                setOnlyNoReg(false);
                setSearchQuery('');
              }}
              className="text-xs font-mono text-amber-500 hover:underline cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-10">
          {visibleSubcategories.map((sub) => {
            const subSlug = sub.id.replace(`${category.id}-`, '') || sub.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

            return (
              <section key={sub.id} id={sub.id} className="space-y-4 scroll-mt-20">
                <div className="flex items-baseline justify-between border-b border-slate-200 dark:border-zinc-800 pb-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{sub.name}</span>
                    </h2>
                    <span className="text-xs font-mono text-slate-400 dark:text-zinc-500">
                      ({sub.items.length} ranked)
                    </span>
                  </div>

                  <Link
                    href={`/category/${category.slug}/${subSlug}`}
                    className="text-xs font-mono text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                  >
                    <span>Subcategory Page</span>
                    <span>&rarr;</span>
                  </Link>
                </div>

                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {sub.items.map((item) => (
                      <LinkCard
                        key={item.id}
                        item={item}
                        isBookmarked={bookmarkedIds.has(item.id)}
                        onToggleBookmark={toggleBookmark}
                        onReportBroken={openReportBroken}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sub.items.map((item) => (
                      <LinkCard
                        key={item.id}
                        item={item}
                        viewMode="compact"
                        isBookmarked={bookmarkedIds.has(item.id)}
                        onToggleBookmark={toggleBookmark}
                        onReportBroken={openReportBroken}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}

          {isLoadingMore && (
            <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-2'}>
              <LinkCardSkeleton count={viewMode === 'grid' ? 6 : 4} viewMode={viewMode} />
            </div>
          )}

          {hasMoreItems && (
            <div ref={loadMoreRef} className="flex flex-col items-center justify-center py-6 space-y-2">
              <button
                type="button"
                onClick={() => setVisibleItemsLimit((prev) => Math.min(prev + 24, totalFilteredItems))}
                className="px-5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:border-amber-500 text-xs font-mono font-bold text-slate-700 dark:text-zinc-200 shadow-xs transition-colors cursor-pointer"
              >
                Load More ({totalFilteredItems - visibleItemsLimit} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
