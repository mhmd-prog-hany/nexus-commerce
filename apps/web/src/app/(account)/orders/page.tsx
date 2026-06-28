'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Package, ArrowRight } from 'lucide-react';
import { useOrders } from '@/services/queries';
import { AuthGuard } from '@/components/auth/role-guard';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OrderRowSkeleton, EmptyState, ErrorState } from '@/components/common/skeletons';
import { formatPrice, formatDate, getOrderStatusColor } from '@/lib/utils';

export default function OrdersPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useOrders({ page, limit: 10 });

  return (
    <AuthGuard>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">My Orders</h1>
          <p className="text-muted-foreground mt-1">
            {data?.meta?.total ?? 0} order{data?.meta?.total !== 1 ? 's' : ''}
          </p>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => <OrderRowSkeleton key={i} />)}
          </div>
        ) : isError ? (
          <ErrorState onRetry={refetch} />
        ) : data?.items?.length === 0 ? (
          <EmptyState
            icon={<Package className="h-8 w-8" />}
            title="No orders yet"
            description="When you place an order, it will appear here."
            action={{ label: 'Start shopping', href: '/search' }}
          />
        ) : (
          <div className="space-y-3">
            {data?.items?.map((order: {
              id: string; orderNumber: string; status: string;
              total: number; createdAt: string;
              items: Array<{
                id: string; productName: string; quantity: number;
                unitPrice: number; imageUrl?: string | null;
              }>;
              payment?: { status: string; paidAt?: string | null } | null;
            }) => (
              <div key={order.id} className="rounded-xl border bg-card p-4 hover:shadow-sm transition-shadow">
                {/* Order header */}
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">#{order.orderNumber}</span>
                      <Badge className={getOrderStatusColor(order.status)}>
                        {order.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Placed {formatDate(order.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{formatPrice(Number(order.total))}</p>
                    <p className="text-xs text-muted-foreground">
                      {order.items.length} item{order.items.length !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>

                {/* Order items preview */}
                <div className="flex gap-2 mb-4">
                  {order.items.slice(0, 4).map((item) => (
                    <div key={item.id} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border bg-muted">
                      {item.imageUrl ? (
                        <Image src={item.imageUrl} alt={item.productName} fill className="object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <Package className="h-5 w-5 text-muted-foreground" />
                        </div>
                      )}
                    </div>
                  ))}
                  {order.items.length > 4 && (
                    <div className="flex h-14 w-14 items-center justify-center rounded-lg border bg-muted text-xs font-medium text-muted-foreground">
                      +{order.items.length - 4}
                    </div>
                  )}
                </div>

                {/* Item names */}
                <p className="text-sm text-muted-foreground line-clamp-1">
                  {order.items.map((i) => i.productName).join(', ')}
                </p>

                <div className="mt-3 flex items-center justify-between">
                  <div className="text-xs text-muted-foreground">
                    {order.payment?.paidAt && `Paid ${formatDate(order.payment.paidAt)}`}
                  </div>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/account/orders/${order.id}`}>
                      View Details <ArrowRight className="ml-1 h-3 w-3" />
                    </Link>
                  </Button>
                </div>
              </div>
            ))}

            {/* Pagination */}
            {data?.meta && data.meta.totalPages > 1 && (
              <div className="flex justify-center gap-2 pt-2">
                <Button variant="outline" size="sm" disabled={!data.meta.hasPreviousPage} onClick={() => setPage(p => p - 1)}>
                  Previous
                </Button>
                <span className="flex items-center text-sm text-muted-foreground px-2">
                  {data.meta.page} / {data.meta.totalPages}
                </span>
                <Button variant="outline" size="sm" disabled={!data.meta.hasNextPage} onClick={() => setPage(p => p + 1)}>
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </AuthGuard>
  );
}
