import { useState, useRef, useEffect, useCallback } from 'react';

function getSpeechRecognitionConstructor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Reusable Web Speech API voice search hook with graceful permission and browser fallbacks.
 */
export function useVoiceSearch({ onTranscript } = {}) {
  const [isSupported] = useState(() => Boolean(getSpeechRecognitionConstructor()));
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  const recognitionRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);
  const abortedManuallyRef = useRef(false);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const stopListening = useCallback(() => {
    abortedManuallyRef.current = true;
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // Ignore cleanup race errors
        }
      }
    }
    setIsListening(false);
  }, []);

  const clearVoiceError = useCallback(() => {
    setVoiceError('');
  }, []);

  const startListening = useCallback(() => {
    setVoiceError('');
    abortedManuallyRef.current = false;

    const SpeechRecognition = getSpeechRecognitionConstructor();
    if (!SpeechRecognition) {
      setVoiceError('Voice search is not supported in this browser. Please type your search.');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore stale instance cleanup
      }
      recognitionRef.current = null;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-IN';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceError('');
      };

      recognition.onresult = (event) => {
        let spoken = '';
        let hasFinal = false;

        for (let i = 0; i < event.results.length; i += 1) {
          spoken += event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            hasFinal = true;
          }
        }

        const cleaned = spoken.trim();
        if (cleaned && onTranscriptRef.current) {
          onTranscriptRef.current(cleaned, hasFinal);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        const code = event?.error;
        if (code === 'aborted' && abortedManuallyRef.current) {
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError('Microphone access was denied. Please allow permission or type your search.');
        } else if (code === 'no-speech') {
          setVoiceError('No speech detected. Tap the mic and try again.');
        } else if (code === 'audio-capture') {
          setVoiceError('No microphone found. Please type your search instead.');
        } else if (code === 'network') {
          setVoiceError('Voice recognition requires an internet connection.');
        } else {
          setVoiceError('Voice search could not start. Please type your search.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Voice search could not be started on this browser.');
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      abortedManuallyRef.current = true;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore errors during unmount
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    voiceError,
    clearVoiceError,
    startListening,
    stopListening,
    toggleListening
  };
}
