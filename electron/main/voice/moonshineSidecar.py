import json
import sys
import threading
from pathlib import Path

import platformdirs
from moonshine_voice import ModelArch, get_model_for_language
from moonshine_voice.mic_transcriber import MicTranscriber


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def find_cached_small_streaming() -> Path | None:
    try:
        cache_root = Path(platformdirs.user_cache_dir("moonshine_voice"))
        for encoder in cache_root.rglob("encoder.ort"):
            if "small-streaming-en" in str(encoder.parent):
                return encoder.parent
    except Exception:
        pass
    return None


def main() -> None:
    emit({"type": "status", "status": "loading_model"})
    try:
        cached_dir = find_cached_small_streaming()
        if cached_dir is not None:
            mic = (
                MicTranscriber()
                .language("en")
                .models_from(cached_dir)
                .model_arch(ModelArch.SMALL_STREAMING)
                .spelling_model(None)
                .update_interval(0.35)
            )
        else:
            model_path, model_arch = get_model_for_language("en", ModelArch.SMALL_STREAMING)
            mic = (
                MicTranscriber()
                .language("en")
                .models_from(model_path)
                .model_arch(model_arch)
                .update_interval(0.35)
            )
    except Exception as exc:
        emit({"type": "error", "message": f"Failed to prepare Moonshine model: {exc}"})
        sys.exit(1)

    last_interim = ""

    def handle_text(text: str) -> None:
        nonlocal last_interim
        cleaned = text.strip()
        if not cleaned or cleaned == last_interim:
            return
        last_interim = cleaned
        emit({"type": "interim", "text": cleaned})

    def handle_line(line) -> None:
        nonlocal last_interim
        last_interim = ""
        cleaned = (line.text or "").strip()
        if not cleaned:
            return
        emit({"type": "final", "text": cleaned})

    def handle_error(err: BaseException) -> None:
        emit({"type": "error", "message": str(err)})

    mic.on_text(handle_text).on_line(handle_line).on_error(handle_error)

    try:
        mic.load()
        mic.start()
    except Exception as exc:
        emit({"type": "error", "message": f"Moonshine mic error: {exc}"})
        sys.exit(1)

    emit({"type": "status", "status": "listening"})

    stop_event = threading.Event()

    def watch_stdin() -> None:
        for line in sys.stdin:
            if line.strip() == "quit":
                stop_event.set()
                break
        stop_event.set()

    threading.Thread(target=watch_stdin, daemon=True).start()
    stop_event.wait()

    try:
        mic.stop()
        mic.close()
    except Exception:
        pass


if __name__ == "__main__":
    main()
