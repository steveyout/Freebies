'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { getAllCategories } from '@/lib/data';
import { Category } from '@/types/directory';
import { 
  Database, 
  Search, 
  Plus, 
  Edit, 
  Trash2, 
  ExternalLink, 
  ThumbsUp, 
  ThumbsDown, 
  Star, 
  X,
  Code2,
  ShieldCheck,
  AlertTriangle,
  Check,
  CheckSquare,
  Square,
  MinusSquare,
  Sparkles,
  StarOff,
  Crown,
  ChevronLeft,
  ChevronRight,
  Activity
} from 'lucide-react';
import Link from 'next/link';
import { useSocket } from '@/hooks/useSocket';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';

interface ResourceItem {
  id: string;
  title: string;
  url: string;
  description: string;
  category: string;
  subcategory: string;
  tags: string[];
  safetyRating: string;
  badge?: string | null;
  score: number;
  upvotesCount: number;
  downvotesCount: number;
  isStarred: boolean;
  isSuperStarred?: boolean;
  isOpenSource: boolean;
  isNoAds: boolean;
  isNoReg: boolean;
  createdAt: string;
}

export default function AdminResourcesPage() {
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [starFilter, setStarFilter] = useState<'all' | 'super_starred' | 'starred'>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<ResourceItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepResult, setSweepResult] = useState<{
    checked: number;
    online: number;
    broken: { id: string; title: string; url: string; category: string; status: number | 'error'; reason: string }[];
  } | null>(null);

  // Multi-select bulk state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // ConfirmDialog state
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    mode: 'single' | 'bulk';
    targetId?: string;
    targetTitle?: string;
  }>({
    isOpen: false,
    mode: 'single',
  });

  // Category options for dropdowns (static + dynamic from /api/admin/categories)
  const [categoryOptions, setCategoryOptions] = useState<Category[]>(() => getAllCategories());

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    url: '',
    description: '',
    category: 'adblocking',
    subcategory: 'Extensions',
    safetyRating: 'Safe',
    isStarred: false,
    isSuperStarred: false,
    isOpenSource: false,
  });

  const { socket } = useSocket();

  // Fetch live categories for dropdowns
  useEffect(() => {
    let isMounted = true;
    fetch('/api/admin/categories')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isMounted || !data?.categories || !Array.isArray(data.categories)) return;
        const base = getAllCategories();
        const mergedMap = new Map<string, Category>();
        base.forEach((c) => mergedMap.set(c.id, c));
        data.categories.forEach((c: Category) => {
          const existing = mergedMap.get(c.id);
          if (!existing) {
            mergedMap.set(c.id, c);
          } else {
            const subMap = new Map(existing.subcategories.map((s) => [s.name.toLowerCase(), s]));
            (c.subcategories || []).forEach((s) => {
              if (!subMap.has(s.name.toLowerCase())) {
                subMap.set(s.name.toLowerCase(), s);
              }
            });
            mergedMap.set(c.id, { ...existing, ...c, subcategories: Array.from(subMap.values()) });
          }
        });
        setCategoryOptions(Array.from(mergedMap.values()));
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  const selectedFormCategory = useMemo(
    () => categoryOptions.find((c) => c.id === formData.category) || categoryOptions[0],
    [categoryOptions, formData.category]
  );

  const handleFormCategoryChange = (nextCatId: string) => {
    const cat = categoryOptions.find((c) => c.id === nextCatId);
    const firstSub = cat?.subcategories?.[0]?.name || 'General';
    setFormData((prev) => ({
      ...prev,
      category: nextCatId,
      subcategory: firstSub,
    }));
  };

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchResources = async () => {
    try {
      setLoading(true);
      const queryParams = new URLSearchParams();
      queryParams.set('page', String(page));
      queryParams.set('limit', String(limit));
      if (selectedCategory !== 'all') queryParams.set('category', selectedCategory);
      if (starFilter !== 'all') queryParams.set('starFilter', starFilter);
      if (debouncedSearch) queryParams.set('search', debouncedSearch);

      const res = await fetch(`/api/admin/resources?${queryParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setResources(data.resources || []);
        setTotal(data.total ?? (data.resources?.length || 0));
        setTotalPages(data.totalPages ?? 1);
      }
    } catch (err) {
      console.error('Failed to fetch resources:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResources();
    setSelectedIds(new Set()); // Reset selection on filter/page change
  }, [selectedCategory, starFilter, debouncedSearch, page, limit]);

  // Real-time updates via Socket.IO
  useEffect(() => {
    if (!socket) return;

    const handleVote = (payload: { resourceId: string; score: number; upvotesCount: number; downvotesCount: number }) => {
      setResources((prev) =>
        prev
          .map((r) =>
            r.id === payload.resourceId
              ? {
                  ...r,
                  score: payload.score ?? r.score,
                  upvotesCount: payload.upvotesCount ?? r.upvotesCount,
                  downvotesCount: payload.downvotesCount ?? r.downvotesCount,
                }
              : r
          )
          .sort((a, b) => {
            if (a.isStarred && !b.isStarred) return -1;
            if (!a.isStarred && b.isStarred) return 1;
            return b.score - a.score;
          })
      );
    };

    const handleResourceChanged = () => fetchResources();

    socket.on('vote_updated', handleVote);
    socket.on('resource_created', handleResourceChanged);
    socket.on('resource_updated', handleResourceChanged);
    socket.on('resource_deleted', handleResourceChanged);

    return () => {
      socket.off('vote_updated', handleVote);
      socket.off('resource_created', handleResourceChanged);
      socket.off('resource_updated', handleResourceChanged);
      socket.off('resource_deleted', handleResourceChanged);
    };
  }, [socket]);

  // Selection handlers
  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === resources.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(resources.map((r) => r.id)));
    }
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleOpenCreate = () => {
    setEditingResource(null);
    setFormData({
      title: '',
      url: '',
      description: '',
      category: 'adblocking',
      subcategory: 'Extensions',
      safetyRating: 'Safe',
      isStarred: false,
      isSuperStarred: false,
      isOpenSource: false,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (res: ResourceItem) => {
    setEditingResource(res);
    setFormData({
      title: res.title,
      url: res.url,
      description: res.description,
      category: res.category,
      subcategory: res.subcategory,
      safetyRating: res.safetyRating || 'Safe',
      isStarred: res.isStarred,
      isSuperStarred: Boolean(res.isSuperStarred),
      isOpenSource: res.isOpenSource,
    });
    setIsModalOpen(true);
  };

  const handleToggleSuperStar = async (item: ResourceItem) => {
    const nextSuper = !item.isSuperStarred;
    setResources((prev) =>
      prev
        .map((r) => (r.id === item.id ? { ...r, isSuperStarred: nextSuper } : r))
        .sort((a, b) => {
          const aSup = a.id === item.id ? nextSuper : Boolean(a.isSuperStarred);
          const bSup = b.id === item.id ? nextSuper : Boolean(b.isSuperStarred);
          if (aSup !== bSup) return aSup ? -1 : 1;
          if (a.isStarred !== b.isStarred) return a.isStarred ? -1 : 1;
          return b.score - a.score;
        })
    );

    try {
      await fetch(`/api/admin/resources/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isSuperStarred: nextSuper }),
      });
    } catch (err) {
      console.error('Failed to toggle super star:', err);
      fetchResources();
    }
  };

  const handleToggleStar = async (item: ResourceItem) => {
    const nextStarred = !item.isStarred;
    setResources((prev) =>
      prev
        .map((r) => (r.id === item.id ? { ...r, isStarred: nextStarred } : r))
        .sort((a, b) => {
          const aStar = a.id === item.id ? nextStarred : a.isStarred;
          const bStar = b.id === item.id ? nextStarred : b.isStarred;
          if (aStar && !bStar) return -1;
          if (!aStar && bStar) return 1;
          return b.score - a.score;
        })
    );

    try {
      await fetch(`/api/admin/resources/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isStarred: nextStarred }),
      });
    } catch (err) {
      console.error('Failed to toggle star:', err);
      fetchResources();
    }
  };

  const handleSaveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingResource) {
        // Update
        const res = await fetch(`/api/admin/resources/${editingResource.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(formData),
        });
        if (res.ok) {
          setIsModalOpen(false);
          fetchResources();
        }
      } else {
        // Create
        const res = await fetch('/api/admin/resources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(formData),
        });
        if (res.ok) {
          setIsModalOpen(false);
          fetchResources();
        }
      }
    } catch (err) {
      console.error('Error saving resource:', err);
    } finally {
      setSaving(false);
    }
  };

  // Open single delete dialog
  const openSingleDelete = (id: string, title: string) => {
    setDeleteConfirm({
      isOpen: true,
      mode: 'single',
      targetId: id,
      targetTitle: title,
    });
  };

  // Open bulk delete dialog
  const openBulkDelete = () => {
    if (selectedIds.size === 0) return;
    setDeleteConfirm({
      isOpen: true,
      mode: 'bulk',
    });
  };

  // Execute deletion
  const handleConfirmDelete = async () => {
    if (deleteConfirm.mode === 'single' && deleteConfirm.targetId) {
      const id = deleteConfirm.targetId;
      try {
        setActionLoading(id);
        const res = await fetch(`/api/admin/resources/${id}`, { method: 'DELETE' });
        if (res.ok) {
          setResources((prev) => prev.filter((r) => r.id !== id));
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }
      } catch (err) {
        console.error('Error deleting resource:', err);
      } finally {
        setActionLoading(null);
        setDeleteConfirm((prev) => ({ ...prev, isOpen: false }));
      }
    } else if (deleteConfirm.mode === 'bulk') {
      const ids = Array.from(selectedIds);
      try {
        setActionLoading('bulk');
        const res = await fetch('/api/admin/resources/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', ids }),
        });
        if (res.ok) {
          setResources((prev) => prev.filter((r) => !selectedIds.has(r.id)));
          setSelectedIds(new Set());
        }
      } catch (err) {
        console.error('Error in bulk delete:', err);
      } finally {
        setActionLoading(null);
        setDeleteConfirm((prev) => ({ ...prev, isOpen: false }));
      }
    }
  };

  // Bulk Star Priority
  const handleBulkStar = async (starState: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    try {
      setActionLoading('bulk');
      const res = await fetch('/api/admin/resources/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: starState ? 'star' : 'unstar', ids }),
      });
      if (res.ok) {
        setResources((prev) =>
          prev.map((r) => (selectedIds.has(r.id) ? { ...r, isStarred: starState } : r))
        );
        setSelectedIds(new Set());
      }
    } catch (err) {
      console.error('Error in bulk star:', err);
    } finally {
      setActionLoading(null);
    }
  };

  // Bulk Super Star / Un-Super Star
  const handleBulkSuperStar = async (superStarState: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    try {
      setActionLoading('bulk');
      const res = await fetch('/api/admin/resources/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: superStarState ? 'super_star' : 'unsuper_star', ids }),
      });
      if (res.ok) {
        setResources((prev) =>
          prev.map((r) => (selectedIds.has(r.id) ? { ...r, isSuperStarred: superStarState } : r))
        );
        setSelectedIds(new Set());
        fetchResources();
      }
    } catch (err) {
      console.error('Error in bulk super star:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleHealthSweep = async () => {
    setSweeping(true);
    try {
      const res = await fetch('/api/admin/health-sweep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          limit: 25,
          category: selectedCategory,
          offset: (page - 1) * limit,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setSweepResult({
          checked: data.checked ?? 0,
          online: data.online ?? 0,
          broken: Array.isArray(data.broken) ? data.broken : [],
        });
      }
    } catch (err) {
      console.error('Health sweep failed:', err);
    } finally {
      setSweeping(false);
    }
  };

  const categories = categoryOptions.map((c) => c.id);
  const isAllSelected = resources.length > 0 && selectedIds.size === resources.length;
  const isPartiallySelected = selectedIds.size > 0 && selectedIds.size < resources.length;

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Database className="w-6 h-6 text-indigo-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">Dynamic Resource Directory</h1>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Dynamic community ranking determined live by public votes (<span className="text-emerald-400 font-mono">score = upvotes - downvotes</span>). Star priority resources to pin them on top.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleHealthSweep}
            disabled={sweeping}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
          >
            <Activity className={`w-4 h-4 text-emerald-400 ${sweeping ? 'animate-pulse' : ''}`} />
            <span>{sweeping ? 'Sweeping 25 Links...' : 'Link Health Sweep'}</span>
          </button>

          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/30 transition-all hover:scale-105 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Resource</span>
          </button>
        </div>
      </div>

      {/* Link Health Sweep Results Panel */}
      {sweepResult && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span className="font-bold text-white">
                Health Sweep Complete:
              </span>
              <span className="text-slate-300">
                Checked <strong>{sweepResult.checked}</strong> •{' '}
                <span className="text-emerald-400 font-semibold">{sweepResult.online} online</span> •{' '}
                <span className="text-rose-400 font-semibold">{sweepResult.broken.length} broken/unreachable</span>
              </span>
            </div>
            <button
              onClick={() => setSweepResult(null)}
              className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {sweepResult.broken.length > 0 && (
            <div className="divide-y divide-slate-800 rounded-xl bg-slate-950/70 border border-slate-800 max-h-56 overflow-y-auto">
              {sweepResult.broken.map((b) => (
                <div key={b.id} className="p-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white truncate">{b.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-mono text-[10px]">
                        {b.reason}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate font-mono">{b.url}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={b.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-slate-400 hover:text-indigo-400 bg-slate-900 rounded-lg"
                      title="Test URL"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      onClick={() => openSingleDelete(b.id, b.title)}
                      className="p-1.5 text-rose-400 hover:bg-rose-950/60 bg-slate-900 rounded-lg cursor-pointer"
                      title="Delete Broken Resource"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filter / Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            onClick={() => { setSelectedCategory('all'); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            All Categories ({total})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => { setSelectedCategory(cat); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap capitalize cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 sm:ml-auto">
          <select
            value={starFilter}
            onChange={(e) => { setStarFilter(e.target.value as any); setPage(1); }}
            className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">All Priorities</option>
            <option value="super_starred">👑 Super Starred</option>
            <option value="starred">⭐ Priority Starred</option>
          </select>

          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search resources by title or URL..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {/* Ranked Resources Table */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        {loading ? (
          <div className="py-16 text-center text-slate-400 text-sm">
            <div className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            Loading dynamic ranking...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/80 text-slate-400 font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-3 px-3 w-10 text-center">
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                      title={isAllSelected ? 'Deselect all' : 'Select all'}
                    >
                      {isAllSelected ? (
                        <CheckSquare className="w-4 h-4 text-amber-400" />
                      ) : isPartiallySelected ? (
                        <MinusSquare className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-3 w-16 text-center">Rank</th>
                  <th className="py-3 px-4">Resource</th>
                  <th className="py-3 px-4">Category / Section</th>
                  <th className="py-3 px-4 text-center">Dynamic Score</th>
                  <th className="py-3 px-4 text-center">Votes Breakdown</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {resources.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      No resources found.
                    </td>
                  </tr>
                ) : (
                  resources.map((item, index) => {
                    const isSelected = selectedIds.has(item.id);
                    return (
                      <tr 
                        key={item.id} 
                        className={`transition-colors ${
                          isSelected ? 'bg-amber-500/10 hover:bg-amber-500/15' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        {/* Checkbox */}
                        <td className="py-3.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleSelect(item.id)}
                            className={`p-1 rounded border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-amber-500 border-amber-500 text-slate-950'
                                : 'border-slate-700 hover:border-slate-500 text-transparent hover:text-slate-600 bg-slate-950/40'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </td>

                        {/* Dynamic Rank */}
                        <td className="py-3.5 px-3 text-center">
                          <span
                            className={`font-mono font-bold text-xs px-2 py-0.5 rounded-lg ${
                              item.isSuperStarred
                                ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                                : item.isStarred
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : index === 0 && page === 1
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'text-slate-500'
                            }`}
                          >
                            {item.isSuperStarred ? '👑' : item.isStarred ? '⭐' : `#${(page - 1) * limit + index + 1}`}
                          </span>
                        </td>

                        {/* Title & Info */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-100">{item.title}</span>
                            {item.isSuperStarred && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 border border-violet-500/40">
                                <Crown className="w-3 h-3 text-violet-400" />
                                <span>Super Star</span>
                              </span>
                            )}
                            {item.isStarred && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                <span>Priority</span>
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate max-w-sm mt-0.5">
                            {item.description}
                          </p>
                        </td>

                        {/* Category */}
                        <td className="py-3.5 px-4">
                          <span className="inline-block px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-medium text-[11px]">
                            {item.category}
                          </span>
                          <span className="text-slate-500 block text-[10px] mt-0.5 font-mono">
                            {item.subcategory}
                          </span>
                        </td>

                        {/* Score */}
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`font-mono text-sm font-bold ${
                              item.score > 0
                                ? 'text-emerald-400'
                                : item.score < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {item.score > 0 ? `+${item.score}` : item.score}
                          </span>
                        </td>

                        {/* Votes Breakdown */}
                        <td className="py-3.5 px-4 text-center">
                          <span className="font-mono text-[11px] text-emerald-400">
                            {item.upvotesCount}▲
                          </span>
                          <span className="text-slate-600 mx-1">/</span>
                          <span className="font-mono text-[11px] text-rose-400">
                            {item.downvotesCount}▼
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* 1-Click Super Star Toggle */}
                            <button
                              onClick={() => handleToggleSuperStar(item)}
                              title={item.isSuperStarred ? 'Remove Super Star' : 'Pin as Super Star (Top)'}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                item.isSuperStarred
                                  ? 'text-violet-300 bg-violet-500/25 hover:bg-violet-500/35'
                                  : 'text-slate-500 hover:text-violet-400 hover:bg-slate-800'
                              }`}
                            >
                              <Crown className={`w-3.5 h-3.5 ${item.isSuperStarred ? 'text-violet-400' : ''}`} />
                            </button>

                            {/* 1-Click Priority Star Toggle */}
                            <button
                              onClick={() => handleToggleStar(item)}
                              title={item.isStarred ? 'Remove Priority Star' : 'Star as Priority Resource'}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                item.isStarred
                                  ? 'text-amber-300 bg-amber-500/20 hover:bg-amber-500/30'
                                  : 'text-slate-500 hover:text-amber-400 hover:bg-slate-800'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${item.isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
                            </button>

                            <Link
                              href={`/resource/${item.id}`}
                              target="_blank"
                              title="View Public Page"
                              className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                            <button
                              onClick={() => handleOpenEdit(item)}
                              title="Edit Resource"
                              className="p-1.5 text-slate-400 hover:text-indigo-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => openSingleDelete(item.id, item.title)}
                              title="Delete Resource"
                              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-800 bg-slate-950/60 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              Showing{' '}
              <strong className="text-white">
                {total === 0 ? 0 : (page - 1) * limit + 1}
              </strong>
              –
              <strong className="text-white">
                {Math.min(page * limit, total)}
              </strong>{' '}
              of <strong className="text-white">{total}</strong> resources
            </span>

            <select
              value={limit}
              onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}
              className="px-2 py-1 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-300 focus:outline-none cursor-pointer"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 text-slate-300 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            <span className="px-3 py-1 font-mono text-slate-300">
              Page <strong className="text-white">{page}</strong> / {totalPages}
            </span>

            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 disabled:opacity-40 text-slate-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Floating Sticky Bulk Actions Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 border border-slate-700/80 shadow-2xl backdrop-blur-md rounded-2xl px-5 py-3.5 flex items-center gap-4 text-xs animate-in slide-in-from-bottom duration-200">
          <div className="flex items-center gap-2 pr-3 border-r border-slate-700">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
            <span className="font-bold text-white">
              {selectedIds.size} <span className="font-normal text-slate-300">selected</span>
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => handleBulkSuperStar(true)}
              disabled={actionLoading === 'bulk'}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold shadow-md shadow-violet-600/25 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Bulk Super Star</span>
            </button>

            <button
              onClick={() => handleBulkStar(true)}
              disabled={actionLoading === 'bulk'}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shadow-md shadow-amber-500/20 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Star className="w-3.5 h-3.5 fill-slate-950 text-slate-950" />
              <span>Bulk Star Priority</span>
            </button>

            <button
              onClick={() => handleBulkStar(false)}
              disabled={actionLoading === 'bulk'}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition-all disabled:opacity-50 cursor-pointer"
            >
              <StarOff className="w-3.5 h-3.5" />
              <span>Bulk Unstar</span>
            </button>

            <button
              onClick={openBulkDelete}
              disabled={actionLoading === 'bulk'}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold shadow-md shadow-rose-600/30 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Bulk Delete ({selectedIds.size})</span>
            </button>

            <button
              onClick={handleClearSelection}
              disabled={actionLoading === 'bulk'}
              className="px-3 py-2 rounded-xl text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Styled Delete ConfirmDialog */}
      <ConfirmDialog
        isOpen={deleteConfirm.isOpen}
        onClose={() => setDeleteConfirm((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleConfirmDelete}
        title={deleteConfirm.mode === 'single' ? 'Permanently Delete Resource' : 'Bulk Delete Resources'}
        description={
          deleteConfirm.mode === 'single'
            ? 'This action cannot be undone. This resource and its voting statistics will be permanently removed from the live directory.'
            : `Are you sure you want to permanently delete all ${selectedIds.size} selected resources? All associated votes and comments will also be cleaned up.`
        }
        itemTitle={deleteConfirm.targetTitle}
        confirmText="Confirm Delete"
        cancelText="Cancel"
        type="danger"
        isLoading={actionLoading === (deleteConfirm.targetId || 'bulk')}
      />

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingResource ? `Edit: ${editingResource.title}` : 'Add New Resource'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveResource} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Target URL</label>
                <input
                  type="url"
                  required
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                  <select
                    required
                    value={formData.category}
                    onChange={(e) => handleFormCategoryChange(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat.id} value={cat.id} className="bg-slate-900">
                        {cat.name}
                      </option>
                    ))}
                    {!categoryOptions.some((c) => c.id === formData.category) && formData.category && (
                      <option value={formData.category} className="bg-slate-900">
                        {formData.category}
                      </option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Subcategory</label>
                  <select
                    required
                    value={formData.subcategory}
                    onChange={(e) => setFormData({ ...formData, subcategory: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    {selectedFormCategory?.subcategories && selectedFormCategory.subcategories.length > 0 ? (
                      selectedFormCategory.subcategories.map((sub) => (
                        <option key={sub.id} value={sub.name} className="bg-slate-900">
                          {sub.name}
                        </option>
                      ))
                    ) : (
                      <option value="General" className="bg-slate-900">
                        General
                      </option>
                    )}
                    {formData.subcategory &&
                      !selectedFormCategory?.subcategories?.some((s) => s.name === formData.subcategory) &&
                      formData.subcategory !== 'General' && (
                        <option value={formData.subcategory} className="bg-slate-900">
                          {formData.subcategory}
                        </option>
                      )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Safety Rating</label>
                  <select
                    value={formData.safetyRating}
                    onChange={(e) => setFormData({ ...formData, safetyRating: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="Safe" className="bg-slate-900">Safe</option>
                    <option value="Use Adblock" className="bg-slate-900">Use Adblock</option>
                    <option value="Requires Registration" className="bg-slate-900">Requires Registration</option>
                    <option value="Freemium" className="bg-slate-900">Freemium</option>
                    <option value="Torrent" className="bg-slate-900">Torrent</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-5 flex-wrap py-2">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isSuperStarred}
                    onChange={(e) => setFormData({ ...formData, isSuperStarred: e.target.checked })}
                    className="rounded border-slate-700 text-violet-600 focus:ring-violet-500"
                  />
                  <span className="flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5 text-violet-400" />
                    <span>Super Star (Top Pinned)</span>
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isStarred}
                    onChange={(e) => setFormData({ ...formData, isStarred: e.target.checked })}
                    className="rounded border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                    <span>Priority Resource (Staff Pick)</span>
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isOpenSource}
                    onChange={(e) => setFormData({ ...formData, isOpenSource: e.target.checked })}
                    className="rounded border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Open Source (FOSS)</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingResource ? 'Update Resource' : 'Create Resource'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
