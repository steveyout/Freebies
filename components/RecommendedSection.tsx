'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { LinkItem } from '../types/directory';
import { Star, Crown, Sparkles, ExternalLink, Copy, Check, ThumbsUp, Code, Globe, Share2 } from 'lucide-react';
import { getUserVotes, saveUserVote, getEffectiveRating, UserVote } from '../utils/ratings';
import { useToast } from '../context/ToastContext';
import { useSocket } from '../hooks/useSocket';

interface RecommendedSectionProps {
  links: LinkItem[];
  onToggleBookmark: (item: LinkItem) => void;
  bookmarkedItems?: LinkItem[];
  onOpenContributorProfile?: (username: string) => void;
  categoryTitle?: string;
}

export const RecommendedSection: React.FC<RecommendedSectionProps> = ({
  links,
  onToggleBookmark,
  bookmarkedItems = [],
  onOpenContributorProfile,
  categoryTitle,
}) => {
  const { showToast } = useToast();
  const { socket } = useSocket();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [votes, setVotes] = useState<Record<string, UserVote>>(() => getUserVotes());
  const [superStarItems, setSuperStarItems] = useState<LinkItem[]>([]);

  useEffect(() => {
    let isMounted = true;
    fetch('/api/resources?superStarred=true')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && Array.isArray(data?.resources)) {
          setSuperStarItems(data.resources);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    const handleUpdated = (updated: any) => {
      if (!updated?.id) return;
      setSuperStarItems((prev) => {
        const filtered = prev.filter((r) => r.id !== updated.id);
        return updated.isSuperStarred ? [updated, ...filtered] : filtered;
      });
    };
    socket.on('resource_updated', handleUpdated);
    return () => {
      socket.off('resource_updated', handleUpdated);
    };
  }, [socket]);

  // Merge live Super Star items with static links; sort Super Stars first, then Stars, then rating
  const recommendedLinks = useMemo(() => {
    const normalizeUrl = (u?: string) => (u ? u.trim().replace(/\/+$/, '').toLowerCase() : '');
    const mergedMap = new Map<string, LinkItem>();
    const urlToId = new Map<string, string>();

    for (const item of links) {
      mergedMap.set(item.id, item);
      const norm = normalizeUrl(item.url);
      if (norm) urlToId.set(norm, item.id);
    }

    for (const sup of superStarItems) {
      const norm = normalizeUrl(sup.url);
      const key = mergedMap.has(sup.id) ? sup.id : (norm && urlToId.get(norm)) || sup.id;
      const existing = mergedMap.get(key);
      mergedMap.set(key, { ...existing, ...sup, isSuperStarred: true });
    }

    let filteredRecs = Array.from(mergedMap.values())
      .filter((item) => {
        const isSuper = item.isSuperStarred;
        const isStarred = item.isStarred;
        const isBadgeRec = !!(item.badge && (
          item.badge.includes('⭐') ||
          item.badge.includes('🔥') ||
          item.badge.includes('Top') ||
          item.badge.includes('Must Have') ||
          item.badge.includes('Recommended')
        ));
        const rating = getEffectiveRating(item, votes[item.id] || null);
        return isSuper || isStarred || isBadgeRec || rating.score >= 4.5;
      })
      .sort((a, b) => {
        if (a.isSuperStarred && !b.isSuperStarred) return -1;
        if (!a.isSuperStarred && b.isSuperStarred) return 1;
        if (a.isStarred && !b.isStarred) return -1;
        if (!a.isStarred && b.isStarred) return 1;
        const ratingA = getEffectiveRating(a, votes[a.id] || null).score;
        const ratingB = getEffectiveRating(b, votes[b.id] || null).score;
        return ratingB - ratingA;
      });

    if (filteredRecs.length === 0 && links.length > 0) {
      filteredRecs = [...links].slice(0, 4);
    }

    return filteredRecs.slice(0, 6);
  }, [links, superStarItems, votes]);

  const handleCopy = (e: React.MouseEvent, item: LinkItem) => {
    e.stopPropagation();
    navigator.clipboard.writeText(item.url);
    setCopiedId(item.id);
    showToast(`Copied URL for "${item.title}" to clipboard`, 'info');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleShare = async (e: React.MouseEvent, item: LinkItem) => {
    e.stopPropagation();
    if (navigator.share) {
      try {
        await navigator.share({
          title: item.title,
          text: item.description || `Check out ${item.title} on Freebies!`,
          url: item.url,
        });
        showToast(`Shared "${item.title}"!`, 'success');
      } catch (err: unknown) {
        if (err instanceof Error && err.name !== 'AbortError') {
          navigator.clipboard.writeText(item.url);
          showToast(`Copied link for "${item.title}" to clipboard!`, 'info');
        }
      }
    } else {
      navigator.clipboard.writeText(item.url);
      showToast(`Copied link for "${item.title}" to clipboard!`, 'info');
    }
  };

  const handleVote = (e: React.MouseEvent, item: LinkItem, currentVote: UserVote) => {
    e.stopPropagation();
    const newVote = currentVote === 'up' ? null : 'up';
    saveUserVote(item.id, newVote);
    setVotes(getUserVotes());
    if (newVote === 'up') {
      showToast(`Upvoted "${item.title}"`, 'success');
    } else {
      showToast(`Removed vote for "${item.title}"`, 'info');
    }
  };

  const handleBookmarkToggle = (item: LinkItem) => {
    onToggleBookmark(item);
  };

  if (recommendedLinks.length === 0) return null;

  return (
    <section className="bg-white dark:bg-zinc-900/80 border border-amber-300/80 dark:border-amber-500/30 rounded-2xl p-4 sm:p-5 mb-6 shadow-md backdrop-blur-md transition-colors relative overflow-hidden">
      {/* Background Subtle Gradient Glow */}
      <div className="absolute -top-24 -right-24 w-72 h-72 bg-amber-400/10 dark:bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-rose-400/10 dark:bg-rose-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Section Header */}
      <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-slate-200 dark:border-zinc-800 relative z-10">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-500/30 shadow-xs">
            <Star className="w-4 h-4 fill-amber-400 animate-spin-slow" />
          </div>
          <div>
            <h3 className="text-sm font-bold font-mono flex items-center gap-2 text-slate-900 dark:text-white">
              <span>{categoryTitle ? `TOP PRIORITY ${categoryTitle.toUpperCase()} SOURCES` : 'PRIORITY RECOMMENDED SOURCES'}</span>
              <span className="text-[10px] font-mono font-bold uppercase bg-gradient-to-r from-amber-500 to-rose-500 text-white px-2 py-0.5 rounded-full shadow-xs animate-pulse">
                ⭐ Verified Staff Picks
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Community-starred & essential ad-free resources prioritized for instant access.
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-800/60">
          <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
          <span>{recommendedLinks.length} Curated Essentials</span>
        </div>
      </div>

      {/* Grid of Recommended Links with Pulsing Border Gradient */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 relative z-10">
        {recommendedLinks.map((item) => {
          const isBookmarked = bookmarkedItems.some((b) => b.id === item.id);
          const ratingInfo = getEffectiveRating(item, votes[item.id] || null);
          const userVote = votes[item.id] || null;
          const isSuper = Boolean(item.isSuperStarred);
          const isPriorityBadge = Boolean(item.badge && (item.badge.includes('Starred') || item.badge.includes('Priority')));

          return (
            <div
              key={item.id}
              className={`group relative p-4 rounded-2xl flex flex-col justify-between transition-all hover:-translate-y-1 shadow-md overflow-hidden border ${
                isSuper
                  ? 'bg-gradient-to-b from-violet-50/90 via-white to-fuchsia-50/40 dark:from-violet-950/30 dark:via-zinc-900 dark:to-fuchsia-950/20 border-violet-300/80 dark:border-violet-700/60 ring-1 ring-violet-500/20'
                  : 'bg-gradient-to-b from-amber-50/90 via-white to-amber-50/30 dark:from-zinc-900 dark:via-zinc-900 dark:to-zinc-950/90 border-amber-300 dark:border-amber-500/40 recommended-gradient-border recommended-glow-pulse'
              }`}
            >
              <div>
                {/* Header row */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`p-1.5 rounded-lg font-bold border text-[10px] font-mono flex items-center gap-1 ${
                      isSuper
                        ? 'bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-500/30'
                        : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                    }`}>
                      {item.isOpenSource ? <Code className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                      <span>{item.subcategory}</span>
                    </span>

                    {isSuper ? (
                      <span className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-violet-200/80 dark:bg-violet-900/70 text-violet-900 dark:text-violet-200 border border-violet-300 dark:border-violet-600/70 flex items-center gap-1">
                        <Crown className="w-3 h-3 text-violet-600 dark:text-violet-300" />
                        <span>Super Star</span>
                      </span>
                    ) : (item.isStarred || !item.badge) ? (
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/60 flex items-center gap-1">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-600 dark:text-amber-300" />
                        <span>Starred</span>
                      </span>
                    ) : null}

                    {item.badge && !(isSuper && isPriorityBadge) && !(item.isStarred && !isSuper && isPriorityBadge) && (
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/60">
                        {item.badge}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => handleBookmarkToggle(item)}
                    className="p-1 rounded-lg text-slate-400 hover:text-amber-500 transition-colors"
                    title={isBookmarked ? 'Remove Bookmark' : 'Bookmark Link'}
                  >
                    <Star className={`w-4 h-4 ${isBookmarked ? 'text-amber-500 fill-amber-400' : 'text-amber-400 fill-amber-300'}`} />
                  </button>
                </div>

                {/* Title */}
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors flex items-center justify-between gap-1.5 mb-1.5"
                >
                  <span className="truncate flex items-center gap-1.5 font-sans">
                    {item.title}
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 animate-pulse" />
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 group-hover:text-amber-500 shrink-0" />
                </a>

                {/* Description */}
                <p className="text-xs text-slate-600 dark:text-zinc-300 line-clamp-2 leading-relaxed mb-3">
                  {item.description}
                </p>
              </div>

              {/* Bottom Metadata & Controls */}
              <div className="pt-2.5 border-t border-amber-200/80 dark:border-zinc-800 flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1 text-amber-700 dark:text-amber-300 font-bold bg-amber-100/80 dark:bg-amber-950/80 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800/80 text-[11px]">
                    <Star className="w-3 h-3 fill-amber-400" />
                    <span>{ratingInfo.score.toFixed(1)}</span>
                  </div>

                  {item.addedBy && (
                    <button
                      onClick={() => onOpenContributorProfile && onOpenContributorProfile(item.addedBy!)}
                      className="text-[10px] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors truncate max-w-[90px] hidden sm:inline-block"
                      title={`Added by @${item.addedBy}`}
                    >
                      @{item.addedBy}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={(e) => handleVote(e, item, userVote)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1 transition-all ${
                      userVote === 'up'
                        ? 'bg-emerald-100 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700/80'
                        : 'bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 text-slate-600 dark:text-zinc-400'
                    }`}
                    title="Upvote resource"
                  >
                    <ThumbsUp className="w-3 h-3" />
                    <span>{ratingInfo.votes}</span>
                  </button>

                  <button
                    onClick={(e) => handleShare(e, item)}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-400 transition-colors"
                    title="Share Link"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={(e) => handleCopy(e, item)}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-400 transition-colors"
                    title="Copy URL"
                  >
                    {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>

                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] flex items-center gap-1 transition-colors shadow-xs"
                  >
                    <span>Launch</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
