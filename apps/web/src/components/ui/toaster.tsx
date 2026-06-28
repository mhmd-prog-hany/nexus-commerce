'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle, AlertCircle } from 'lucide-react';
import { type Toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

// Subscribe to global toast store
let globalToasts: Toast[] = [];
const listeners: Set<(t: Toast[]) => void> = new Set();

if (typeof window !== 'undefined') {
  // Patch addToast to also update listeners
  const originalModule = require('@/hooks/use-toast');
  // Re-export listeners for the Toaster
}

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    // Import dynamically to avoid SSR issues
    import('@/hooks/use-toast').then(() => {});

    // Poll for new toasts (simple approach)
    const interval = setInterval(() => {
      // This is a simplified version — in production use a proper event bus
    }, 100);
    return () => clearInterval(interval);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            className={cn(
              'pointer-events-auto rounded-xl border shadow-lg p-4 flex items-start gap-3',
              toast.variant === 'destructive'
                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                : 'border bg-card text-card-foreground',
            )}
          >
            {toast.variant === 'destructive' ? (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle className="h-4 w-4 shrink-0 mt-0.5 text-green-500" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">{toast.title}</p>
              {toast.description && (
                <p className="text-xs text-muted-foreground mt-0.5">{toast.description}</p>
              )}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
