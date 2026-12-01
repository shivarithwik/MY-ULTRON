import { execFile } from "child_process";

type ComputerAction =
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
    };

const ALLOWED_APPS: Record<string, string> = {
  chrome: "chrome.exe",
  "google chrome": "chrome.exe",
  edge: "msedge.exe",
  "microsoft edge": "msedge.exe",
  notepad: "notepad.exe",
  calculator: "calc.exe",
  explorer: "explorer.exe",
  "file explorer": "explorer.exe",
};

function runWindowsProgram(
  program: string,
  args: string[] = []
): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      program,
      args,
      {
        windowsHide: false,
      },
      (error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      }
    );
  });
}

function sleep(ms: number) {
  return new Promise((resolve) =>
    setTimeout(resolve, ms)
  );
}

export async function executeComputerAction(
  action: ComputerAction
): Promise<string> {
  switch (action.type) {
    case "open_app": {
      const appName = action.app
        .toLowerCase()
        .trim();

      const executable =
        ALLOWED_APPS[appName];

      if (!executable) {
        return `I cannot open "${action.app}" because that application is not currently in my allowed application list.`;
      }

      await runWindowsProgram(executable);

      // Give Windows time to create and focus
      // the application window.
      await sleep(1200);

      return `${action.app} has been opened.`;
    }

    case "open_url": {
      let url = action.url.trim();

      if (!/^https?:\/\//i.test(url)) {
        url = `https://${url}`;
      }

      const parsed = new URL(url);

      if (
        !["http:", "https:"].includes(
          parsed.protocol
        )
      ) {
        throw new Error(
          "Only HTTP and HTTPS URLs are allowed."
        );
      }

      await runWindowsProgram("cmd.exe", [
        "/c",
        "start",
        "",
        url,
      ]);

      return `I opened ${url}.`;
    }

    case "type_text": {
      const text = action.text.trim();

      if (!text) {
        return "There is no text to type.";
      }

      /*
       * We use PowerShell + WScript.Shell.
       *
       * First we activate the Notepad window,
       * then we paste the complete text through
       * the Windows clipboard.
       *
       * Clipboard paste is considerably more reliable
       * than SendKeys for paragraphs and special characters.
       */

      const encodedText = Buffer.from(
        text,
        "utf16le"
      ).toString("base64");

      const script = `
Add-Type -AssemblyName System.Windows.Forms

$bytes = [Convert]::FromBase64String('${encodedText}')
$text = [Text.Encoding]::Unicode.GetString($bytes)

Set-Clipboard -Value $text

Start-Sleep -Milliseconds 300

$wshell = New-Object -ComObject WScript.Shell

# Try to bring the active window to the foreground.
$wshell.AppActivate('Notepad')

Start-Sleep -Milliseconds 500

$wshell.SendKeys('^v')

Start-Sleep -Milliseconds 300
`;

      const encodedScript =
        Buffer.from(
          script,
          "utf16le"
        ).toString("base64");

      await runWindowsProgram(
        "powershell.exe",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-EncodedCommand",
          encodedScript,
        ]
      );

      return "I wrote the requested text in Notepad.";
    }

    default:
      throw new Error(
        "Unsupported computer action."
      );
  }
}