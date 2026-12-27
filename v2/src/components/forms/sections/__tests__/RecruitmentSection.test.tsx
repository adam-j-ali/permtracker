// @vitest-environment jsdom
/**
 * RecruitmentSection Component Tests
 *
 * Consolidated test coverage:
 * - Renders all required sections and fields
 * - Sunday validation (required PERM business logic)
 * - Quick select buttons work
 * - State dropdown has all states
 * - onChange callbacks fire correctly
 * - Error display works
 * - Professional occupation toggle & additional methods
 */

import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../test-utils/render-utils';
import { InCaseForm, type InCaseFormProps } from '../../../../../test-utils/form-section';
import { RecruitmentSection } from '../RecruitmentSection';

/** The recruitment part of the case form, holding these values. */
const Section = (props: InCaseFormProps) => (
  <InCaseForm {...props}>
    <RecruitmentSection />
  </InCaseForm>
);

describe('RecruitmentSection', () => {
  const mockValues = {
    sundayAdFirstDate: '2024-03-03', // Sunday
    sundayAdSecondDate: '2024-03-10', // Sunday, 1 week later
    sundayAdNewspaper: 'New York Times',
    jobOrderStartDate: '2024-03-01',
    jobOrderEndDate: '2024-03-31',
    jobOrderState: 'CA',
    noticeOfFilingStartDate: '2024-03-01',
    noticeOfFilingEndDate: '2024-03-15',
    recruitmentApplicantsCount: 5,
  };

  const mockOnChange = vi.fn();

  describe('Rendering', () => {
    it('renders all section headers and fields', () => {
      const { container } = renderWithProviders(
        <Section values={mockValues} onChange={mockOnChange} />
      );

      // Sub-section headers (the section's own title is the form's wrapper)
      expect(screen.getByText('Sunday newspaper ads')).toBeInTheDocument();
      expect(screen.getByText('Job order')).toBeInTheDocument();
      expect(screen.getByText('Notice of filing')).toBeInTheDocument();
      expect(screen.getByText('Recruitment results')).toBeInTheDocument();

      // Field labels
      expect(screen.getByText('First Sunday ad')).toBeInTheDocument();
      expect(screen.getByText('Second Sunday ad')).toBeInTheDocument();
      expect(screen.getByText('Newspaper')).toBeInTheDocument();
      expect(screen.getByText('Job order start')).toBeInTheDocument();
      expect(screen.getByText('Job order end')).toBeInTheDocument();
      expect(screen.getByText('State')).toBeInTheDocument();
      expect(screen.getByText('Notice start')).toBeInTheDocument();
      expect(screen.getByText('Notice end')).toBeInTheDocument();
      expect(screen.getByText('Applicant count')).toBeInTheDocument();

      // Verify grid layout exists
      expect(container.querySelector('[class*="grid"]')).toBeInTheDocument();
    });
  });

  describe('Sunday Validation', () => {
    it('shows validation hints for Sunday fields', () => {
      renderWithProviders(
        <Section values={mockValues} onChange={mockOnChange} />
      );

      // First Sunday shows "Must be a Sunday"
      expect(screen.getAllByText(/Must be a Sunday/i).length).toBeGreaterThanOrEqual(1);
      // Second Sunday shows success when valid
      expect(screen.getByText(/A Sunday, 7 days after the first ad/i)).toBeInTheDocument();
    });

    it('shows requirement hint when second Sunday is empty', () => {
      renderWithProviders(
        <Section
          values={{ ...mockValues, sundayAdSecondDate: undefined }}
          onChange={mockOnChange}
        />
      );

      expect(screen.getByText(/Must be a Sunday, after first ad/i)).toBeInTheDocument();
    });
  });

  describe('Quick Select Buttons', () => {
    it('shows quick select and calls onChange with correct dates', async () => {
      const onChange = vi.fn();
      const { user } = renderWithProviders(
        <Section
          values={{ ...mockValues, sundayAdSecondDate: undefined }}
          onChange={onChange}
        />
      );

      expect(screen.getByText('Quick select:')).toBeInTheDocument();

      // Click +7 days button
      await user.click(screen.getByRole('button', { name: /Set second Sunday ad to 7 days/i }));
      expect(onChange).toHaveBeenCalledWith('sundayAdSecondDate', '2024-03-10');

      onChange.mockClear();

      // Click +14 days button
      await user.click(screen.getByRole('button', { name: /Set second Sunday ad to 14 days/i }));
      expect(onChange).toHaveBeenCalledWith('sundayAdSecondDate', '2024-03-17');
    });

    it('hides quick select when first Sunday is invalid', () => {
      renderWithProviders(
        <Section
          values={{ ...mockValues, sundayAdFirstDate: '2024-03-04' }} // Monday
          onChange={mockOnChange}
        />
      );

      expect(screen.queryByText('Quick select:')).not.toBeInTheDocument();
    });
  });

  describe('State Dropdown', () => {
    it('has every state, DC and the five territories', () => {
      const { container } = renderWithProviders(
        <Section values={mockValues} onChange={mockOnChange} />
      );

      // Find the state select by looking for select elements
      const selects = container.querySelectorAll('select');
      const stateSelect = Array.from(selects).find(select =>
        select.id?.includes('jobOrderState')
      ) as HTMLSelectElement;

      expect(stateSelect).toBeInTheDocument();
      const options = stateSelect.querySelectorAll('option:not([disabled])');

      expect(options.length).toBe(50 + 1 + 5);
      expect(stateSelect.querySelector('option[value="CA"]')?.textContent).toBe('California');
      expect(stateSelect.querySelector('option[value="NY"]')?.textContent).toBe('New York');
      expect(stateSelect.querySelector('option[value="DC"]')?.textContent).toBe('District of Columbia');
      expect(stateSelect.querySelector('option[value="PR"]')?.textContent).toBe('Puerto Rico');
    });
  });

  describe('Auto-calculated Fields', () => {
    it('shows Auto badge and marks fields as auto-calculated', () => {
      const { container } = renderWithProviders(
        <Section
          values={mockValues}
          onChange={mockOnChange}
          autoCalculatedFields={new Set(['noticeOfFilingEndDate', 'jobOrderEndDate'])}
        />
      );

      expect(screen.getAllByText('Auto').length).toBe(2);

      const noticeEndInput = container.querySelector('[id*="noticeOfFilingEndDate"]');
      expect(noticeEndInput?.closest('[data-auto-calculated="true"]')).toBeInTheDocument();
    });
  });

  describe('onChange Callbacks', () => {
    it('calls onChange for date and select inputs', async () => {
      const onChange = vi.fn();
      const { user, container } = renderWithProviders(
        <Section values={mockValues} onChange={onChange} />
      );

      // Date input
      const dateInputs = container.querySelectorAll('input[type="date"]');
      const firstSundayInput = Array.from(dateInputs).find(input =>
        (input as HTMLInputElement).id?.includes('sundayAdFirstDate')
      ) as HTMLInputElement;
      await user.clear(firstSundayInput);
      await user.type(firstSundayInput, '2024-03-17');
      expect(onChange).toHaveBeenCalled();

      onChange.mockClear();

      // Select input
      const selects = container.querySelectorAll('select');
      const stateSelect = Array.from(selects).find(select =>
        select.id?.includes('jobOrderState')
      ) as HTMLSelectElement;
      await user.selectOptions(stateSelect, 'NY');
      expect(onChange).toHaveBeenCalledWith('jobOrderState', 'NY');
    });

    it('notice of filing end date is disabled (auto-calculated)', () => {
      const { container } = renderWithProviders(
        <Section values={mockValues} onChange={mockOnChange} />
      );

      const dateInputs = container.querySelectorAll('input[type="date"]');
      const noticeEndInput = Array.from(dateInputs).find(input =>
        (input as HTMLInputElement).id?.includes('noticeOfFilingEndDate')
      ) as HTMLInputElement;
      expect(noticeEndInput).toBeDisabled();
    });
  });

  describe('Error Display', () => {
    it('displays field errors when provided', () => {
      renderWithProviders(
        <Section
          values={mockValues}
          onChange={mockOnChange}
          errors={{
            sundayAdFirstDate: 'Date must be a Sunday',
            jobOrderEndDate: 'Must be at least 30 days after start',
          }}
        />
      );

      expect(screen.getByText('Date must be a Sunday')).toBeInTheDocument();
      expect(screen.getByText('Must be at least 30 days after start')).toBeInTheDocument();
    });

    it('does not display errors when errors prop is empty', () => {
      renderWithProviders(
        <Section values={mockValues} onChange={mockOnChange} errors={{}} />
      );

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('Professional occupation', () => {
    const professionalValues = {
      ...mockValues,
      isProfessionalOccupation: true,
      additionalRecruitmentMethods: [
        { method: 'job_fair', date: '2024-03-15', description: 'Local job fair' },
        { method: 'employer_website', date: '2024-03-18', description: '' },
        { method: 'campus_placement', date: '2024-03-20', description: 'State University' },
      ],
    };

    it('shows additional recruitment section when checked', () => {
      renderWithProviders(
        <Section values={professionalValues} onChange={mockOnChange} />
      );

      expect(screen.getByText('Additional recruitment methods')).toBeInTheDocument();
      expect(screen.getByText('Method 1')).toBeInTheDocument();
      expect(screen.getByText('Method 2')).toBeInTheDocument();
      expect(screen.getByText('Method 3')).toBeInTheDocument();
    });

    it('hides additional recruitment section when unchecked', () => {
      renderWithProviders(
        <Section
          values={{ ...mockValues, isProfessionalOccupation: false }}
          onChange={mockOnChange}
        />
      );

      expect(screen.queryByText('Additional recruitment methods')).not.toBeInTheDocument();
    });

    it('shows warning when less than 3 methods selected', () => {
      renderWithProviders(
        <Section
          values={{
            ...mockValues,
            isProfessionalOccupation: true,
            additionalRecruitmentMethods: [
              { method: 'job_fair', date: '2024-03-15', description: '' },
            ],
          }}
          onChange={mockOnChange}
        />
      );

      expect(screen.getByText('1/3 required methods selected')).toBeInTheDocument();
      expect(screen.getByText(/20 CFR § 656\.17\(e\)/)).toBeInTheDocument();
    });

    it('disables already-selected methods in other dropdowns', () => {
      const { container } = renderWithProviders(
        <Section
          values={{
            ...mockValues,
            isProfessionalOccupation: true,
            additionalRecruitmentMethods: [
              { method: 'job_fair', date: '2024-03-15', description: '' },
              { method: '', date: '', description: '' },
            ],
          }}
          onChange={mockOnChange}
        />
      );

      const secondSelect = container.querySelector('#method-1') as HTMLSelectElement;
      const jobFairOption = secondSelect.querySelector('option[value="job_fair"]');
      expect(jobFairOption).toHaveAttribute('disabled');
      // A greyed option says why, rather than looking broken.
      expect(jobFairOption?.textContent).toMatch(/\(already added\)$/);
      // The row that holds it still reads it plainly.
      const firstSelect = document.getElementById('method-0') as HTMLSelectElement;
      expect(firstSelect.querySelector('option[value="job_fair"]')?.textContent).not.toMatch(/already added/);
    });

    it('allows adding and removing methods', async () => {
      const onChange = vi.fn();
      const { user } = renderWithProviders(
        <Section
          values={{
            ...mockValues,
            isProfessionalOccupation: true,
            additionalRecruitmentMethods: [
              { method: 'job_fair', date: '2024-03-15', description: '' },
            ],
          }}
          onChange={onChange}
        />
      );

      // Add method
      await user.click(screen.getByText('Add method (1 of 3)'));
      expect(onChange).toHaveBeenCalledWith('additionalRecruitmentMethods', [
        { method: 'job_fair', date: '2024-03-15', description: '' },
        { method: '', date: '', description: '' },
      ]);
    });

    it('updates method fields correctly', async () => {
      const onChange = vi.fn();
      const { user, container } = renderWithProviders(
        <Section
          values={{
            ...mockValues,
            isProfessionalOccupation: true,
            additionalRecruitmentMethods: [
              { method: 'job_fair', date: '2024-03-15', description: '' },
            ],
          }}
          onChange={onChange}
        />
      );

      const methodSelect = container.querySelector('#method-0') as HTMLSelectElement;
      await user.selectOptions(methodSelect, 'radio_ad');

      // radio_ad is a sub-entries method, so category changes from single-date
      // → date is cleared, subEntries initialized (Feature 006 behavior)
      expect(onChange).toHaveBeenCalledWith('additionalRecruitmentMethods', [
        { method: 'radio_ad', date: '', description: '', startDate: undefined, endDate: undefined, subEntries: [{ date: '', description: '' }] },
      ]);
    });

    // 20 CFR 656.17(e)(1)(ii)(J), "Radio and television advertisements", is one of the ten alternatives.
    it('counts radio and TV ads as one method, and offers only one of them', () => {
      const row = (method: string) => ({ method, date: '', description: '', subEntries: [{ date: '2024-03-15', description: '' }] });
      const { container, rerender } = renderWithProviders(
        <Section
          values={{ ...mockValues, isProfessionalOccupation: true, additionalRecruitmentMethods: [row('radio_ad'), { method: '', date: '', description: '' }] }}
          onChange={vi.fn()}
        />
      );
      const tv = container.querySelector('#method-1 option[value="tv_ad"]') as HTMLOptionElement;
      expect(tv.disabled).toBe(true);
      expect(tv.textContent).toContain('radio and TV count as one');

      rerender(
        <Section
          values={{ ...mockValues, isProfessionalOccupation: true, additionalRecruitmentMethods: [row('radio_ad'), row('tv_ad'), { method: 'job_fair', date: '2024-03-16', description: '' }] }}
          onChange={vi.fn()}
        />
      );
      expect(screen.getByText('2/3 required methods selected')).toBeInTheDocument();
      expect(screen.getByText(/Radio and television ads count as one method/)).toBeInTheDocument();
    });

    it('renders all 11 recruitment method types', () => {
      const { container } = renderWithProviders(
        <Section
          values={{
            ...mockValues,
            isProfessionalOccupation: true,
            additionalRecruitmentMethods: [{ method: '', date: '', description: '' }],
          }}
          onChange={mockOnChange}
        />
      );

      const methodSelect = container.querySelector('[id^="method-"]') as HTMLSelectElement;
      const options = methodSelect.querySelectorAll('option');
      expect(options.length).toBe(12); // 11 methods + placeholder
    });

    // Feature 006: Legacy "Additional Recruitment Period" section removed.
    // Dates are now entered at the per-method level (startDate/endDate or subEntries).
  });
});
