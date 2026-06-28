'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth.store';
import { Skeleton } from '@/components/common/skeletons';

function Guard({
  children,
  allowed,
  redirectTo,
}: {
  children: React.ReactNode;
  allowed: string[];
  redirectTo: string;
}) {
  const { user, isAuthenticated } = useAuthStore();
  const router = useRouter();

  useEffect(() => {
    if (!isAuthenticated) {
      router.replace('/login');
      return;
    }
    if (user && !allowed.includes(user.role)) {
      router.replace(redirectTo);
    }
  }, [isAuthenticated, user, allowed, redirectTo, router]);

  if (!isAuthenticated || !user) {
    return (
      <div className="space-y-4 p-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-48" />
        <div className="grid grid-cols-4 gap-4 mt-6">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
      </div>
    );
  }

  if (!allowed.includes(user.role)) return null;
  return <>{children}</>;
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  return (
    <Guard allowed={['CUSTOMER', 'SELLER', 'ADMIN']} redirectTo="/login">
      {children}
    </Guard>
  );
}

export function SellerGuard({ children }: { children: React.ReactNode }) {
  return (
    <Guard allowed={['SELLER', 'ADMIN']} redirectTo="/">
      {children}
    </Guard>
  );
}

export function AdminGuard({ children }: { children: React.ReactNode }) {
  return (
    <Guard allowed={['ADMIN']} redirectTo="/">
      {children}
    </Guard>
  );
}
