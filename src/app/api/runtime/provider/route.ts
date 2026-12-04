import { NextResponse } from 'next/server';
import { z } from 'zod';

const requestSchema = z.object({
  prompt: z.string().min(1).max(12_000),
  model: z.string().min(1).max(128).optional(),
});

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid provider fixture request.' }, { status: 400 });
  }

  // Provider boundary reserved for the future Groq adapter. No outbound inference occurs yet.
  const configured = Boolean(process.env.GROQ_API_KEY);

  return NextResponse.json({
    provider: 'groq-fixture',
    mode: 'fixture',
    configured,
    model: parsed.data.model ?? 'provider-not-connected',
    decision: {
      type: 'tool_calls',
      calls: [
        { tool: 'search_knowledge_base', arguments: { query: parsed.data.prompt.slice(0, 500) } },
      ],
    },
    notice: 'Fixture response only. No Groq request was made.',
  });
}

export async function GET() {
  return NextResponse.json({
    provider: 'groq-fixture',
    mode: 'fixture',
    configured: Boolean(process.env.GROQ_API_KEY),
    connected: false,
  });
}
