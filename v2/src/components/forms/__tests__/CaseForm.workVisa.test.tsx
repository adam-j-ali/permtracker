import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../test-utils/render-utils';
import { CaseForm } from '../CaseForm';

// The case kinds wait for their Privacy Policy line (WORK_VISA_CASES_OPEN in convex/lib/perm/workVisa.ts): while it's
// off the form is exactly the green card form, and once it's on a new case picks its kind first.

const flags = vi.hoisted(() => ({ open: false }));

vi.mock('@/lib/perm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/perm')>();
  return {
    ...actual,
    get WORK_VISA_CASES_OPEN() {
      return flags.open;
    },
  };
});

vi.mock('convex/react', () => ({ useMutation: () => vi.fn(), useQuery: () => undefined }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/cases/new' }));

const headings = (container: HTMLElement) => Array.from(container.querySelectorAll('h2')).map((el) => el.textContent);

describe('the case form and the case kinds', () => {
  beforeEach(() => {
    flags.open = false;
  });

  it('offers no kind while the switch is off', { timeout: 15000 }, () => {
    const { container } = renderWithProviders(<CaseForm mode="add" onSuccess={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText('What this case tracks')).toBeNull();
    expect(headings(container).some((h) => h?.startsWith('PWD'))).toBe(true);
  });

  it('gives an H-1B case its own section in place of the green card sections', { timeout: 15000 }, () => {
    flags.open = true;
    const { container } = renderWithProviders(<CaseForm mode="add" onSuccess={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText('What this case tracks')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'H-1B' }));
    const after = headings(container);
    expect(after).toContain('The H-1B case');
    expect(after.some((h) => h?.startsWith('PWD'))).toBe(false);
    expect(after.some((h) => h?.startsWith('Green card'))).toBe(false);
    expect(screen.getByText('The LCA')).toBeInTheDocument();
  });

  it('brings the green card sections back when the kind goes back to the green card', { timeout: 15000 }, () => {
    flags.open = true;
    const { container } = renderWithProviders(<CaseForm mode="add" onSuccess={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'H-2A' }));
    expect(headings(container)).toContain('The H-2A case');
    fireEvent.click(screen.getByRole('radio', { name: 'Green card' }));
    expect(headings(container).some((h) => h?.startsWith('PWD'))).toBe(true);
    expect(headings(container)).not.toContain('The H-2A case');
  });

  it("calls a saved case a green card case only when its kind leads to one", { timeout: 15000 }, () => {
    flags.open = true;
    const saved = (caseBasis: 'employment' | 'o1') =>
      renderWithProviders(
        <CaseForm mode="edit" caseId={'case1' as never} initialData={{ caseBasis }} onSuccess={vi.fn()} onCancel={vi.fn()} />,
      );
    const { unmount } = saved('employment');
    expect(screen.getByTestId('case-kind')).toHaveTextContent('Green card case.');
    unmount();
    const { container } = saved('o1');
    expect(screen.queryByTestId('case-kind')).toBeNull();
    expect(container.textContent).toContain('O-1 case.');
  });
});
