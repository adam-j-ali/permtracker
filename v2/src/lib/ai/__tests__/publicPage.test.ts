import { describe, expect, it } from 'vitest';

import { staticIndex } from '@/lib/search/siteIndex';
import { findPublicPage } from '../publicPage';

describe('a public page asked for by name', () => {
  it('opens every page by the name the site gives it, and by its address', () => {
    for (const e of staticIndex()) {
      expect(findPublicPage(e.label), e.label).toMatchObject({ href: expect.any(String) });
      expect(findPublicPage(e.href)).toEqual({ href: e.href, name: e.label });
    }
  });

  it('never opens an address the index does not hold', () => {
    expect(findPublicPage('/admin')).toMatchObject({ near: expect.any(Array) });
    expect(findPublicPage('https://example.com/visa-bulletin')).toMatchObject({ near: expect.any(Array) });
  });
});
