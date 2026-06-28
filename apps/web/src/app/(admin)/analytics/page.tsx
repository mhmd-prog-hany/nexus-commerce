'use client';

import { useState } from 'react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { Users, ShoppingBag, TrendingUp, AlertCircle, CheckCircle } from 'lucide-react';
import { useAdminAnalytics, useAdminRevenueChart } from '@/services/queries';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton, ErrorState } from '@/components/common/skeletons';
import { AdminGuard } from '@/components/auth/role-guard';
import { formatPrice, formatDate } from '@/lib/utils';

const STATUS_COLORS: Record<string, string> = {
  PENDING: '#facc15', PAID: '#60a5fa', PROCESSING: '#a78bfa',
  SHIPPED: '#818cf8', DELIVERED: '#34d399', CANCELLED: '#f87171', REFUNDED: '#94a3b8',
};

function StatCard({
  title, value, sub, growth, icon: Icon,
}: { title: string; value: string; sub?: string; growth?: number; icon: React.ElementType }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="mt-1 text-2xl font-bold">{value}</p>
            {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
          </div>
          <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
            <Icon className="h-5 w-5" />
          </div>
        </div>
        {growth !== undefined && (
          <div className={`mt-3 flex items-center gap-1 text-xs font-medium ${growth >= 0 ? 'text-green-600' : 'text-red-500'}`}>
            <TrendingUp className={`h-3 w-3 ${growth < 0 ? 'rotate-180' : ''}`} />
            {growth > 0 ? '+' : ''}{growth}% from previous period
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminAnalyticsPage() {
  const [days, setDays] = useState(30);
  const { data: overview, isLoading, isError } = useAdminAnalytics(days);
  const { data: revenueChart } = useAdminRevenueChart(days);

  if (isError) return <ErrorState />;

  return (
    <AdminGuard>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Platform Analytics</h1>
            <p className="text-muted-foreground mt-1">
              Real-time overview of Nexus Commerce
            </p>
          </div>
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Pending actions banner */}
        {overview?.pendingActions && (
          (overview.pendingActions.pendingSellers > 0 || overview.pendingActions.pendingProducts > 0) && (
            <div className="grid sm:grid-cols-2 gap-3">
              {overview.pendingActions.pendingSellers > 0 && (
                <div className="flex items-center gap-3 rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 dark:border-yellow-900/40 dark:bg-yellow-900/20">
                  <AlertCircle className="h-4 w-4 text-yellow-600 shrink-0" />
                  <span className="text-sm text-yellow-800 dark:text-yellow-400">
                    <strong>{overview.pendingActions.pendingSellers}</strong> seller{overview.pendingActions.pendingSellers > 1 ? 's' : ''} awaiting approval
                  </span>
                </div>
              )}
              {overview.pendingActions.pendingProducts > 0 && (
                <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 dark:border-blue-900/40 dark:bg-blue-900/20">
                  <AlertCircle className="h-4 w-4 text-blue-600 shrink-0" />
                  <span className="text-sm text-blue-800 dark:text-blue-400">
                    <strong>{overview.pendingActions.pendingProducts}</strong> product{overview.pendingActions.pendingProducts > 1 ? 's' : ''} pending review
                  </span>
                </div>
              )}
            </div>
          )
        )}

        {/* Stat cards */}
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Users"
              value={overview?.totals.totalUsers.toLocaleString() ?? '0'}
              sub={`+${overview?.period.newUsers ?? 0} this period`}
              growth={overview?.growth.users}
              icon={Users}
            />
            <StatCard
              title="Total Orders"
              value={overview?.totals.totalOrders.toLocaleString() ?? '0'}
              sub={`+${overview?.period.newOrders ?? 0} this period`}
              growth={overview?.growth.orders}
              icon={ShoppingBag}
            />
            <StatCard
              title="Period Revenue"
              value={formatPrice(overview?.period.revenue ?? 0)}
              sub={`Last ${days} days`}
              growth={overview?.growth.revenue}
              icon={TrendingUp}
            />
            <StatCard
              title="Avg Order Value"
              value={
                overview?.period.newOrders
                  ? formatPrice(overview.period.revenue / overview.period.newOrders)
                  : '$0.00'
              }
              icon={TrendingUp}
            />
          </div>
        )}

        {/* Revenue chart */}
        <Card>
          <CardHeader>
            <CardTitle>Revenue Over Time</CardTitle>
            <CardDescription>Daily revenue across all sellers</CardDescription>
          </CardHeader>
          <CardContent>
            {!revenueChart ? (
              <Skeleton className="h-64 w-full rounded-lg" />
            ) : (
              <ResponsiveContainer width="100%" height={256}>
                <AreaChart data={revenueChart}>
                  <defs>
                    <linearGradient id="adminRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(d) =>
                      new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                    }
                  />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    formatter={(v: number) => [formatPrice(v), 'Revenue']}
                    labelFormatter={(d) => formatDate(d)}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    fill="url(#adminRevGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminGuard>
  );
}
