'use client';

import { useState } from 'react';
import { Search, MoreHorizontal, UserX, UserCheck, Trash2 } from 'lucide-react';
import { useAdminUsers, useBanUser } from '@/services/queries';
import { apiClient } from '@/lib/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { AdminGuard } from '@/components/auth/role-guard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { TableSkeleton, ErrorState } from '@/components/common/skeletons';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { formatDate } from '@/lib/utils';

export default function AdminUsersPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [banDialog, setBanDialog] = useState<{ userId: string; name: string } | null>(null);
  const [banReason, setBanReason] = useState('');

  const { data, isLoading, isError } = useAdminUsers({ search: search || undefined, page, limit: 20 });
  const banMutation = useBanUser();

  const handleBan = () => {
    if (!banDialog || !banReason.trim()) return;
    banMutation.mutate(
      { id: banDialog.userId, reason: banReason },
      {
        onSuccess: () => {
          toast({ title: `User banned`, description: banDialog.name });
          setBanDialog(null);
          setBanReason('');
        },
        onError: () => toast({ title: 'Failed to ban user', variant: 'destructive' }),
      },
    );
  };

  const handleUnban = (userId: string, name: string) => {
    apiClient.patch(`/admin/users/${userId}/unban`).then(() => {
      toast({ title: 'User unbanned', description: name });
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    });
  };

  return (
    <AdminGuard>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Users</h1>
            <p className="text-muted-foreground mt-1">
              {data?.meta?.total?.toLocaleString() ?? '—'} registered users
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>

        {/* Table */}
        {isLoading ? (
          <TableSkeleton rows={10} cols={5} />
        ) : isError ? (
          <ErrorState />
        ) : (
          <div className="rounded-xl border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {['Name', 'Email', 'Role', 'Status', 'Joined', ''].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.items?.map((user: {
                  id: string; firstName: string; lastName: string; email: string;
                  role: string; isBanned: boolean; isEmailVerified: boolean;
                  createdAt: string; _count: { orders: number };
                }) => (
                  <tr key={user.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium">{user.firstName} {user.lastName}</div>
                      <div className="text-xs text-muted-foreground">{user._count.orders} orders</div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{user.email}</td>
                    <td className="px-4 py-3">
                      <Badge variant={user.role === 'ADMIN' ? 'default' : user.role === 'SELLER' ? 'secondary' : 'outline'}>
                        {user.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {user.isBanned ? (
                        <Badge variant="destructive">Banned</Badge>
                      ) : user.isEmailVerified ? (
                        <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">Active</Badge>
                      ) : (
                        <Badge variant="outline">Unverified</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(user.createdAt)}</td>
                    <td className="px-4 py-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {user.isBanned ? (
                            <DropdownMenuItem onClick={() => handleUnban(user.id, `${user.firstName} ${user.lastName}`)}>
                              <UserCheck className="mr-2 h-4 w-4" />
                              Unban User
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => setBanDialog({ userId: user.id, name: `${user.firstName} ${user.lastName}` })}
                            >
                              <UserX className="mr-2 h-4 w-4" />
                              Ban User
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {data?.meta && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
                <span>
                  Page {data.meta.page} of {data.meta.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={!data.meta.hasPreviousPage} onClick={() => setPage(p => p - 1)}>
                    Previous
                  </Button>
                  <Button variant="outline" size="sm" disabled={!data.meta.hasNextPage} onClick={() => setPage(p => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Ban dialog */}
      <Dialog open={!!banDialog} onOpenChange={() => setBanDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ban {banDialog?.name}?</DialogTitle>
            <DialogDescription>
              This will immediately revoke all sessions and prevent login. Provide a reason.
            </DialogDescription>
          </DialogHeader>
          <Input
            placeholder="Reason for ban..."
            value={banReason}
            onChange={(e) => setBanReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setBanDialog(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleBan} disabled={!banReason.trim() || banMutation.isPending}>
              {banMutation.isPending ? 'Banning...' : 'Ban User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminGuard>
  );
}
