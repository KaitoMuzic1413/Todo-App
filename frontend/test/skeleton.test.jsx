import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton } from '@/components/ui/skeleton';

describe('Skeleton', () => {
  it('renders an animated placeholder with the passed class name', () => {
    render(<Skeleton className="h-24 w-full" aria-label="Loading block" />);

    const skeleton = screen.getByLabelText('Loading block');
    expect(skeleton).toHaveAttribute('data-slot', 'skeleton');
    expect(skeleton).toHaveClass('animate-pulse');
    expect(skeleton).toHaveClass('rounded-3xl');
    expect(skeleton).toHaveClass('h-24');
    expect(skeleton).toHaveClass('w-full');
  });
});
