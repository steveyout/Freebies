'use client';

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { X, ExternalLink, MessageCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const DISCORD_INVITE_URL = 'https://discord.gg/FURdHhbtcm';
const STORAGE_KEY = 'freebies_discord_overlay_collapsed';

const DiscordLogo: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
  </svg>
);

export const DiscordOverlay: React.FC = () => {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === '1') {
        setCollapsed(true);
      }
    } catch {
      // ignore
    }
  }, []);

  if (!mounted || pathname?.startsWith('/admin')) {
    return null;
  }

  const handleCollapse = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCollapsed(true);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleExpand = () => {
    setCollapsed(false);
    try {
      localStorage.setItem(STORAGE_KEY, '0');
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed bottom-20 sm:bottom-6 left-4 sm:left-6 z-40">
      <AnimatePresence mode="wait">
        {collapsed ? (
          <motion.button
            key="discord-pill"
            type="button"
            initial={{ opacity: 0, scale: 0.85, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={handleExpand}
            aria-label="Open Discord Community"
            title="Join our Discord Community"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#5865F2] hover:bg-[#4752C4] text-white shadow-xl shadow-[#5865F2]/30 border border-white/15 transition-all cursor-pointer group"
          >
            <DiscordLogo className="w-4 h-4 shrink-0" />
            <span className="text-xs font-mono font-bold hidden sm:inline">Discord</span>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </motion.button>
        ) : (
          <motion.div
            key="discord-card"
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 16 }}
            transition={{ duration: 0.2 }}
            className="w-64 sm:w-72 rounded-2xl bg-white/95 dark:bg-zinc-900/95 border border-[#5865F2]/40 shadow-2xl shadow-[#5865F2]/20 backdrop-blur-md p-3.5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#5865F2] text-white flex items-center justify-center shadow-md shadow-[#5865F2]/30 shrink-0">
                  <DiscordLogo className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Discord Community
                    </h4>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-tight">
                    Live updates, requests &amp; chat
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCollapse}
                aria-label="Minimize Discord overlay"
                title="Minimize"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 px-3 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-mono font-bold flex items-center justify-center gap-2 shadow-md shadow-[#5865F2]/25 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Join Discord Server</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
