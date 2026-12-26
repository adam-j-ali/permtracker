import { NextResponse } from "next/server";

import { postmanCollection } from "@/lib/api/postman";

export const dynamic = "force-static";

/** The API as a Postman collection. No key needed. */
export function GET(): NextResponse {
  return NextResponse.json(postmanCollection(), {
    headers: { "Access-Control-Allow-Origin": "*", "X-Robots-Tag": "noindex" },
  });
}
