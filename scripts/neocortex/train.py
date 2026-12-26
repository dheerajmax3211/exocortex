#!/usr/bin/env python3
"""
Exocortex Neocortex — Apple Silicon MLX QLoRA Sleep Consolidation Trainer.

Reads a job config JSON, runs `mlx_lm lora` on the compiled Hippocampal corpus
(train.jsonl / valid.jsonl), streams real-time loss & memory telemetry into
status.json, runs post-sleep self-probes on the trained adapters.safetensors,
and writes a versioned manifest.json.
"""

import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path


ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
# Legacy mlx-lm format
LEGACY_TRAIN_RE = re.compile(
    r"Iter\s+(\d+):\s+Train loss\s+([0-9.]+).*?(?:Tokens/sec\s+([0-9.]+))?.*?(?:Peak mem\s+([0-9.]+)\s*GB)?",
    re.IGNORECASE,
)
LEGACY_VAL_RE = re.compile(r"Iter\s+(\d+):\s+Val loss\s+([0-9.]+)", re.IGNORECASE)
# Modern mlx-lm >=0.30 Rich table format (after stripping ANSI):
#   "   1    val 3.954    5.74s"
#   "   5    3.059 ▼       13      0.2k"
RICH_VAL_RE = re.compile(r"^\s*(\d+)\s+val\s+([0-9.]+)", re.IGNORECASE)
RICH_TRAIN_RE = re.compile(r"^\s*(\d+)\s+([0-9.]+)\s*[▼▲]?\s+([0-9.]+)\s+[0-9.]+[kKmM]?")


def strip_ansi(text: str) -> str:
    return ANSI_RE.sub("", text)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def write_json_atomic(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, path)


def run_eval_probes(
    base_model: str,
    adapter_dir: Path,
    system_prompt: str,
    prompts: list[str],
) -> tuple[list[dict], float | None]:
    results: list[dict] = []
    if not prompts:
        return results

    import mlx.core as mx
    from mlx_lm import generate, load
    from mlx_lm.sample_utils import make_logits_processors, make_sampler

    model, tokenizer = load(base_model, adapter_path=str(adapter_dir))
    sampler = make_sampler(temp=0.45, top_p=0.9)
    logits_processors = make_logits_processors(
        repetition_penalty=1.18, repetition_context_size=32
    )

    for prompt in prompts[:4]:
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ]
        if hasattr(tokenizer, "apply_chat_template"):
            formatted = tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True
            )
        else:
            formatted = f"{system_prompt}\n\nUser: {prompt}\nAssistant:"

        t0 = time.time()
        reply = generate(
            model,
            tokenizer,
            prompt=formatted,
            max_tokens=160,
            sampler=sampler,
            logits_processors=logits_processors,
            verbose=False,
        )
        latency_ms = int((time.time() - t0) * 1000)
        results.append(
            {
                "prompt": prompt,
                "response": str(reply).strip(),
                "latencyMs": latency_ms,
            }
        )

    peak_eval_gb = None
    try:
        peak_eval_gb = round(mx.get_peak_memory() / (1024 ** 3), 2)
    except Exception:
        pass

    del model
    mx.clear_cache()
    return results, peak_eval_gb


def main() -> int:
    parser = argparse.ArgumentParser(description="Exocortex Neocortex MLX Trainer")
    parser.add_argument("--config", required=True, help="Path to job config JSON")
    args = parser.parse_args()

    cfg_path = Path(args.config)
    with cfg_path.open("r", encoding="utf-8") as f:
        cfg = json.load(f)

    status_path = Path(cfg["statusPath"])
    snapshot_dir = Path(cfg["snapshotDir"])
    data_dir = Path(cfg["dataDir"])
    snapshot_dir.mkdir(parents=True, exist_ok=True)

    iters = int(cfg.get("iters", 45))
    lora_rank = int(cfg.get("loraRank", 8))
    lora_layers = int(cfg.get("loraLayers", 8))
    learning_rate = float(cfg.get("learningRate", 3e-5))
    batch_size = int(cfg.get("batchSize", 1))
    max_seq_length = int(cfg.get("maxSeqLength", 1024))
    base_model = str(cfg["baseModel"])

    started_wall = time.time()
    started_at = utc_now()

    loss_curve: list[dict] = []
    logs: list[str] = []

    def push_log(line: str) -> None:
        clean = line.rstrip()
        if not clean:
            return
        logs.append(clean)
        if len(logs) > 80:
            del logs[:-80]

    status = {
        "jobId": cfg["jobId"],
        "snapshotId": cfg["snapshotId"],
        "state": "preparing",
        "pid": os.getpid(),
        "startedAt": started_at,
        "updatedAt": utc_now(),
        "baseModel": base_model,
        "step": 0,
        "totalSteps": iters,
        "progressPct": 2,
        "trainLoss": None,
        "valLoss": None,
        "tokensPerSec": None,
        "peakMemoryGb": None,
        "etaSeconds": None,
        "message": "Preparing MLX LoRA sleep consolidation...",
        "error": None,
        "lossCurve": loss_curve,
        "logs": logs,
    }
    write_json_atomic(status_path, status)

    # Write YAML config for LoRA rank/scale/dropout
    lora_yaml_path = snapshot_dir / "lora_run.yaml"
    yaml_content = "\n".join(
        [
            f"model: {base_model}",
            f"data: {str(data_dir)}",
            "train: true",
            "fine_tune_type: lora",
            "optimizer: adamw",
            "mask_prompt: true",
            f"num_layers: {lora_layers}",
            f"batch_size: {batch_size}",
            f"iters: {iters}",
            f"learning_rate: {learning_rate}",
            "grad_accumulation_steps: 2",
            f"steps_per_report: {max(1, min(5, iters // 10 or 1))}",
            f"steps_per_eval: {max(5, min(15, iters // 4 or 5))}",
            "val_batches: 8",
            f"save_every: {max(20, iters)}",
            f"max_seq_length: {max_seq_length}",
            "grad_checkpoint: true",
            f"adapter_path: {str(snapshot_dir)}",
            "seed: 42",
            "lora_parameters:",
            f"  rank: {lora_rank}",
            "  dropout: 0.1",
            "  scale: 8.0",
            "",
        ]
    )
    lora_yaml_path.write_text(yaml_content, encoding="utf-8")

    cmd = [sys.executable, "-m", "mlx_lm", "lora", "-c", str(lora_yaml_path)]
    push_log(f"[neocortex] Starting MLX sleep consolidation on {base_model}")
    push_log(
        f"[neocortex] Corpus: {cfg.get('trainCount', 0)} train / {cfg.get('validCount', 0)} valid · rank={lora_rank} · layers={lora_layers} · iters={iters}"
    )

    status["state"] = "downloading"
    status["message"] = f"Loading base model ({base_model}) into Apple Silicon unified memory..."
    status["updatedAt"] = utc_now()
    write_json_atomic(status_path, status)

    train_start_wall: float | None = None
    initial_train_loss: float | None = None
    final_train_loss: float | None = None
    initial_val_loss: float | None = None
    final_val_loss: float | None = None
    peak_mem_gb: float | None = None

    try:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            env={**os.environ, "PYTHONUNBUFFERED": "1", "TOKENIZERS_PARALLELISM": "false"},
        )

        assert proc.stdout is not None
        for raw_line in proc.stdout:
            line = strip_ansi(raw_line).strip()
            if not line:
                continue
            # Skip decorative box-drawing lines from log spam
            if not (line.startswith("╭") or line.startswith("╰") or line.startswith("train █")):
                push_log(line)

            if "Fetching" in line or "Downloading" in line:
                status["state"] = "downloading"
                status["message"] = "Downloading 4-bit base model weights (cached after first run)..."
                status["progressPct"] = max(status["progressPct"], 8)

            val_match = LEGACY_VAL_RE.search(line) or RICH_VAL_RE.match(line)
            if val_match:
                step = int(val_match.group(1))
                vloss = float(val_match.group(2))
                if initial_val_loss is None:
                    initial_val_loss = vloss
                final_val_loss = vloss
                status["state"] = "training"
                status["valLoss"] = round(vloss, 4)
                if loss_curve and loss_curve[-1]["step"] == step:
                    loss_curve[-1]["valLoss"] = round(vloss, 4)
                else:
                    loss_curve.append({"step": step, "valLoss": round(vloss, 4)})

            legacy_t = LEGACY_TRAIN_RE.search(line)
            rich_t = None if legacy_t else RICH_TRAIN_RE.match(line)
            if legacy_t or rich_t:
                if train_start_wall is None:
                    train_start_wall = time.time()
                if legacy_t:
                    step = int(legacy_t.group(1))
                    tloss = float(legacy_t.group(2))
                    tps = float(legacy_t.group(3)) if legacy_t.group(3) else None
                    pmem = float(legacy_t.group(4)) if legacy_t.group(4) else None
                else:
                    assert rich_t is not None
                    step = int(rich_t.group(1))
                    tloss = float(rich_t.group(2))
                    tps = float(rich_t.group(3)) if rich_t.group(3) else None
                    pmem = None

                if initial_train_loss is None:
                    initial_train_loss = tloss
                final_train_loss = tloss
                if pmem is not None:
                    peak_mem_gb = max(peak_mem_gb or 0.0, pmem)

                elapsed_train = max(0.1, time.time() - train_start_wall)
                eta = (
                    int((elapsed_train / step) * max(0, iters - step))
                    if step > 0
                    else None
                )

                point: dict = {"step": step, "trainLoss": round(tloss, 4)}
                if tps is not None:
                    point["tokensPerSec"] = round(tps, 1)
                if pmem is not None:
                    point["peakMemoryGb"] = round(pmem, 2)
                if loss_curve and loss_curve[-1]["step"] == step:
                    loss_curve[-1].update(point)
                else:
                    loss_curve.append(point)

                pct = min(88, 12 + int((step / max(1, iters)) * 76))
                status.update(
                    {
                        "state": "training",
                        "step": step,
                        "progressPct": pct,
                        "trainLoss": round(tloss, 4),
                        "tokensPerSec": round(tps, 1) if tps is not None else status["tokensPerSec"],
                        "peakMemoryGb": round(peak_mem_gb, 2) if peak_mem_gb is not None else None,
                        "etaSeconds": eta,
                        "message": f"Consolidating neural weights · step {step}/{iters} (loss {tloss:.3f})",
                    }
                )

            status["updatedAt"] = utc_now()
            write_json_atomic(status_path, status)

        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"mlx_lm lora exited with status {ret}")

        adapter_file = snapshot_dir / "adapters.safetensors"
        if not adapter_file.exists():
            # Fallback check if mlx saved numbered checkpoint only
            candidates = sorted(snapshot_dir.glob("*_adapters.safetensors"))
            if candidates:
                os.replace(candidates[-1], adapter_file)
            else:
                raise FileNotFoundError("Training finished without producing adapters.safetensors")

        adapter_size_bytes = adapter_file.stat().st_size
        push_log(
            f"[neocortex] Forged {adapter_file.name} ({adapter_size_bytes / (1024 * 1024):.2f} MB)"
        )

        # Post-sleep self-probes on freshly trained weights
        status["state"] = "evaluating"
        status["step"] = iters
        status["progressPct"] = 92
        status["etaSeconds"] = 8
        status["message"] = "Running post-sleep autobiographical probes on trained weights..."
        status["updatedAt"] = utc_now()
        write_json_atomic(status_path, status)

        eval_probes: list[dict] = []
        try:
            eval_probes, eval_peak_gb = run_eval_probes(
                base_model=base_model,
                adapter_dir=snapshot_dir,
                system_prompt=str(cfg.get("systemPrompt", "")),
                prompts=list(cfg.get("evalPrompts", [])),
            )
            if eval_peak_gb is not None:
                peak_mem_gb = max(peak_mem_gb or 0.0, eval_peak_gb)
                status["peakMemoryGb"] = round(peak_mem_gb, 2)
            push_log(f"[neocortex] Completed {len(eval_probes)} live self-model probes.")
        except Exception as probe_err:
            push_log(f"[neocortex] Eval probes skipped: {probe_err}")

        duration_seconds = round(time.time() - started_wall, 1)

        manifest = {
            "id": cfg["snapshotId"],
            "ownerUserId": cfg.get("ownerUserId"),
            "version": int(cfg.get("version", 1)),
            "label": cfg.get("label", f"Neocortex v{cfg.get('version', 1)}"),
            "createdAt": utc_now(),
            "userName": cfg.get("userName", "Me"),
            "baseModel": base_model,
            "adapterFile": "adapters.safetensors",
            "adapterSizeBytes": adapter_size_bytes,
            "loraRank": lora_rank,
            "loraLayers": lora_layers,
            "iters": iters,
            "learningRate": learning_rate,
            "datasetHash": cfg.get("datasetHash", ""),
            "trainCount": int(cfg.get("trainCount", 0)),
            "validCount": int(cfg.get("validCount", 0)),
            "initialTrainLoss": round(initial_train_loss, 4) if initial_train_loss is not None else None,
            "finalTrainLoss": round(final_train_loss, 4) if final_train_loss is not None else None,
            "initialValLoss": round(initial_val_loss, 4) if initial_val_loss is not None else None,
            "finalValLoss": round(final_val_loss, 4) if final_val_loss is not None else None,
            "durationSeconds": duration_seconds,
            "peakMemoryGb": round(peak_mem_gb, 2) if peak_mem_gb is not None else None,
            "lossCurve": loss_curve,
            "evalProbes": eval_probes,
            "axisCounts": cfg.get("axisCounts", {}),
        }
        write_json_atomic(snapshot_dir / "manifest.json", manifest)

        status.update(
            {
                "state": "complete",
                "step": iters,
                "progressPct": 100,
                "etaSeconds": 0,
                "message": f"Sleep consolidation complete · {adapter_size_bytes / (1024 * 1024):.2f} MB adapters.safetensors forged in {duration_seconds}s",
                "updatedAt": utc_now(),
            }
        )
        write_json_atomic(status_path, status)
        return 0

    except Exception as exc:
        push_log(f"[neocortex] ERROR: {exc}")
        status.update(
            {
                "state": "error",
                "error": str(exc),
                "message": f"Training failed: {exc}",
                "updatedAt": utc_now(),
            }
        )
        write_json_atomic(status_path, status)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
