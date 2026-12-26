import { SITE_URL } from "@/lib/constants/site";
import { SCHEMA_IDS } from "@/lib/structuredData";

/** The `WebAPI` node the API's page and the assistant server's page each carry: free, and provided by the Organization. */
export function webApiSchema({ path, name, description }: { path: string; name: string; description: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "WebAPI",
    "@id": `${SITE_URL}${path}#api`,
    name,
    description,
    documentation: `${SITE_URL}${path}`,
    termsOfService: `${SITE_URL}/api-terms`,
    provider: { "@id": SCHEMA_IDS.organization(SITE_URL) },
    offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
  };
}
