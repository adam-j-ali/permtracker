/** OpenAI's proof that the domain is ours: the text its portal gave us (OPENAI_APPS_CHALLENGE), and nothing else. */
export const dynamic = "force-dynamic";

export function GET(): Response {
  const token = process.env.OPENAI_APPS_CHALLENGE?.trim();
  return token ? new Response(token, { headers: { "Content-Type": "text/plain; charset=utf-8" } }) : new Response(null, { status: 404 });
}
