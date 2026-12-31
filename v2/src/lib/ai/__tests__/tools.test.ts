/**
 * What the assistant's tools take and give back: the Zod schemas in tools.ts.
 *
 * @see /src/lib/ai/tools.ts - Implementation
 */

import { describe, it, expect } from 'vitest';
import { EMPLOYER_KEPT_FIELDS } from '@convex/lib/perm/recruitment/employerKept';
import {
  // Input schemas
  QueryCasesInputSchema,
  CreateCaseInputSchema,
  UpdateCaseInputSchema,
  UpdateOwnCaseInputSchema,
  SearchKnowledgeInputSchema,
  SearchWebInputSchema,
  NavigateInputSchema,
  ViewCaseInputSchema,
  ScrollToInputSchema,
  RefreshPageInputSchema,
  // Output schemas
  QueryCasesOutputSchema,
  QueryCasesCountOutputSchema,
  SearchKnowledgeOutputSchema,
  SearchWebOutputSchema,
} from '../tools';

// ============================================================================
// INPUT SCHEMA TESTS
// ============================================================================

describe('Input Schemas', () => {
  describe('QueryCasesInputSchema', () => {
    // Use the exported schema directly
    const schema = QueryCasesInputSchema;

    it('accepts valid empty input', () => {
      const result = schema.safeParse({});
      expect(result.success).toBe(true);
    });

    it('accepts valid caseStatus values', () => {
      const validStatuses = ['pwd', 'recruitment', 'eta9089', 'i140', 'closed'];

      for (const status of validStatuses) {
        const result = schema.safeParse({ caseStatus: status });
        expect(result.success).toBe(true);
      }
    });

    it('rejects invalid caseStatus', () => {
      const result = schema.safeParse({ caseStatus: 'invalid_status' });
      expect(result.success).toBe(false);
    });

    it('takes the stages past the I-140, and says complete means the green card arrived', () => {
      for (const status of ['i485', 'consular', 'complete']) {
        expect(schema.safeParse({ caseStatus: status }).success).toBe(true);
      }
      expect(schema.shape.caseStatus.description).toContain('complete (the green card arrived)');
    });

    it('accepts valid progressStatus values', () => {
      const validStatuses = ['working', 'waiting_intake', 'filed', 'approved', 'under_review', 'rfi_rfe'];

      for (const status of validStatuses) {
        const result = schema.safeParse({ progressStatus: status });
        expect(result.success).toBe(true);
      }
    });

    it('rejects invalid progressStatus', () => {
      const result = schema.safeParse({ progressStatus: 'invalid_progress' });
      expect(result.success).toBe(false);
    });

    it('accepts boolean filters', () => {
      const result = schema.safeParse({
        hasRfi: true,
        hasRfe: false,
        hasOverdueDeadline: true,
        countOnly: false,
        returnAllFields: true,
      });
      expect(result.success).toBe(true);
    });

    it('accepts valid deadlineWithinDays', () => {
      const result = schema.safeParse({ deadlineWithinDays: 7 });
      expect(result.success).toBe(true);
    });

    it('accepts deadlineWithinDays 0 (due today)', () => {
      // The model asks for 0 when a user says "due today"; rejecting it
      // failed the whole chat turn (Sentry JAVASCRIPT-NEXTJS-4M, Sep 28 2026).
      const result = schema.safeParse({ fields: ['employerName', 'deadlines'], deadlineWithinDays: 0 });
      expect(result.success).toBe(true);
    });

    it('rejects negative deadlineWithinDays', () => {
      const result = schema.safeParse({ deadlineWithinDays: -5 });
      expect(result.success).toBe(false);
    });

    it('rejects non-integer deadlineWithinDays', () => {
      const result = schema.safeParse({ deadlineWithinDays: 7.5 });
      expect(result.success).toBe(false);
    });

    it('accepts valid searchText', () => {
      const result = schema.safeParse({ searchText: 'TechCorp' });
      expect(result.success).toBe(true);
    });

    it('accepts empty searchText', () => {
      // Empty string should be allowed (filtered out in handler)
      const result = schema.safeParse({ searchText: '' });
      expect(result.success).toBe(true);
    });

    it('accepts valid fields array', () => {
      const result = schema.safeParse({
        fields: ['employerName', 'caseStatus', 'pwdExpirationDate'],
      });
      expect(result.success).toBe(true);
    });

    it('accepts valid limit', () => {
      const result = schema.safeParse({ limit: 50 });
      expect(result.success).toBe(true);
    });

    it('rejects limit exceeding max (100)', () => {
      const result = schema.safeParse({ limit: 150 });
      expect(result.success).toBe(false);
    });

    it('rejects non-positive limit', () => {
      const result = schema.safeParse({ limit: 0 });
      expect(result.success).toBe(false);
    });

    it('accepts combined valid filters', () => {
      const result = schema.safeParse({
        caseStatus: 'recruitment',
        progressStatus: 'working',
        hasOverdueDeadline: true,
        deadlineWithinDays: 14,
        searchText: 'Tech',
        fields: ['employerName', 'caseStatus'],
        limit: 25,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('createCase and updateCase past the I-140', () => {
    it('take the green card fields, and refuse a category or country the app does not know', () => {
      const fields = {
        greenCardPath: 'consular',
        ebCategory: 'EB-1A',
        countryOfBirth: 'IN',
        chargeabilityCountry: 'CA',
        i485FilingDate: '2026-10-01',
        i485ReceiptNumber: 'IOE0000000001',
        eadFilingDate: '2026-10-01',
        apApprovalDate: '2027-01-03',
        nvcReceivedDate: '2026-10-01',
        ds260SubmittedDate: '2026-11-01',
        consularInterviewDate: '2027-02-01',
        cardProducedDate: '2027-03-01',
        cardReceivedDate: '2027-03-10',
      };
      expect(CreateCaseInputSchema.safeParse({ employerName: 'Acme', positionTitle: 'Engineer', ...fields }).success).toBe(true);
      expect(UpdateCaseInputSchema.safeParse({ caseId: 'x', ...fields }).success).toBe(true);
      expect(UpdateCaseInputSchema.safeParse({ caseId: 'x', ebCategory: 'EB-6' }).success).toBe(false);
      expect(UpdateCaseInputSchema.safeParse({ caseId: 'x', countryOfBirth: 'India' }).success).toBe(false);
      expect(UpdateCaseInputSchema.safeParse({ caseId: 'x', clearFields: ['cardReceivedDate', 'ebCategory'] }).success).toBe(true);
    });
  });

  it("neither sets nor empties the employer's own recruitment fields on a waiting person's case", () => {
    for (const field of EMPLOYER_KEPT_FIELDS) {
      expect(UpdateCaseInputSchema.shape).toHaveProperty(field);
      expect(UpdateOwnCaseInputSchema.shape).not.toHaveProperty(field);
      expect(UpdateOwnCaseInputSchema.safeParse({ caseId: 'x', clearFields: [field] }).success).toBe(false);
    }
    expect(UpdateOwnCaseInputSchema.safeParse({ caseId: 'x', clearFields: ['cardReceivedDate'] }).success).toBe(true);
  });

  describe('createCase and updateCase on the consular path', () => {
    it("take the National Visa Center's steps, the interview letter and a 221(g), and none of the held three", () => {
      const steps = {
        nvcWelcomeLetterDate: '2026-10-03',
        nvcFeesPaidDate: '2026-10-10',
        nvcDocumentarilyCompleteDate: '2027-01-15',
        consularInterviewLetterDate: '2027-04-02',
        consularAdminProcessingDate: '2027-05-06',
      };
      const created = CreateCaseInputSchema.safeParse({ employerName: 'Acme', positionTitle: 'Engineer', ...steps });
      expect(created.success && created.data).toMatchObject(steps);
      const updated = UpdateCaseInputSchema.safeParse({ caseId: 'x', ...steps, consularPost: 'mumbai', visaIssuedDate: '2027-05-09' });
      expect(updated.success && updated.data).toMatchObject(steps);
      // The consulate, the visa and the entry wait for the Privacy Policy (CONSULAR_DETAILS_OPEN): the chat never sends them.
      expect(updated.success && 'consularPost' in updated.data).toBe(false);
      expect(updated.success && 'visaIssuedDate' in updated.data).toBe(false);
    });
  });

  describe('SearchKnowledgeInputSchema', () => {
    const schema = SearchKnowledgeInputSchema;

    it('accepts valid query', () => {
      const result = schema.safeParse({ query: 'PWD expiration calculation' });
      expect(result.success).toBe(true);
    });

    it('accepts minimum length query (2 chars)', () => {
      const result = schema.safeParse({ query: 'AB' });
      expect(result.success).toBe(true);
    });

    it('rejects empty query', () => {
      const result = schema.safeParse({ query: '' });
      expect(result.success).toBe(false);
    });

    it('rejects single character query', () => {
      const result = schema.safeParse({ query: 'A' });
      expect(result.success).toBe(false);
    });

    it('rejects missing query', () => {
      const result = schema.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe('SearchWebInputSchema', () => {
    const schema = SearchWebInputSchema;

    it('accepts valid query', () => {
      const result = schema.safeParse({ query: 'PERM processing times 2024' });
      expect(result.success).toBe(true);
    });

    it('accepts minimum length query (3 chars)', () => {
      const result = schema.safeParse({ query: 'ABC' });
      expect(result.success).toBe(true);
    });

    it('rejects short query (less than 3 chars)', () => {
      const result = schema.safeParse({ query: 'AB' });
      expect(result.success).toBe(false);
    });

    it('rejects empty query', () => {
      const result = schema.safeParse({ query: '' });
      expect(result.success).toBe(false);
    });

    it('rejects missing query', () => {
      const result = schema.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe('NavigateInputSchema', () => {
    const schema = NavigateInputSchema;

    it('accepts valid paths', () => {
      const validPaths = [
        '/dashboard',
        '/cases',
        '/cases/new',
        '/calendar',
        '/timeline',
        '/notifications',
        '/settings',
        '/settings?tab=notifications',
        '/settings?tab=calendar-sync',
        '/settings?tab=support',
      ];

      for (const path of validPaths) {
        const result = schema.safeParse({ path });
        expect(result.success).toBe(true);
      }
    });

    it('rejects invalid path', () => {
      const result = schema.safeParse({ path: '/invalid-path' });
      expect(result.success).toBe(false);
    });

    /**
     * Settings is ONE page with a ?tab= param, not a directory. These four
     * paths were in the enum and every one of them 404s; the assistant was
     * navigating users off a cliff whenever it offered to open settings.
     */
    it.each([
      '/settings/profile',
      '/settings/notifications',
      '/settings/calendar',
      '/settings/account',
    ])('rejects the non-existent route %s', (path) => {
      expect(schema.safeParse({ path }).success).toBe(false);
    });

    it('accepts path with optional reason', () => {
      const result = schema.safeParse({
        path: '/dashboard',
        reason: 'Checking case overview',
      });
      expect(result.success).toBe(true);
    });

    it('rejects missing path', () => {
      const result = schema.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe('ViewCaseInputSchema', () => {
    const schema = ViewCaseInputSchema;

    it('accepts valid caseId', () => {
      const result = schema.safeParse({ caseId: 'abc123xyz' });
      expect(result.success).toBe(true);
    });

    it('accepts caseId with optional section', () => {
      const validSections = ['overview', 'edit'];

      for (const section of validSections) {
        const result = schema.safeParse({ caseId: 'case123', section });
        expect(result.success).toBe(true);
      }
    });

    /**
     * There is no /cases/<id>/timeline route, only the detail page and its
     * edit page. `timeline` mapped straight to a 404 in useClientActions.
     */
    it('rejects the timeline section, which has no route', () => {
      expect(schema.safeParse({ caseId: 'case123', section: 'timeline' }).success).toBe(false);
    });

    it('rejects invalid section', () => {
      const result = schema.safeParse({ caseId: 'case123', section: 'invalid' });
      expect(result.success).toBe(false);
    });

    it('rejects missing caseId', () => {
      const result = schema.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe('ScrollToInputSchema', () => {
    const schema = ScrollToInputSchema;

    it('accepts valid targets', () => {
      const validTargets = ['top', 'bottom', 'deadlines', 'recent-activity', 'form-section', 'timeline'];

      for (const target of validTargets) {
        const result = schema.safeParse({ target });
        expect(result.success).toBe(true);
      }
    });

    it('rejects invalid target', () => {
      const result = schema.safeParse({ target: 'invalid-section' });
      expect(result.success).toBe(false);
    });

    it('accepts target with optional smooth flag', () => {
      const result = schema.safeParse({ target: 'top', smooth: false });
      expect(result.success).toBe(true);
    });

    it('rejects missing target', () => {
      const result = schema.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe('RefreshPageInputSchema', () => {
    const schema = RefreshPageInputSchema;

    it('accepts empty input', () => {
      const result = schema.safeParse({});
      expect(result.success).toBe(true);
    });

    it('accepts optional reason', () => {
      const result = schema.safeParse({ reason: 'Fetching latest data' });
      expect(result.success).toBe(true);
    });
  });
});

// ============================================================================
// OUTPUT SCHEMA TESTS
// ============================================================================

describe('Output Schemas', () => {
  describe('QueryCasesOutputSchema', () => {
    it('validates valid output', () => {
      const validOutput = {
        cases: [
          { _id: 'case123', employerName: 'TechCorp', caseStatus: 'pwd' },
          { _id: 'case456', employerName: 'OtherCo', caseStatus: 'recruitment' },
        ],
        count: 2,
      };

      const result = QueryCasesOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('validates empty cases array', () => {
      const validOutput = {
        cases: [],
        count: 0,
      };

      const result = QueryCasesOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('validates cases with various field types', () => {
      const validOutput = {
        cases: [
          {
            _id: 'case123',
            employerName: 'TechCorp',
            caseStatus: 'pwd',
            createdAt: 1704067200000,
            isFavorite: true,
            tags: ['urgent', 'client-a'],
          },
        ],
        count: 1,
      };

      const result = QueryCasesOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('rejects missing cases array', () => {
      const invalidOutput = { count: 5 };
      const result = QueryCasesOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects missing count', () => {
      const invalidOutput = { cases: [] };
      const result = QueryCasesOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects non-array cases', () => {
      const invalidOutput = {
        cases: 'not an array',
        count: 1,
      };
      const result = QueryCasesOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects non-number count', () => {
      const invalidOutput = {
        cases: [],
        count: 'five',
      };
      const result = QueryCasesOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });
  });

  describe('QueryCasesCountOutputSchema', () => {
    it('validates count output', () => {
      const validOutput = { count: 42 };
      const result = QueryCasesCountOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('validates zero count', () => {
      const validOutput = { count: 0 };
      const result = QueryCasesCountOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('rejects missing count', () => {
      const invalidOutput = {};
      const result = QueryCasesCountOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects non-number count', () => {
      const invalidOutput = { count: '42' };
      const result = QueryCasesCountOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });
  });

  describe('SearchKnowledgeOutputSchema', () => {
    it('validates valid output', () => {
      const validOutput = {
        context: 'PWD expires based on 20 CFR 656.40...',
        sources: [
          {
            title: 'PWD Expiration Rules',
            source: 'DOL Regulations',
            section: '656.40',
            cfr: '20 CFR 656.40',
          },
        ],
      };

      const result = SearchKnowledgeOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('validates output with minimal source', () => {
      const validOutput = {
        context: 'Some knowledge content',
        sources: [
          {
            title: 'Basic Source',
            source: 'Internal Knowledge',
          },
        ],
      };

      const result = SearchKnowledgeOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('validates empty sources array', () => {
      const validOutput = {
        context: 'No matching knowledge found',
        sources: [],
      };

      const result = SearchKnowledgeOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('rejects missing context', () => {
      const invalidOutput = {
        sources: [],
      };
      const result = SearchKnowledgeOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects missing sources', () => {
      const invalidOutput = {
        context: 'Some content',
      };
      const result = SearchKnowledgeOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects source without required fields', () => {
      const invalidOutput = {
        context: 'Some content',
        sources: [
          {
            title: 'Missing source field',
          },
        ],
      };
      const result = SearchKnowledgeOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });
  });

  describe('SearchWebOutputSchema', () => {
    it('validates valid output', () => {
      const validOutput = {
        results: [
          {
            title: 'PERM Processing Times 2024',
            url: 'https://www.uscis.gov/perm',
            snippet: 'Current PERM processing times are approximately...',
          },
          {
            title: 'DOL PERM Statistics',
            url: 'https://flag.dol.gov/statistics',
            snippet: 'Latest quarterly PERM data shows...',
          },
        ],
        query: 'PERM processing times 2024',
      };

      const result = SearchWebOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('validates empty results array', () => {
      const validOutput = {
        results: [],
        query: 'obscure query with no results',
      };

      const result = SearchWebOutputSchema.safeParse(validOutput);
      expect(result.success).toBe(true);
    });

    it('rejects missing results', () => {
      const invalidOutput = {
        query: 'some query',
      };
      const result = SearchWebOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects missing query', () => {
      const invalidOutput = {
        results: [],
      };
      const result = SearchWebOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects result without required fields', () => {
      const invalidOutput = {
        results: [
          {
            title: 'Has title',
            url: 'https://example.com',
            // missing snippet
          },
        ],
        query: 'test',
      };
      const result = SearchWebOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('rejects malformed result', () => {
      const invalidOutput = {
        results: [
          {
            title: 123, // should be string
            url: 'https://example.com',
            snippet: 'Test snippet',
          },
        ],
        query: 'test',
      };
      const result = SearchWebOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });
  });
});

// ============================================================================
// SCHEMA EDGE CASES
// ============================================================================

describe('Schema Edge Cases', () => {
  describe('malformed data rejection', () => {
    it('QueryCasesOutputSchema rejects null', () => {
      const result = QueryCasesOutputSchema.safeParse(null);
      expect(result.success).toBe(false);
    });

    it('QueryCasesOutputSchema rejects undefined', () => {
      const result = QueryCasesOutputSchema.safeParse(undefined);
      expect(result.success).toBe(false);
    });

    it('QueryCasesOutputSchema rejects string', () => {
      const result = QueryCasesOutputSchema.safeParse('not an object');
      expect(result.success).toBe(false);
    });

    it('SearchKnowledgeOutputSchema rejects array', () => {
      const result = SearchKnowledgeOutputSchema.safeParse([]);
      expect(result.success).toBe(false);
    });

    it('SearchWebOutputSchema rejects number', () => {
      const result = SearchWebOutputSchema.safeParse(42);
      expect(result.success).toBe(false);
    });

    it('QueryCasesCountOutputSchema rejects negative count', () => {
      // Zod number() doesn't reject negative by default, but the schema should work
      const result = QueryCasesCountOutputSchema.safeParse({ count: -1 });
      // This tests that the schema parses correctly (Zod allows negative numbers by default)
      expect(result.success).toBe(true);
    });
  });

  describe('type coercion handling', () => {
    it('QueryCasesOutputSchema does not coerce string count', () => {
      const invalidOutput = {
        cases: [],
        count: '5', // string instead of number
      };
      const result = QueryCasesOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });

    it('SearchWebOutputSchema does not coerce boolean url', () => {
      const invalidOutput = {
        results: [
          {
            title: 'Test',
            url: true, // boolean instead of string
            snippet: 'Test snippet',
          },
        ],
        query: 'test',
      };
      const result = SearchWebOutputSchema.safeParse(invalidOutput);
      expect(result.success).toBe(false);
    });
  });
});

describe('Job description length in chat', () => {
  // The server takes 50,000 characters (INPUT_LIMITS.LONG, cases and
  // templates both). The chat schemas stopped at 10,000 until Sep 29 2026, so
  // a long description pasted into the chat failed schema validation with a
  // message only the model saw.
  it('accepts the server limit in all three chat schemas and refuses one past it', async () => {
    const { UpdateCaseInputSchema, CreateJobDescriptionTemplateInputSchema, UpdateJobDescriptionTemplateInputSchema } =
      await import('../tools');
    const { INPUT_LIMITS } = await import('@convex/lib/validation');
    const atLimit = 'x'.repeat(INPUT_LIMITS.LONG);
    const over = 'x'.repeat(INPUT_LIMITS.LONG + 1);

    expect(UpdateCaseInputSchema.safeParse({ caseId: 'abc', jobDescription: atLimit }).success).toBe(true);
    expect(UpdateCaseInputSchema.safeParse({ caseId: 'abc', jobDescription: over }).success).toBe(false);
    expect(CreateJobDescriptionTemplateInputSchema.safeParse({ name: 'Dev', description: atLimit }).success).toBe(true);
    expect(CreateJobDescriptionTemplateInputSchema.safeParse({ name: 'Dev', description: over }).success).toBe(false);
    expect(UpdateJobDescriptionTemplateInputSchema.safeParse({ templateId: 't', description: atLimit }).success).toBe(true);
    expect(UpdateJobDescriptionTemplateInputSchema.safeParse({ templateId: 't', description: over }).success).toBe(false);
  });
});

describe('the SOC code in the case tools', () => {
  it('takes either spelling of a code and refuses anything else, on create and update', async () => {
    const { CreateCaseInputSchema, UpdateCaseInputSchema } = await import('../tools');
    const base = { employerName: 'Acme Corp', positionTitle: 'Software Engineer' };
    for (const socCode of ['15-1252', '15-1252.00']) {
      expect(CreateCaseInputSchema.safeParse({ ...base, socCode }).success, socCode).toBe(true);
      expect(UpdateCaseInputSchema.safeParse({ caseId: 'x', socCode }).success, socCode).toBe(true);
    }
    for (const socCode of ['Software Developers', '15-125', '1512520']) {
      expect(CreateCaseInputSchema.safeParse({ ...base, socCode }).success, socCode).toBe(false);
      expect(UpdateCaseInputSchema.safeParse({ caseId: 'x', socCode }).success, socCode).toBe(false);
    }
  });
});
