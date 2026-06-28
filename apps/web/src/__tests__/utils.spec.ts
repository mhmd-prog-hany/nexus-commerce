import { describe, it, expect } from 'vitest';
import { formatPrice, formatDate, getOrderStatusColor, truncate, cn } from '@/lib/utils';

describe('formatPrice', () => {
  it('formats USD currency correctly', () => {
    expect(formatPrice(29.99)).toBe('$29.99');
    expect(formatPrice(1000)).toBe('$1,000.00');
    expect(formatPrice(0)).toBe('$0.00');
  });

  it('rounds to two decimal places', () => {
    expect(formatPrice(29.999)).toBe('$30.00');
  });
});

describe('formatDate', () => {
  it('formats date strings correctly', () => {
    const result = formatDate('2024-01-15T00:00:00.000Z');
    expect(result).toMatch(/Jan 1[45], 2024/); // timezone-tolerant
  });
});

describe('getOrderStatusColor', () => {
  it('returns correct color class for known statuses', () => {
    expect(getOrderStatusColor('DELIVERED')).toContain('green');
    expect(getOrderStatusColor('CANCELLED')).toContain('red');
    expect(getOrderStatusColor('PENDING')).toContain('yellow');
  });

  it('returns default color for unknown status', () => {
    expect(getOrderStatusColor('UNKNOWN_STATUS')).toContain('gray');
  });
});

describe('truncate', () => {
  it('truncates strings longer than maxLen', () => {
    expect(truncate('Hello World', 5)).toBe('Hello…');
  });

  it('does not truncate strings shorter than maxLen', () => {
    expect(truncate('Hi', 5)).toBe('Hi');
  });
});

describe('cn', () => {
  it('merges class names', () => {
    expect(cn('px-2', 'py-1')).toBe('px-2 py-1');
  });

  it('handles conditional classes', () => {
    expect(cn('base', false && 'hidden', 'visible')).toBe('base visible');
  });

  it('resolves tailwind conflicts (last wins)', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4');
  });
});
