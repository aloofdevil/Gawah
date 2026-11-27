// Records the raw audio alongside speech recognition, so the sealed deal can
// carry a hash of what was actually said. Entirely optional: if the mic or
// MediaRecorder is unavailable, the flow carries on without it.

import { useCallback, useEffect, useRef, useState } from "react";

export interface UseRecorder {
  start: () => Promise<void>;
  /** Stops and resolves with the recording, or null if there was none. */
  stop: () => Promise<Blob | null>;
  recording: boolean;
  supported: boolean;
}

export function useRecorder(): UseRecorder {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const supported =
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia;

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    if (!supported || recorderRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch {
      // Mic denied or busy. Recording is a bonus, not a requirement.
      releaseStream();
      setRecording(false);
    }
  }, [releaseStream, supported]);

  const stop = useCallback((): Promise<Blob | null> => {
    const recorder = recorderRef.current;
    if (!recorder) return Promise.resolve(null);

    return new Promise((resolve) => {
      recorder.onstop = () => {
        const blob = chunksRef.current.length
          ? new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" })
          : null;
        chunksRef.current = [];
        recorderRef.current = null;
        releaseStream();
        setRecording(false);
        resolve(blob);
      };
      try {
        recorder.stop();
      } catch {
        recorderRef.current = null;
        releaseStream();
        setRecording(false);
        resolve(null);
      }
    });
  }, [releaseStream]);

  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop();
      } catch {
        // already stopped
      }
      releaseStream();
    };
  }, [releaseStream]);

  return { start, stop, recording, supported };
}
