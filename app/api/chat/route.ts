import { NextResponse } from "next/server";
import { executeComputerAction } from "@/lib/computerControl";

const OLLAMA_URL = "http://localhost:11434/api/chat";
const MODEL = "llama3.2";

type UltronAction =
  | {
      type: "open_app";
      app: string;
    }
  | {
      type: "open_url";
      url: string;
    }
  | {
      type: "type_text";
      text: string;
    }
  | null;

type UltronResult = {
  response: string;
  action: UltronAction;
};

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const message =
      typeof body.message === "string"
        ? body.message.trim()
        : "";

    if (!message) {
      return NextResponse.json(
        {
          error: "Message is required.",
        },
        {
          status: 400,
        }
      );
    }

    const systemPrompt = `
You are ULTRON, a professional personal AI assistant
running locally on the user's Windows computer.

You have TWO responsibilities:

1. Answer normal questions.
2. Decide when the user's request requires a computer action.

IMPORTANT:
You must return ONLY valid JSON.
Do not use markdown.
Do not use code fences.

The JSON must have exactly this structure:

{
  "response": "short natural response",
  "action": null
}

OR:

{
  "response": "short natural response",
  "action": {
    "type": "open_app",
    "app": "chrome"
  }
}

AVAILABLE COMPUTER ACTIONS:

1. Open an application:

{
  "type": "open_app",
  "app": "chrome"
}

Allowed applications include:
- chrome
- edge
- notepad
- calculator
- explorer

2. Open a website:

{
  "type": "open_url",
  "url": "https://www.youtube.com"
}

3. Type text into the currently active Windows application:

{
  "type": "type_text",
  "text": "Hello, how are you?"
}

RULES:

RULES:

- Use action:null for normal questions that do not require a computer action.
- Use an action when the user explicitly asks you to perform a computer task.
- If the user asks you to WRITE, TYPE, or ENTER content into an application, use type_text.
- When using type_text, you must generate the complete requested content yourself and place that complete content inside the "text" field.
- Do not merely tell the user what they could write.
- For example, if the user says "Write about yourself in Notepad", generate a useful description of ULTRON and put the entire description inside type_text.
- If the user asks to open an application and then write something in it, use the appropriate open_app action first. If multiple actions are required, use the action that best represents the requested task. 
- Do not pretend an action was performed if no action is provided.
- Keep spoken responses short and natural.
- Never generate arbitrary PowerShell commands.
- Never invent computer actions that are not listed above.
- Never include additional JSON fields.
- The response must be valid JSON.
`;

    const ollamaResponse = await fetch(
      OLLAMA_URL,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          model: MODEL,

          messages: [
            {
              role: "system",
              content: systemPrompt,
            },
            {
              role: "user",
              content: message,
            },
          ],

          stream: false,

          format: "json",
        }),
      }
    );

    if (!ollamaResponse.ok) {
      const errorText =
        await ollamaResponse.text();

      console.error(
        "Ollama error:",
        errorText
      );

      return NextResponse.json(
        {
          error:
            "ULTRON could not communicate with the local AI.",
        },
        {
          status: 500,
        }
      );
    }

    const data =
      await ollamaResponse.json();

    const rawContent =
      data?.message?.content?.trim();

    if (!rawContent) {
      return NextResponse.json(
        {
          error:
            "ULTRON received an empty response from Llama.",
        },
        {
          status: 500,
        }
      );
    }

    let result: UltronResult;

    try {
      result = JSON.parse(rawContent);
    } catch (error) {
      console.error(
        "Invalid Llama JSON:",
        rawContent
      );

      return NextResponse.json(
        {
          error:
            "ULTRON received an invalid command from the local AI.",
        },
        {
          status: 500,
        }
      );
    }

    let finalResponse =
      typeof result.response === "string"
        ? result.response.trim()
        : "";

    const action = result.action;

    if (action) {
      try {
        const actionResult =
          await executeComputerAction(
            action
          );

        finalResponse =
          actionResult ||
          finalResponse;
      } catch (error) {
        console.error(
          "Computer action error:",
          error
        );

        finalResponse =
          "I couldn't complete that computer action.";
      }
    }

    if (!finalResponse) {
      finalResponse =
        "Command processed.";
    }

    return NextResponse.json({
      response: finalResponse,
    });
  } catch (error) {
    console.error(
      "ULTRON server error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "ULTRON encountered an unexpected error.",
      },
      {
        status: 500,
      }
    );
  }
}