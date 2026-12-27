import type { ReactNode } from "react";
import { FormSectionProvider, type FormSectionContextValue } from "@/components/forms/useCaseFormSection";
import type { CaseFormData } from "@/lib/forms/case-form-schema";

const nothing = () => {};

export interface InCaseFormProps extends Partial<Omit<FormSectionContextValue, "formData" | "onChange">> {
  /** The case's fields the part under test reads. */
  values?: Partial<CaseFormData>;
  onChange?: (field: string, value: unknown) => void;
  children?: ReactNode;
}

/** A part of the case form inside the form's own provider: a test or a story names only what matters to it. */
export function InCaseForm({ values = {}, onChange = nothing, children, ...rest }: InCaseFormProps) {
  return (
    <FormSectionProvider
      mode="edit"
      side="firm"
      formData={values as CaseFormData}
      errors={{}}
      warnings={{}}
      autoCalculatedFields={new Set()}
      dateConstraints={{}}
      validationStates={{}}
      fieldDisabledStates={{}}
      onChange={onChange}
      onDateChange={nothing}
      onBlur={nothing}
      isAutoStatusEnabled={false}
      onAutoStatusToggle={nothing}
      onCaseStatusChange={nothing}
      onProgressStatusChange={nothing}
      suggestedCaseStatus={null}
      suggestedProgressStatus={null}
      {...rest}
    >
      {children}
    </FormSectionProvider>
  );
}
