"""Private pipe transport for the native Rune app. No listening socket or API key."""
import json
import os
import queue
import sys
import threading

from .runtime import Runtime
from .server import Prediction


class MainThreadExecutor:
    """The native sidecar owns its process: keep Metal work on its main thread."""
    def __init__(self):
        self.commands = queue.Queue()

    def submit(self, function, *args):
        self.commands.put((function, args))


def main():
    # Keep library progress and warnings off the JSON protocol stream.
    protocol = sys.stdout
    sys.stdout = sys.stderr
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    executor = MainThreadExecutor()
    runtime = Runtime(os.environ.get("CELLGEMMA_MODEL_PATH"), executor=executor,
                      variant=os.environ.get("CELLARIUM_VARIANT", "4bit"))
    output_lock = threading.Lock()
    stop = threading.Event()

    def emit(message):
        with output_lock:
            protocol.write(json.dumps(message, allow_nan=False) + "\n")
            protocol.flush()

    def publish():
        previous = None
        while not stop.is_set():
            current = runtime.state()
            if current != previous:
                emit({"type": "state", **current})
                previous = current
            stop.wait(0.2)

    def read_commands():
        while True:
            line = sys.stdin.buffer.readline(2_000_002)
            if not line:
                break
            try:
                if len(line) > 2_000_000 or not line.endswith(b"\n"):
                    raise ValueError("Command exceeds 2 MB; closing the transport.")
                message = json.loads(line)
                action = message.get("action")
                if action == "cancel":
                    runtime.cancel_event.set()
                elif action in ("prepare", "load", "unload"):
                    runtime.start(action)
                elif action == "predict":
                    payload = Prediction.model_validate(message.get("payload", {})).model_dump()
                    runtime.start(action, payload)
                elif action == "quit":
                    break
                else:
                    raise ValueError("Unknown action")
            except Exception as exc:
                emit({"type": "error", "message": str(exc)[:700]})
                if len(line) > 2_000_000:
                    break
        stop.set()
        runtime.cancel_event.set()
        # A closed parent must stop downloads as well as generation immediately.
        protocol.flush()
        os._exit(0)

    threading.Thread(target=publish, daemon=True).start()
    threading.Thread(target=read_commands, daemon=True).start()
    while True:
        function, args = executor.commands.get()
        function(*args)


if __name__ == "__main__":
    main()
