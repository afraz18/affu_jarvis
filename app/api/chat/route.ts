import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  // Auth check
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { messages } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'No messages provided' }, { status: 400 });
    }

    // Clean messages — ensure string content
    const cleanMessages = messages
      .filter((m: any) => m && m.content)
      .map((m: any) => ({
        role: String(m.role || 'user'),
        content: typeof m.content === 'string'
          ? m.content
          : Array.isArray(m.content)
            ? m.content.map((b: any) => b.text || b.content || '').join(' ')
            : String(m.content),
      }))
      .filter((m: any) => m.content.trim() !== '');

    if (cleanMessages.length === 0) {
      return NextResponse.json({ error: 'Messages are empty' }, { status: 400 });
    }

    const requestBody = {
      messages: cleanMessages,
      max_tokens: 4096,
      temperature: 0.7,
    };

    // Call Bytez API
    const apiResponse = await fetch(
      `https://api.bytez.com/models/v2/anthropic/claude-opus-4-6`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Key ${process.env.BYTEZ_API_KEY}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(requestBody),
      }
    );

    const data = await apiResponse.json();

    if (!apiResponse.ok) {
      const errMsg =
        data?.error?.message ||
        data?.error ||
        data?.message ||
        `API error (${apiResponse.status})`;
      return NextResponse.json({ error: String(errMsg) }, { status: 500 });
    }

    // Extract output
    let output = '';

    if (data.output) {
      if (typeof data.output === 'string') {
        output = data.output;
      } else if (Array.isArray(data.output)) {
        output = data.output
          .map((b: any) => (typeof b === 'string' ? b : b.text || b.content || ''))
          .join('');
      }
    } else if (data.choices?.[0]?.message?.content) {
      output = String(data.choices[0].message.content);
    } else if (data.content) {
      output = (Array.isArray(data.content) ? data.content : [data.content])
        .map((b: any) => (typeof b === 'string' ? b : b.text || ''))
        .join('');
    } else if (data.text) {
      output = String(data.text);
    }

    output = output.trim();

    if (!output) {
      return NextResponse.json(
        { error: 'Empty response from AI', debug: data },
        { status: 500 }
      );
    }

    return NextResponse.json({ output });

  } catch (err: any) {
    console.error('Chat API error:', err);
    return NextResponse.json(
      { error: err.message || 'Internal server error' },
      { status: 500 }
    );
  }
}