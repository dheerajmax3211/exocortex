#!/usr/bin/env python3
"""
Exocortex Neocortex — Local OpenAI-Compatible MLX Inference Daemon.

Serves your locally trained `adapters.safetensors` weights on 127.0.0.1:8787
with hot-swappable snapshots and real token-by-token SSE streaming.
"""

import argparse
import gc
import json
import os
import threading
import time
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import mlx.core as mx
from mlx_lm import generate, load, stream_generate
from mlx_lm.sample_utils import make_logits_processors, make_sampler


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class NeocortexEngine:
    def __init__(self, base_model: str, adapter_path: str | None, snapshot_id: str | None):
        self.lock = threading.Lock()
        self.base_model = base_model
        self.adapter_path = adapter_path
        self.snapshot_id = snapshot_id
        self.started_at = utc_now()
        self.model = None
        self.tokenizer = None
        self.load_weights(base_model, adapter_path, snapshot_id)

    def load_weights(self, base_model: str, adapter_path: str | None, snapshot_id: str | None):
        with self.lock:
            if self.model is not None:
                del self.model
                self.model = None
            if self.tokenizer is not None:
                del self.tokenizer
                self.tokenizer = None
            gc.collect()
            mx.clear_cache()

            resolved_adapter = (
                adapter_path
                if adapter_path and Path(adapter_path).exists()
                else None
            )
            print(
                f"[neocortex-serve] Loading base={base_model} adapter={resolved_adapter or 'NONE'}",
                flush=True,
            )
            self.model, self.tokenizer = load(base_model, adapter_path=resolved_adapter)
            self.base_model = base_model
            self.adapter_path = resolved_adapter
            self.snapshot_id = snapshot_id if resolved_adapter else None
            print("[neocortex-serve] Neural weights ready on Apple Silicon GPU.", flush=True)

    def format_messages(self, messages: list[dict]) -> str:
        clean_msgs = []
        for m in messages:
            role = m.get("role", "user")
            content = m.get("content", "")
            if isinstance(content, list):
                text_parts = [
                    p.get("text", "")
                    for p in content
                    if isinstance(p, dict) and p.get("type") == "text"
                ]
                content = "\n".join(t for t in text_parts if t)
            clean_msgs.append({"role": role, "content": str(content)})

        if hasattr(self.tokenizer, "apply_chat_template"):
            return self.tokenizer.apply_chat_template(
                clean_msgs, tokenize=False, add_generation_prompt=True
            )
        return "\n".join(f"{m['role'].upper()}: {m['content']}" for m in clean_msgs) + "\nASSISTANT:"

    def complete(self, messages: list[dict], temperature: float, top_p: float, max_tokens: int) -> str:
        with self.lock:
            prompt = self.format_messages(messages)
            sampler = make_sampler(temp=temperature, top_p=top_p)
            logits_processors = make_logits_processors(
                repetition_penalty=1.18, repetition_context_size=32
            )
            reply = generate(
                self.model,
                self.tokenizer,
                prompt=prompt,
                max_tokens=max_tokens,
                sampler=sampler,
                logits_processors=logits_processors,
                verbose=False,
            )
            return str(reply).strip()

    def stream(self, messages: list[dict], temperature: float, top_p: float, max_tokens: int):
        with self.lock:
            prompt = self.format_messages(messages)
            sampler = make_sampler(temp=temperature, top_p=top_p)
            logits_processors = make_logits_processors(
                repetition_penalty=1.18, repetition_context_size=32
            )
            for response in stream_generate(
                self.model,
                self.tokenizer,
                prompt=prompt,
                max_tokens=max_tokens,
                sampler=sampler,
                logits_processors=logits_processors,
            ):
                piece = response.text if hasattr(response, "text") else str(response)
                if piece:
                    yield piece


def make_handler(engine: NeocortexEngine):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            # Quiet standard access logs
            pass

        def send_json(self, code: int, payload: dict):
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(raw)

        def read_json(self) -> dict:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length) if length > 0 else b"{}"
            return json.loads(body.decode("utf-8"))

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.end_headers()

        def do_GET(self):
            if self.path == "/health":
                self.send_json(
                    200,
                    {
                        "ok": True,
                        "pid": os.getpid(),
                        "baseModel": engine.base_model,
                        "activeSnapshotId": engine.snapshot_id,
                        "adapterLoaded": bool(engine.adapter_path),
                        "startedAt": engine.started_at,
                    },
                )
                return

            if self.path == "/v1/models":
                self.send_json(
                    200,
                    {
                        "object": "list",
                        "data": [
                            {
                                "id": engine.snapshot_id or "exocortex-neocortex",
                                "object": "model",
                                "owned_by": "exocortex-local-mlx",
                            }
                        ],
                    },
                )
                return

            self.send_json(404, {"error": "Not found"})

        def do_POST(self):
            if self.path == "/switch-adapter":
                try:
                    data = self.read_json()
                    base_model = data.get("baseModel") or engine.base_model
                    adapter_path = data.get("adapterPath")
                    snapshot_id = data.get("snapshotId")
                    engine.load_weights(base_model, adapter_path, snapshot_id)
                    self.send_json(
                        200,
                        {
                            "ok": True,
                            "baseModel": engine.base_model,
                            "activeSnapshotId": engine.snapshot_id,
                            "adapterLoaded": bool(engine.adapter_path),
                        },
                    )
                except Exception as exc:
                    self.send_json(500, {"ok": False, "error": str(exc)})
                return

            if self.path == "/v1/chat/completions":
                try:
                    data = self.read_json()
                    messages = data.get("messages") or []
                    temperature = float(data.get("temperature", 0.55))
                    top_p = float(data.get("top_p", 0.9))
                    max_tokens = int(data.get("max_tokens", 420))
                    do_stream = bool(data.get("stream", False))
                    model_id = engine.snapshot_id or "exocortex-neocortex"
                    completion_id = f"chatcmpl-{uuid.uuid4().hex[:12]}"
                    created = int(time.time())

                    if do_stream:
                        self.send_response(200)
                        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                        self.send_header("Cache-Control", "no-cache")
                        self.send_header("Connection", "close")
                        self.send_header("Access-Control-Allow-Origin", "*")
                        self.end_headers()

                        for piece in engine.stream(messages, temperature, top_p, max_tokens):
                            chunk = {
                                "id": completion_id,
                                "object": "chat.completion.chunk",
                                "created": created,
                                "model": model_id,
                                "choices": [
                                    {"index": 0, "delta": {"content": piece}, "finish_reason": None}
                                ],
                            }
                            self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode("utf-8"))
                            self.wfile.flush()

                        final_chunk = {
                            "id": completion_id,
                            "object": "chat.completion.chunk",
                            "created": created,
                            "model": model_id,
                            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                        }
                        self.wfile.write(f"data: {json.dumps(final_chunk)}\n\n".encode("utf-8"))
                        self.wfile.write(b"data: [DONE]\n\n")
                        self.wfile.flush()
                        return

                    reply = engine.complete(messages, temperature, top_p, max_tokens)
                    self.send_json(
                        200,
                        {
                            "id": completion_id,
                            "object": "chat.completion",
                            "created": created,
                            "model": model_id,
                            "choices": [
                                {
                                    "index": 0,
                                    "message": {"role": "assistant", "content": reply},
                                    "finish_reason": "stop",
                                }
                            ],
                        },
                    )
                except Exception as exc:
                    self.send_json(500, {"error": str(exc)})
                return

            self.send_json(404, {"error": "Not found"})

    return Handler


def main() -> int:
    parser = argparse.ArgumentParser(description="Exocortex Neocortex Local MLX Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--model", required=True)
    parser.add_argument("--adapter-path", default=None)
    parser.add_argument("--snapshot-id", default=None)
    args = parser.parse_args()

    engine = NeocortexEngine(args.model, args.adapter_path, args.snapshot_id)
    # Single-threaded HTTPServer ensures MLX GPU/CPU streams stay on the model's owning thread
    server = HTTPServer((args.host, args.port), make_handler(engine))
    print(f"[neocortex-serve] Listening on http://{args.host}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
