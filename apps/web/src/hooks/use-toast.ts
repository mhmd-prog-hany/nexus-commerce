'use client';

import { useState, useCallback } from 'react';

export interface Toast {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'destructive';
}

// Simple global toast store (no external dependency)
type ToastListener = (toasts: Toast[]) => void;
let toasts: Toast[] = [];
const listeners: Set<ToastListener> = new Set();

function notify() {
  listeners.forEach((l) => l([...toasts]));
}

export function addToast(toast: Omit<Toast, 'id'>) {
  const id = Math.random().toString(36).slice(2);
  toasts = [...toasts, { ...toast, id }];
  notify();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    notify();
  }, 4000);
}

export function useToast() {
  const [, forceUpdate] = useState(0);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    addToast(t);
    forceUpdate((n) => n + 1);
  }, []);

  return { toast, toasts };
}
