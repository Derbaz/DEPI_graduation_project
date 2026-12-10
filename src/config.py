"""Central configuration & feature flags for the Support Triage Platform."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
TAXONOMY_PATH = ROOT_DIR / "configs" / "taxonomy.json"


@dataclass(frozen=True)
class Settings:
    app_env: str = os.getenv("APP_ENV", "development")
    confidence_threshold: float = float(os.getenv("CONFIDENCE_THRESHOLD", "0.65"))
    duplicate_similarity_threshold: float = float(os.getenv("DUPLICATE_SIMILARITY_THRESHOLD", "0.45"))
    enable_vision_module: bool = os.getenv("ENABLE_VISION_MODULE", "true").lower() == "true"
    enable_ocr: bool = os.getenv("ENABLE_OCR", "true").lower() == "true"
    transformer_model_path: Path = ROOT_DIR / os.getenv(
        "TRANSFORMER_MODEL_PATH", "models/xlm_roberta_ticket_classifier"
    )
    baseline_model_path: Path = ROOT_DIR / os.getenv("BASELINE_MODEL_PATH", "models/tfidf_baseline.joblib")
    package_vision_model_path: Path = ROOT_DIR / os.getenv(
        "PACKAGE_VISION_MODEL_PATH", "models/package_damage_onnx/model.onnx"
    )
    knowledge_base_dir: Path = ROOT_DIR / os.getenv("KNOWLEDGE_BASE_DIR", "data/knowledge_base")


def load_taxonomy() -> dict[str, Any]:
    with TAXONOMY_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


SETTINGS = Settings()
