'use client';

import { useState } from 'react';
import { CheckCircle, XCircle, MoreHorizontal, Search } from 'lucide-react';
import { useAdminSellers, useApproveSeller } from '@/services/queries';
import { apiClient } from '@/lib/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { AdminGuard } from '@/components/auth/role-guard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TableSkeleton, ErrorState } from '@/components/common/skeletons';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { formatDate, formatPrice } from '@/lib/utils';

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
  APPROVED: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
  SUSPENDED: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  REJECTED: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400',
};

export default function AdminSellersPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [suspendDialog, setSuspendDialog] = useState<{ id: string; name: string } | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  const params: Record<string, unknown> = { page, limit: 20 };
  if (statusFilter !== 'ALL') params.status = statusFilter;

  const { data, isLoading, isError } = useAdminSellers(params);
  const approveMutation = useApproveSeller();

  const handleSuspend = () => {
    if (!suspendDialog || !suspendReason.trim()) return;
    apiClient.patch(`/sellers/${suspendDialog.id}/suspend`, { reason: suspendReason }).then(() => {
      toast({ title: 'Seller suspended', description: suspendDialog.name });
      setSuspendDialog(null);
      setSuspendReason('');
      qc.invalidateQueries({ queryKey: ['admin', 'sellers'] });
    });
  };

  return (
    <AdminGuard>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Sellers</h1>
          <p className="text-muted-foreground mt-1">
            {data?.meta?.total?.toLocaleString() ?? '—'} seller accounts
          </p>
        </div>

        {/* Filters */}
        <div className="flex gap-3 flex-wrap">
          <div className="relative max-w-xs flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search sellers..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              <SelectItem value="PENDING">Pending</SelectItem>
              <SelectItem value="APPROVED">Approved</SelectItem>
              <SelectItem value="SUSPENDED">Suspended</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        {isLoading ? (
          <TableSkeleton rows={8} cols={5} />
        ) : isError ? (
          <ErrorState />
        ) : (
          <div className="rounded-xl border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {['Store', 'Owner', 'Status', 'Revenue', 'Products', ''].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.items?.map((seller: {
                  id: string; storeName: string; storeSlug: string; status: string;
                  totalRevenue: number; createdAt: string;
                  user: { email: string; firstName: string; lastName: string };
                  _count: { products: number };
                }) => (
                  <tr key={seller.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium">{seller.storeName}</div>
                      <div className="text-xs text-muted-foreground">/{seller.storeSlug}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm">{seller.user.firstName} {seller.user.lastName}</div>
                      <div className="text-xs text-muted-foreground">{seller.user.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[seller.status] ?? ''}`}>
                        {seller.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium">{formatPrice(Number(seller.totalRevenue))}</td>
                    <td className="px-4 py-3 text-muted-foreground">{seller._count.products}</td>
                    <td className="px-4 py-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {seller.status === 'PENDING' && (
                            <DropdownMenuItem
                              className="text-green-600"
                              onClick={() =>
                                approveMutation.mutate(seller.id, {
                                  onSuccess: () => toast({ title: 'Seller approved', description: seller.storeName }),
                                })
                              }
                            >
                              <CheckCircle className="mr-2 h-4 w-4" />
                              Approve
                            </DropdownMenuItem>
                          )}
                          {seller.status === 'APPROVED' && (
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => setSuspendDialog({ id: seller.id, name: seller.storeName })}
                            >
                              <XCircle className="mr-2 h-4 w-4" />
                              Suspend
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {data?.meta && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
                <span>Page {data.meta.page} of {data.meta.totalPages}</span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={!data.meta.hasPreviousPage} onClick={() => setPage(p => p - 1)}>Previous</Button>
                  <Button variant="outline" size="sm" disabled={!data.meta.hasNextPage} onClick={() => setPage(p => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog open={!!suspendDialog} onOpenChange={() => setSuspendDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend {suspendDialog?.name}?</DialogTitle>
            <DialogDescription>
              The seller will lose access to their dashboard and new listings will be hidden.
            </DialogDescription>
          </DialogHeader>
          <Input
            placeholder="Reason for suspension..."
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendDialog(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleSuspend} disabled={!suspendReason.trim()}>
              Suspend
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminGuard>
  );
}
