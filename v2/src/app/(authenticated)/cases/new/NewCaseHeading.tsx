import { AppBreadcrumb } from "../../components/AppBreadcrumb";
import { PageHeading } from "../../components/PageHeading";
import { WAITING_HOME_NAME } from "@/lib/constants/navigation";

/**
 * The new-case page's breadcrumb and title. Shared with cases/new/loading.tsx
 * so the loading state shows the real heading: none of it depends on data.
 */
export function NewCaseHeading({ waiting = false }: { waiting?: boolean }) {
  if (waiting) {
    return (
      <>
        <AppBreadcrumb steps={[{ href: "/dashboard", label: WAITING_HOME_NAME }]} current="Add a number" />
        <PageHeading
          title="Add a number to your green card"
          lede="Your case number or a USCIS receipt puts the step on your road and fills in what DOL and USCIS show for it."
        />
      </>
    );
  }
  return (
    <>
      <AppBreadcrumb steps={[{ href: "/cases", label: "Cases" }]} current="Add new case" />
      <PageHeading
        title="Add new case"
        lede="Enter what you know. Every field is optional, the employer and the job title too."
      />
    </>
  );
}
