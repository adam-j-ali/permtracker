// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../test-utils/render-utils';
import { BasicInfoSection } from '../BasicInfoSection';
import { FormSectionProvider } from '@/components/forms/useCaseFormSection';
import { NO_GREEN_CARD_BASES } from '@convex/lib/perm/greenCard';
import type { CaseFormData } from '@/lib/forms/case-form-schema';

const mockValues = {
  employerName: 'Tech Corp Inc',
  beneficiaryIdentifier: 'JD',
  positionTitle: 'Senior Software Engineer',
  caseNumber: 'G-100-24339-516453',
  internalCaseNumber: 'MATTER-2024-001',
  caseStatus: 'pwd' as const,
  progressStatus: 'working' as const,
};
const mockOnChange = vi.fn();

describe('BasicInfoSection', () => {
  it('renders section title and all fields', () => {
    renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
    expect(screen.getByText('Basic information')).toBeInTheDocument();
    for (const label of ['Employer name', 'Foreign worker ID', 'Position title', 'SOC code', 'DOL case number', 'Internal reference', 'Stage', 'Progress status']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  describe('required field indicators', () => {
    it.each([
      ['Employer name', false],
      ['Position title', false],
      ['Stage', true],
      ['Progress status', true],
      ['Foreign worker ID', false],
      ['DOL case number', false],
      ['Internal reference', false],
      ['SOC code', false],
    ])('%s required=%s', (label, isRequired) => {
      renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
      const fieldLabel = screen.getByText(label).closest('label');
      if (isRequired) {
        expect(fieldLabel?.textContent).toContain('*');
      } else {
        const asterisks = fieldLabel?.querySelectorAll('[class*="text-destructive"]');
        expect(asterisks?.length || 0).toBe(0);
      }
    });
  });

  describe('error display', () => {
    it('displays errors for fields', () => {
      renderWithProviders(
        <BasicInfoSection values={mockValues} onChange={mockOnChange}
          errors={{ employerName: 'Employer name is required', positionTitle: 'Position title is required' }} />
      );
      expect(screen.getByText('Employer name is required')).toBeInTheDocument();
      expect(screen.getByText('Position title is required')).toBeInTheDocument();
    });

    it.each([{}, undefined])('does not display errors when errors=%s', (errors) => {
      renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} errors={errors} />);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('case status dropdown', () => {
    const findSelect = (container: HTMLElement, name: string) =>
      Array.from(container.querySelectorAll('select')).find(
        (s) => s.id?.includes(name) || s.name?.includes(name)
      );

    it.each([
      ['pwd', 'PWD'],
      ['recruitment', 'Recruitment'],
      ['eta9089', 'ETA 9089'],
      ['i140', 'I-140'],
      ['closed', 'Closed'],
    ])('includes %s option with label %s', (value, label) => {
      const { container } = renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
      const select = findSelect(container, 'caseStatus');
      const option = select?.querySelector(`option[value="${value}"]`);
      expect(option).toBeInTheDocument();
      expect(option?.textContent).toBe(label);
    });

    it('offers every stage an employment case can reach, past the I-140 included, and no I-130', () => {
      const { container } = renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
      const select = findSelect(container, 'caseStatus');
      const options = Array.from(select?.querySelectorAll('option') || []).filter(opt => opt.value && !opt.disabled);
      expect(options.map((o) => o.value)).toEqual(['pwd', 'recruitment', 'eta9089', 'i140', 'i485', 'consular', 'complete', 'closed']);
    });

    it("offers a family case its own stages, and asks for no employer, job or DOL number", () => {
      const { container } = renderWithProviders(
        <BasicInfoSection values={{ ...mockValues, caseBasis: 'family', caseStatus: 'i130' }} onChange={mockOnChange} />
      );
      const select = findSelect(container, 'caseStatus');
      const options = Array.from(select?.querySelectorAll('option') || []).filter(opt => opt.value && !opt.disabled);
      expect(options.map((o) => o.value)).toEqual(['i130', 'i485', 'consular', 'complete', 'closed']);
      expect(screen.queryByText('Employer name')).not.toBeInTheDocument();
      expect(screen.queryByText('Position title')).not.toBeInTheDocument();
      expect(screen.queryByText('DOL case number')).not.toBeInTheDocument();
      expect(screen.getByText("Person's name or initials")).toBeInTheDocument();
    });

    it("offers a case with no PERM its own stages, from the I-140, and asks for no DOL number", () => {
      const { container } = renderWithProviders(
        <BasicInfoSection values={{ ...mockValues, ebCategory: 'EB-2-NIW', caseStatus: 'i140' }} onChange={mockOnChange} />
      );
      const select = findSelect(container, 'caseStatus');
      const options = Array.from(select?.querySelectorAll('option') || []).filter(opt => opt.value && !opt.disabled);
      expect(options.map((o) => o.value)).toEqual(['i140', 'i485', 'consular', 'complete', 'closed']);
      expect(screen.queryByText('DOL case number')).not.toBeInTheDocument();
      expect(screen.getByText('Position title')).toBeInTheDocument();
    });

    it("names the stage of a case with no I-485 by its kind, and says I-485 once an asylum case has one", () => {
      const stage = (values: Record<string, unknown>) => {
        const { container, unmount } = renderWithProviders(<BasicInfoSection values={{ ...mockValues, caseStatus: 'i485', ...values }} onChange={mockOnChange} />);
        const select = findSelect(container, 'caseStatus') as HTMLSelectElement;
        const shown = [select.value, select.selectedOptions[0]?.textContent];
        unmount();
        return shown;
      };
      // The stored stage stays i485: only its name changes.
      expect(stage({ caseBasis: 'asylum' })).toEqual(['i485', 'Asylum']);
      expect(stage({ caseBasis: 'asylum', i485FilingDate: '2026-02-01' })).toEqual(['i485', 'I-485']);
      const own = Object.fromEntries([...NO_GREEN_CARD_BASES].map((caseBasis) => [caseBasis, stage({ caseBasis })[1]]));
      expect(own).toEqual({ tps: 'TPS', daca: 'DACA', n400: 'Citizenship', o1: 'O-1', opt: 'OPT', i751: 'I-751', h4: 'H-4 work permit', k1: 'K-1' });
      expect(stage({ caseBasis: 'family' })).toEqual(['i485', 'I-485']);
    });

    it("says a self-petition needs no employer, and only a self-petition", () => {
      renderWithProviders(<BasicInfoSection values={{ ...mockValues, ebCategory: 'EB-1A', caseStatus: 'i140' }} onChange={mockOnChange} />);
      expect(screen.getByText(/A self-petition needs no employer/)).toBeInTheDocument();
    });

    it("asks a no-PERM case that isn't a self-petition for its employer as usual", () => {
      renderWithProviders(<BasicInfoSection values={{ ...mockValues, ebCategory: 'EB-1C', caseStatus: 'i140' }} onChange={mockOnChange} />);
      expect(screen.getByText('Employer name')).toBeInTheDocument();
      expect(screen.queryByText(/A self-petition needs no employer/)).not.toBeInTheDocument();
    });

    it('displays selected value', () => {
      const { container } = renderWithProviders(
        <BasicInfoSection values={{ ...mockValues, caseStatus: 'recruitment' }} onChange={mockOnChange} />
      );
      expect((findSelect(container, 'caseStatus') as HTMLSelectElement)?.value).toBe('recruitment');
    });
  });

  describe('progress status dropdown', () => {
    const findSelect = (container: HTMLElement, name: string) =>
      Array.from(container.querySelectorAll('select')).find(
        (s) => s.id?.includes(name) || s.name?.includes(name)
      );

    it.each([
      ['working', 'Working'],
      ['waiting_intake', 'Waiting for intake'],
      ['filed', 'Filed'],
      ['approved', 'Approved'],
      ['under_review', 'Under review'],
      ['rfi_rfe', 'RFI/RFE'],
    ])('includes %s option with label %s', (value, label) => {
      const { container } = renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
      const select = findSelect(container, 'progressStatus');
      const option = select?.querySelector(`option[value="${value}"]`);
      expect(option).toBeInTheDocument();
      expect(option?.textContent).toBe(label);
    });

    it('offers every progress status, the waiting period after recruitment included, and displays selected value', () => {
      const { container } = renderWithProviders(
        <BasicInfoSection values={{ ...mockValues, progressStatus: 'filed' }} onChange={mockOnChange} />
      );
      const select = findSelect(container, 'progressStatus');
      const options = Array.from(select?.querySelectorAll('option') || []).filter(opt => opt.value && !opt.disabled);
      expect(options.map((o) => o.value)).toEqual(['working', 'waiting_intake', 'waiting_period', 'filed', 'approved', 'under_review', 'rfi_rfe']);
      expect((select as HTMLSelectElement)?.value).toBe('filed');
    });
  });

  describe('onChange callbacks', () => {
    it('calls onChange when employer name changes', async () => {
      const onChange = vi.fn();
      const { user, container } = renderWithProviders(<BasicInfoSection values={mockValues} onChange={onChange} />);
      const input = Array.from(container.querySelectorAll('input[type="text"]')).find(
        (i) => (i as HTMLInputElement).value === mockValues.employerName
      ) as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Company');
      expect(onChange).toHaveBeenCalled();
    });

    it.each([
      ['caseStatus', 'recruitment'],
      ['progressStatus', 'filed'],
    ])('calls onChange when %s changes', async (field, value) => {
      const onChange = vi.fn();
      const { user, container } = renderWithProviders(<BasicInfoSection values={mockValues} onChange={onChange} />);
      const select = Array.from(container.querySelectorAll('select')).find(
        (s) => s.id?.includes(field) || s.name?.includes(field)
      ) as HTMLSelectElement;
      await user.selectOptions(select, value);
      expect(onChange).toHaveBeenCalledWith(field, value);
    });
  });

  /**
   * The DOL number and the attorney's own reference are two different things
   * and this section used to offer one field for both: labelled "Case number",
   * asking for an "Internal reference". `internalCaseNumber` was in the zod
   * schema, the CSV export, the importer and the AI tools with no input in the
   * form at all, so whatever was typed here went to the DOL field.
   */
  describe('case numbers', () => {
    it('renders each number in its own input, carrying its own value', () => {
      const { container } = renderWithProviders(
        <BasicInfoSection values={mockValues} onChange={mockOnChange} />
      );
      const dol = container.querySelector<HTMLInputElement>('#caseNumber');
      const internal = container.querySelector<HTMLInputElement>('#internalCaseNumber');

      expect(dol?.value).toBe('G-100-24339-516453');
      expect(dol?.placeholder).toBe('G-100-24339-516453');
      expect(internal?.value).toBe('MATTER-2024-001');
      expect(internal?.name).toBe('internalCaseNumber');
    });

    it.each([
      ['caseNumber', 'G-100-25001-000111'],
      ['internalCaseNumber', 'MATTER-2025-777'],
    ])('typing in %s reports that exact schema key', async (field, typed) => {
      const onChange = vi.fn();
      const { user, container } = renderWithProviders(
        <BasicInfoSection values={{ ...mockValues, caseNumber: '', internalCaseNumber: '' }} onChange={onChange} />
      );
      const input = container.querySelector<HTMLInputElement>(`#${field}`)!;
      await user.type(input, typed);

      const fieldsTouched = new Set(onChange.mock.calls.map((c) => c[0] as string));
      expect(fieldsTouched).toEqual(new Set([field]));
      expect(onChange).toHaveBeenLastCalledWith(field, typed.slice(-1));
    });

    /**
     * Production renders this section through FormSectionProvider, not props.
     * A field the component draws but the hook never reads from context is an
     * input that is always blank and whose edits never reach the form.
     */
    it('reads and writes both numbers through the form context', async () => {
      const onChange = vi.fn();
      const formData = {
        employerName: 'Tech Corp Inc',
        beneficiaryIdentifier: 'JD',
        positionTitle: 'Senior Software Engineer',
        caseNumber: 'G-100-24339-516453',
        internalCaseNumber: 'MATTER-2024-001',
        caseStatus: 'pwd',
        progressStatus: 'working',
      } as unknown as CaseFormData;

      const { user, container } = renderWithProviders(
        <FormSectionProvider
          mode="edit"
          formData={formData}
          errors={{}}
          warnings={{}}
          autoCalculatedFields={new Set()}
          dateConstraints={{}}
          validationStates={{}}
          fieldDisabledStates={{}}
          onChange={onChange}
          onDateChange={vi.fn()}
          onBlur={vi.fn()}
          isAutoStatusEnabled={false}
          onAutoStatusToggle={vi.fn()}
          onCaseStatusChange={vi.fn()}
          onProgressStatusChange={vi.fn()}
          suggestedCaseStatus={null}
          suggestedProgressStatus={null}
        >
          <BasicInfoSection />
        </FormSectionProvider>
      );

      expect(container.querySelector<HTMLInputElement>('#caseNumber')?.value).toBe('G-100-24339-516453');
      expect(container.querySelector<HTMLInputElement>('#internalCaseNumber')?.value).toBe('MATTER-2024-001');

      await user.type(container.querySelector<HTMLInputElement>('#internalCaseNumber')!, 'X');
      expect(onChange).toHaveBeenCalledWith('internalCaseNumber', 'MATTER-2024-001X');
    });

    it('says where the DOL number comes from', () => {
      renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
      expect(screen.getByText(/from dol/i)).toBeInTheDocument();
    });
  });

  it('shows colored status indicator dot for each case status', () => {
    const { container } = renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
    expect(container.querySelector('[class*="w-3"][class*="h-3"][class*="rounded-full"]')).toBeInTheDocument();
  });

  describe('the SOC code', () => {
    afterEach(() => vi.unstubAllGlobals());

    const PROFILE = {
      soc: '15-1252', title: 'Software Developers', description: 'Develop software.', tasks: [], jobZone: 4,
      zoneLabel: '4', zoneName: 'Considerable preparation needed', onetVersion: '31.0', href: '/perm-wages/software-developers',
      figures: { filings: 1005, decided: 1000, certified: 940, approvalRate: 0.94, medianWage: 150000 },
      codeFilings: 2000, titles: [{ title: 'Software Engineer', filings: 1000, share: 0.5, href: null }],
    };

    it('reads the stored code through the form context and shows its card, linked to its page in a new tab', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(PROFILE))));
      renderWithProviders(<BasicInfoSection values={{ ...mockValues, socCode: '15-1252', socTitle: 'Software Developers' }} onChange={vi.fn()} />);
      expect(screen.getByRole('combobox', { name: 'SOC code' })).toHaveValue('15-1252');
      const link = await screen.findByRole('link', { name: /15-1252 in the SOC code database/ });
      expect(link).toHaveAttribute('href', '/perm-wages/software-developers');
      expect(link).toHaveAttribute('target', '_blank');
      expect(screen.getByText('$150,000')).toBeInTheDocument();
      expect(screen.getByText('94%')).toBeInTheDocument();
    });

    it('stores a code typed whole as its seven characters', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(PROFILE))));
      const onChange = vi.fn();
      const { user } = renderWithProviders(<BasicInfoSection values={mockValues} onChange={onChange} />);
      await user.type(screen.getByRole('combobox', { name: 'SOC code' }), '15-1252.00');
      expect(onChange).toHaveBeenCalledWith('socCode', '15-1252');
    });

    it('clears a stored code once the words in the box stop being one, and says why', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(PROFILE))));
      const onChange = vi.fn();
      const { user } = renderWithProviders(<BasicInfoSection values={{ ...mockValues, socCode: '15-1252' }} onChange={onChange} />);
      const box = screen.getByRole('combobox', { name: 'SOC code' });
      await user.clear(box);
      await user.type(box, 'software');
      expect(onChange).toHaveBeenCalledWith('socCode', '');
      expect(screen.getByText(/Words alone aren't saved/)).toBeInTheDocument();
    });
  });
});

// The preference category, asked with the case's basic information: it decides whether a PERM comes first.
describe("BasicInfoSection - preference category", () => {
  afterEach(() => mockOnChange.mockClear());

  it("offers every preference category with its subclass, EB-1A to EB-5", () => {
    renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
    const categorySelect = screen.getByLabelText(/Preference category/i) as HTMLSelectElement;
    expect(categorySelect).toHaveValue("");
    expect(screen.getByRole("option", { name: /Select category/i })).toBeInTheDocument();
    for (const name of [
      "EB-1A, extraordinary ability",
      "EB-1B, outstanding researcher or professor",
      "EB-1C, multinational manager or executive",
      "EB-2, advanced degree or exceptional ability",
      "EB-2 with a national interest waiver",
      "EB-3, professional",
      "EB-3, skilled worker",
      "EB-3, other worker",
      "EB-4, special immigrant",
      "EB-5, investor",
    ]) {
      expect(screen.getByRole("option", { name })).toBeInTheDocument();
    }
  });

  it("sets the subclass and the older category it belongs to, so the I-140 estimate still reads it", () => {
    renderWithProviders(<BasicInfoSection values={mockValues} onChange={mockOnChange} />);
    fireEvent.change(screen.getByLabelText(/Preference category/i), { target: { value: "EB-3-other" } });
    expect(mockOnChange).toHaveBeenCalledWith("ebCategory", "EB-3-other");
    expect(mockOnChange).toHaveBeenCalledWith("i140Category", "EB-3");
  });

  it("shows an older case's EB-2 as the same category", () => {
    renderWithProviders(<BasicInfoSection values={{ ...mockValues, i140Category: "EB-2" }} onChange={mockOnChange} />);
    expect(screen.getByLabelText(/Preference category/i)).toHaveValue("EB-2");
  });

  it("keeps an older EB-3 case's category on show until the kind is picked", () => {
    renderWithProviders(<BasicInfoSection values={{ ...mockValues, i140Category: "EB-3" }} onChange={mockOnChange} />);
    expect(screen.getByRole("option", { name: "EB-3, kind not picked yet" })).toBeInTheDocument();
  });

  it("isn't asked of a family case, whose category is the I-130's", () => {
    renderWithProviders(<BasicInfoSection values={{ ...mockValues, caseBasis: "family", caseStatus: "i130" }} onChange={mockOnChange} />);
    expect(screen.queryByLabelText(/Preference category/i)).not.toBeInTheDocument();
  });
});
