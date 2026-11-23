import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DashboardPage from '@/pages/DashboardPage';

vi.mock('@/components/LayoutShell', () => ({
  LayoutShell: ({ children }) => <div>{children}</div>,
}));

vi.mock('@/components/Header', () => ({
  default: () => <div>Header</div>,
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    fetchProductivityAnalytics: vi.fn(() => new Promise(() => {})),
  };
});

const renderDashboard = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <DashboardPage />
    </QueryClientProvider>
  );
};

describe('Dashboard skeleton loading state', () => {
  it('shows four pulse placeholders while analytics are loading', () => {
    const { container } = renderDashboard();
    const placeholders = container.querySelectorAll('.animate-pulse');

    expect(placeholders).toHaveLength(4);
    placeholders.forEach((placeholder) => {
      expect(placeholder).toHaveClass('rounded-3xl');
    });
  });
});
