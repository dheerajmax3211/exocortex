import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // Whisper upload limit

export async function GET() {
  return NextResponse.json({
    available: Boolean(process.env.OPENAI_API_KEY || process.env.GROQ_API_KEY),
  });
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as Blob | null;

    if (!file) {
      return NextResponse.json(
        { error: "No audio file provided" },
        { status: 400 }
      );
    }

    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Recording is too large (25 MB maximum)" },
        { status: 413 }
      );
    }

    const openAiKey = process.env.OPENAI_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;

    if (openAiKey) {
      const openAiFormData = new FormData();
      openAiFormData.append("file", file, "audio.webm");
      openAiFormData.append("model", "whisper-1");

      const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openAiKey}`,
        },
        body: openAiFormData,
      });

      if (res.ok) {
        const data = await res.json();
        return NextResponse.json({ text: data.text });
      }
      
      const errorText = await res.text();
      console.error("OpenAI transcription error:", errorText);
    }

    if (groqKey) {
      const groqFormData = new FormData();
      groqFormData.append("file", file, "audio.webm");
      groqFormData.append("model", "whisper-large-v3");
      groqFormData.append("response_format", "json");

      const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
        },
        body: groqFormData,
      });

      if (res.ok) {
        const data = await res.json();
        return NextResponse.json({ text: data.text });
      }
      
      const errorText = await res.text();
      console.error("Groq transcription error:", errorText);
    }

    return NextResponse.json(
      { error: "Transcription is unavailable" },
      { status: 503 }
    );
  } catch (error) {
    console.error("Error processing audio:", error);
    return NextResponse.json(
      { error: "Failed to process audio" },
      { status: 500 }
    );
  }
}
