import json
import os
import queue
import sys
import threading
import time
from collections import deque

import numpy as np
import sounddevice as sd
from faster_whisper import WhisperModel

SAMPLE_RATE = 16000
BLOCK_SIZE = 512  # 32 ms per frame
PRE_ROLL_FRAMES = 8  # ~256 ms pre-roll so word beginnings aren't clipped
SILENCE_END_FRAMES = 18  # ~576 ms trailing silence ends utterance
MIN_SPEECH_FRAMES = 8  # ~256 ms minimum active speech (ignores brief clicks)
MAX_UTTERANCE_SECONDS = 10.0

HALLUCINATION_PHRASES = {
    "thank you",
    "thank you.",
    "thanks for watching",
    "thanks for watching.",
    "you",
    "bye",
    "bye.",
    "subtitles by the amara.org community",
}

INITIAL_PROMPT_EN = (
    "Jarvis, start typing, stop typing, command, pause, undo, redo, bold, italic, "
    "underline, save, copy, paste, select all, scroll down, scroll up, "
    "next slide, previous slide, autosum, pointer mode."
)

INITIAL_PROMPT_HINGLISH = (
    "Jarvis, command, start typing, stop typing, Bhai mujhe ek folder banana hai, "
    "KrishiAI project open karo, summary likho, confirm, cancel."
)


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def load_model() -> WhisperModel:
    model_name = os.environ.get("JARVIS_WHISPER_MODEL", "base")
    try:
        return WhisperModel(
            model_name, device="cpu", compute_type="int8", local_files_only=True
        )
    except Exception:
        return WhisperModel(model_name, device="cpu", compute_type="int8")


def main() -> None:
    emit({"type": "status", "status": "loading_model"})
    try:
        model = load_model()
    except Exception as exc:
        emit({"type": "error", "message": f"Failed to load Whisper model: {exc}"})
        sys.exit(1)

    audio_queue: queue.Queue[np.ndarray] = queue.Queue(maxsize=250)
    stop_event = threading.Event()

    def stdin_watcher() -> None:
        for line in sys.stdin:
            if line.strip() == "quit":
                stop_event.set()
                break
        stop_event.set()

    threading.Thread(target=stdin_watcher, daemon=True).start()

    def audio_callback(indata: np.ndarray, _frames: int, _time_info, status) -> None:
        if status:
            return
        try:
            audio_queue.put_nowait(indata[:, 0].copy())
        except queue.Full:
            pass

    try:
        stream = sd.InputStream(
            samplerate=SAMPLE_RATE,
            channels=1,
            dtype="float32",
            blocksize=BLOCK_SIZE,
            callback=audio_callback,
        )
    except Exception as exc:
        emit({"type": "error", "message": f"Microphone unavailable: {exc}"})
        sys.exit(1)

    with stream:
        emit({"type": "status", "status": "listening"})

        calibration_rms: list[float] = []
        noise_floor = 0.004
        calibrated = False

        pre_roll: deque[np.ndarray] = deque(maxlen=PRE_ROLL_FRAMES)
        utterance_frames: list[np.ndarray] = []
        in_speech = False
        speech_streak = 0
        silence_streak = 0
        active_speech_frames = 0
        utterance_start = 0.0

        while not stop_event.is_set():
            try:
                frame = audio_queue.get(timeout=0.1)
            except queue.Empty:
                continue

            rms = float(np.sqrt(np.mean(np.square(frame))))

            # Auto-calibrate ambient room noise over first ~0.5s
            if not calibrated:
                calibration_rms.append(rms)
                if len(calibration_rms) >= 15:
                    noise_floor = float(np.median(calibration_rms))
                    calibrated = True
                pre_roll.append(frame)
                continue

            # Adaptive speech threshold: handles quiet rooms and noisy fans
            speech_threshold = max(0.008, min(0.045, noise_floor * 2.4))

            if not in_speech:
                pre_roll.append(frame)
                if rms >= speech_threshold:
                    speech_streak += 1
                    if speech_streak >= 2:
                        in_speech = True
                        utterance_frames = list(pre_roll)
                        active_speech_frames = speech_streak
                        silence_streak = 0
                        utterance_start = time.monotonic()
                        emit({"type": "status", "status": "hearing"})
                else:
                    speech_streak = 0
                    # Slowly track ambient noise floor during silence
                    noise_floor = 0.96 * noise_floor + 0.04 * min(rms, speech_threshold)
                continue

            # Currently inside an utterance
            utterance_frames.append(frame)
            if rms >= speech_threshold * 0.75:
                active_speech_frames += 1
                silence_streak = 0
            else:
                silence_streak += 1

            elapsed = time.monotonic() - utterance_start
            if silence_streak >= SILENCE_END_FRAMES or elapsed >= MAX_UTTERANCE_SECONDS:
                in_speech = False
                speech_streak = 0
                silence_streak = 0

                if active_speech_frames < MIN_SPEECH_FRAMES:
                    emit({"type": "status", "status": "listening"})
                    continue

                audio = np.concatenate(utterance_frames)
                utterance_frames = []

                try:
                    lang_pref = os.environ.get("JARVIS_STT_LANG", "en").lower()
                    transcribe_lang = "hi" if lang_pref == "hi" else ("en" if lang_pref == "en" else None)
                    prompt = INITIAL_PROMPT_EN if lang_pref == "en" else INITIAL_PROMPT_HINGLISH

                    segments, _info = model.transcribe(
                        audio,
                        language=transcribe_lang,
                        beam_size=1,
                        vad_filter=True,
                        condition_on_previous_text=False,
                        no_speech_threshold=0.6,
                        log_prob_threshold=-1.0,
                        initial_prompt=prompt,
                    )
                    kept_texts: list[str] = []
                    logprobs: list[float] = []
                    for seg in segments:
                        if seg.no_speech_prob > 0.65 or seg.avg_logprob < -1.05:
                            continue
                        cleaned = seg.text.strip()
                        if not cleaned:
                            continue
                        if cleaned.lower() in HALLUCINATION_PHRASES and seg.no_speech_prob > 0.35:
                            continue
                        kept_texts.append(cleaned)
                        logprobs.append(float(seg.avg_logprob))

                    full_text = " ".join(kept_texts).strip()
                    if full_text:
                        avg_lp = sum(logprobs) / len(logprobs)
                        conf = max(0.0, min(0.99, float(np.exp(avg_lp))))
                        emit(
                            {
                                "type": "final",
                                "text": full_text,
                                "confidence": round(conf, 2),
                            }
                        )
                except Exception as exc:
                    emit({"type": "error", "message": f"Transcription error: {exc}"})

                emit({"type": "status", "status": "listening"})


if __name__ == "__main__":
    main()
