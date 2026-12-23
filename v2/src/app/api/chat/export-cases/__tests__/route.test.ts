import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchQuery = vi.fn();
const token = vi.fn();
vi.mock('convex/nextjs', () => ({ fetchQuery: (...a: unknown[]) => fetchQuery(...a) }));
vi.mock('@convex-dev/auth/nextjs/server', () => ({ convexAuthNextjsToken: () => token() }));
vi.mock('@/lib/sentry', () => ({ captureError: vi.fn() }));

const { GET } = await import('../route');
const get = (query: string) => GET(new Request(`https://permtracker.app/api/chat/export-cases?${query}`));
const row = { _id: 'c1', employerName: 'Acme, Inc.', positionTitle: 'Engineer', beneficiaryIdentifier: '', caseStatus: 'pwd', progressStatus: 'working', recruitmentApplicantsCount: 0, tags: [] };

beforeEach(() => {
  fetchQuery.mockReset();
  token.mockReset().mockResolvedValue('t');
});

describe('GET /api/chat/export-cases', () => {
  it('reads nothing for someone signed out', async () => {
    token.mockResolvedValue(undefined);
    expect((await get('format=csv')).status).toBe(401);
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it("downloads the filtered cases with the person's own session, kept by no cache", async () => {
    fetchQuery.mockResolvedValueOnce(['c1']).mockResolvedValueOnce([row]);
    const res = await get('format=csv&search=acme&activeOnly=false');
    expect(fetchQuery.mock.calls[0]![1]).toMatchObject({ searchQuery: 'acme', activeOnly: false });
    expect(fetchQuery.mock.calls.every((c) => (c[2] as { token: string }).token === 't')).toBe(true);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; filename="perm-cases-\d{4}-\d\d-\d\d\.csv"$/);
    expect(await res.text()).toContain('"Acme, Inc."');
  });

  it('gives no half file when a read fails', async () => {
    fetchQuery.mockResolvedValueOnce(['c1']).mockRejectedValueOnce(new Error('down'));
    const res = await get('format=json');
    expect(res.status).toBe(500);
    expect(res.headers.get('Content-Disposition')).toBeNull();
  });
});
