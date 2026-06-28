'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { TrendingUp, Package, ShoppingBag, AlertTriangle, Plus, ArrowRight } from 'lucide-react';
import { useSellerRevenue, useSellerTopProducts, useSellerInventory, useSellerStore } from '@/services/queries';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton, ErrorState } from '@/components/common/skeletons';
import { formatPrice, formatDate } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SellerGuard } from '@/components/auth/role-guard';

function MetricCard({
  title, value, sub, icon: Icon, trend,
}: { title: string; value: string; sub?: string; icon: React.ElementType; trend?: number }) {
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
        {trend !== undefined && (
          <div className={`mt-3 flex items-center gap-1 text-xs font-medium ${trend >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            <TrendingUp className={`h-3 w-3 ${trend < 0 ? 'rotate-180' : ''}`} />
            {Math.abs(trend)}% vs last period
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function SellerDashboardPage() {
  const [days, setDays] = useState(30);
  const { data: store } = useSellerStore();
  const { data: revenue, isLoading: revenueLoading } = useSellerRevenue(days);
  const { data: topProducts } = useSellerTopProducts();
  const { data: inventory } = useSellerInventory();

  const lowStockCount = inventory?.lowStock?.length ?? 0;
  const outOfStockCount = inventory?.outOfStock?.length ?? 0;

  return (
    <SellerGuard>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold">Dashboard</h1>
            <p className="text-muted-foreground mt-1">
              {store?.storeName} · {store?.status === 'APPROVED' ? (
                <span className="text-green-600 font-medium">Active</span>
              ) : (
                <span className="text-yellow-600 font-medium">{store?.status}</span>
              )}
            </p>
          </div>
          <Button asChild>
            <Link href="/seller/products/new">
              <Plus className="mr-2 h-4 w-4" />
              New Product
            </Link>
          </Button>
        </div>

        {/* Alerts */}
        {(lowStockCount > 0 || outOfStockCount > 0) && (
          <div className="flex flex-col sm:flex-row gap-3">
            {outOfStockCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {outOfStockCount} variant{outOfStockCount > 1 ? 's' : ''} out of stock
                <Link href="/seller/inventory" className="ml-auto font-medium underline">
                  Manage
                </Link>
              </div>
            )}
            {lowStockCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:border-yellow-900/50 dark:bg-yellow-900/20 dark:text-yellow-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {lowStockCount} variant{lowStockCount > 1 ? 's' : ''} running low
              </div>
            )}
          </div>
        )}

        {/* Metric cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Total Revenue"
            value={formatPrice(Number(store?.totalRevenue ?? 0))}
            icon={TrendingUp}
          />
          <MetricCard
            title="Total Orders"
            value={String(store?.totalOrders ?? 0)}
            icon={ShoppingBag}
          />
          <MetricCard
            title="Period Revenue"
            value={formatPrice(revenue?.totalRevenue ?? 0)}
            sub={`Last ${days} days`}
            icon={TrendingUp}
          />
          <MetricCard
            title="Low Stock Items"
            value={String(lowStockCount + outOfStockCount)}
            sub="Needs attention"
            icon={Package}
          />
        </div>

        {/* Revenue chart */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Revenue Over Time</CardTitle>
              <CardDescription>Daily revenue from delivered orders</CardDescription>
            </div>
            <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="90">Last 90 days</SelectItem>
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent>
            {revenueLoading ? (
              <Skeleton className="h-56 w-full rounded-lg" />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={revenue?.dailyRevenue ?? []}>
                  <defs>
                    <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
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
                    fill="url(#revenueGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Top products */}
        {topProducts && topProducts.length > 0 && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Top Products</CardTitle>
                <CardDescription>By units sold</CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/seller/products">
                  View all <ArrowRight className="ml-1 h-3 w-3" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {topProducts.slice(0, 5).map((p: {
                  id: string; name: string; slug: string;
                  soldCount: number; avgRating: number; basePrice: number;
                }, i: number) => (
                  <div key={p.id} className="flex items-center gap-4">
                    <span className="w-5 text-sm font-bold text-muted-foreground">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.soldCount} sold · {Number(p.avgRating).toFixed(1)} rating
                      </p>
                    </div>
                    <span className="text-sm font-semibold shrink-0">
                      {formatPrice(Number(p.basePrice))}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </SellerGuard>
  );
}
