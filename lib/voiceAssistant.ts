export type VoiceAssistantCallbacks = {
  onListeningChange?: (listening: boolean) => void;
  onThinkingChange?: (thinking: boolean) => void;
  onTranscript?: (text: string) => void;
  onResponse?: (text: string) => void;
  onError?: (message: string) => void;
};

type SpeechRecognitionAlternative = {
  transcript: string;
};

type SpeechRecognitionResult = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
};

type SpeechRecognitionEvent = Event & {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
};

type SpeechRecognitionErrorEvent = Event & {
  error: string;
};

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;

  start(): void;
  stop(): void;

  onresult:
    | ((event: SpeechRecognitionEvent) => void)
    | null;

  onerror:
    | ((event: SpeechRecognitionErrorEvent) => void)
    | null;

  onend: (() => void) | null;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionInstance;
}

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

export class VoiceAssistant {
  private recognition: SpeechRecognitionInstance | null = null;

  private callbacks: VoiceAssistantCallbacks;

  // Voice mode remains active until the user disables it.
  private voiceModeActive = false;

  // Prevent multiple recognition instances.
  private startingRecognition = false;

  // Prevent recognition from restarting while ULTRON is speaking.
  private processing = false;

  constructor(callbacks: VoiceAssistantCallbacks = {}) {
    this.callbacks = callbacks;
  }

  private getRecognitionConstructor() {
    if (typeof window === "undefined") {
      return null;
    }

    return (
      window.SpeechRecognition ||
      window.webkitSpeechRecognition ||
      null
    );
  }

  startListening() {
    const Recognition = this.getRecognitionConstructor();

    if (!Recognition) {
      this.callbacks.onError?.(
        "Voice recognition is not supported by this browser."
      );
      return;
    }

    this.voiceModeActive = true;
    this.callbacks.onListeningChange?.(true);

    this.startRecognition(Recognition);
  }

  private startRecognition(
    Recognition: SpeechRecognitionConstructor
  ) {
    if (!this.voiceModeActive) {
      return;
    }

    if (this.recognition || this.startingRecognition) {
      return;
    }

    this.startingRecognition = true;

    const recognition = new Recognition();

    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onresult = async (event) => {
      const result = event.results[0];

      if (!result) {
        return;
      }

      const transcript = result[0].transcript.trim();

      if (!transcript) {
        return;
      }

      this.processing = true;

      this.callbacks.onTranscript?.(transcript);

      await this.askAI(transcript);
    };

    recognition.onerror = (event) => {
      this.recognition = null;
      this.startingRecognition = false;

      // Some browsers report "no-speech" when the user
      // simply hasn't spoken yet. Keep voice mode alive.
      if (
        event.error === "no-speech" ||
        event.error === "aborted"
      ) {
        if (this.voiceModeActive) {
          setTimeout(() => {
            this.startRecognition(Recognition);
          }, 300);
        }

        return;
      }

      this.callbacks.onError?.(
        `Voice recognition error: ${event.error}`
      );

      if (this.voiceModeActive) {
        setTimeout(() => {
          this.startRecognition(Recognition);
        }, 1000);
      }
    };

    recognition.onend = () => {
      this.recognition = null;
      this.startingRecognition = false;

      if (!this.voiceModeActive) {
        this.callbacks.onListeningChange?.(false);
        return;
      }

      // If ULTRON is processing/speaking, askAI() will
      // restart recognition after the response.
      if (this.processing) {
        return;
      }

      // Automatically listen again.
      setTimeout(() => {
        this.startRecognition(Recognition);
      }, 300);
    };

    this.recognition = recognition;
    this.startingRecognition = false;

    try {
      recognition.start();
    } catch (error) {
      this.recognition = null;

      if (this.voiceModeActive) {
        setTimeout(() => {
          this.startRecognition(Recognition);
        }, 500);
      }
    }
  }

  stopListening() {
    this.voiceModeActive = false;
    this.processing = false;

    this.recognition?.stop();

    this.recognition = null;

    this.callbacks.onListeningChange?.(false);
  }

  private async askAI(message: string) {
    this.callbacks.onThinkingChange?.(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "ULTRON AI request failed."
        );
      }

      const text = data.response?.trim();

      if (!text) {
        throw new Error(
          "ULTRON returned an empty response."
        );
      }

      this.callbacks.onResponse?.(text);

      await this.speak(text);

    } catch (error) {
      console.error(error);

      this.callbacks.onError?.(
        error instanceof Error
          ? error.message
          : "ULTRON could not process the request."
      );

    } finally {
      this.processing = false;

      this.callbacks.onThinkingChange?.(false);

      // Voice mode is still active, so listen again.
      if (this.voiceModeActive) {
        const Recognition =
          this.getRecognitionConstructor();

        if (Recognition) {
          setTimeout(() => {
            this.startRecognition(Recognition);
          }, 300);
        }
      }
    }
  }

  private speak(text: string): Promise<void> {
    return new Promise((resolve) => {
      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        resolve();
        return;
      }

      window.speechSynthesis.cancel();

      const utterance =
        new SpeechSynthesisUtterance(text);

      utterance.lang = "en-US";
      utterance.rate = 0.95;
      utterance.pitch = 0.75;
      utterance.volume = 1;

      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();

      window.speechSynthesis.speak(utterance);
    });
  }

  stopSpeaking() {
    if (typeof window !== "undefined") {
      window.speechSynthesis?.cancel();
    }
  }
}