import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList, type FaqItem } from "@/components/tools/FaqList";
import { getFAQPageSchema } from "@/lib/structuredData";

/** A guide's questions, shown and said to search engines and assistants from the one list. */
export function GuideQuestions({ items }: { items: readonly FaqItem[] }) {
  return (
    <>
      <JsonLdScript schema={getFAQPageSchema(items)} />
      <FaqList items={items} openFirst={false} />
    </>
  );
}
