"""Colab GPU Fine-Tuning Script for Task 2 (`xlm-roberta-base` Bilingual Ticket Classifier).

Run directly on Google Colab (T4 / L4 / A100):
    !pip install -r requirements-colab.txt
    !python -m src.nlp_engine.colab_finetune_xlmr
Downloads `Tobi-Bueck/customer-support-tickets`, splits strictly before tokenization,
fine-tunes `xlm-roberta-base`, evaluates Macro-F1, and exports to `models/xlm_roberta_ticket_classifier`.
"""

from __future__ import annotations

from pathlib import Path

from src.config import ROOT_DIR
from src.data_pipeline.arabic_normalizer import normalize_bilingual_text
from src.data_pipeline.dataset_builder import build_queue_to_category_map


def run_colab_finetuning(
    model_checkpoint: str = "xlm-roberta-base",
    dataset_name: str = "Tobi-Bueck/customer-support-tickets",
    max_samples: int = 24000,
    epochs: int = 3,
    output_dir: Path | None = None,
) -> None:
    import numpy as np
    import pandas as pd
    from datasets import Dataset, load_dataset
    from sklearn.metrics import accuracy_score, f1_score
    from sklearn.model_selection import train_test_split
    from transformers import (
        AutoModelForSequenceClassification,
        AutoTokenizer,
        DataCollatorWithPadding,
        Trainer,
        TrainingArguments,
    )

    raw_ds = load_dataset(dataset_name, split="train")
    df = pd.DataFrame(raw_ds)
    queue_map = build_queue_to_category_map()
    df["category"] = df["queue"].astype(str).str.lower().str.strip().map(queue_map)
    df = df.dropna(subset=["category"]).copy()
    df["text"] = (
        df["subject"].fillna("").astype(str) + " — " + df["body"].fillna("").astype(str)
    ).map(normalize_bilingual_text)
    df = df[df["text"].str.len() > 5].copy()

    if max_samples and len(df) > max_samples:
        df = df.groupby("category", group_keys=False).apply(
            lambda g: g.sample(min(len(g), max_samples // 6), random_state=42)
        )

    labels = sorted(df["category"].unique().tolist())
    label2id = {lbl: idx for idx, lbl in enumerate(labels)}
    id2label = {idx: lbl for lbl, idx in label2id.items()}
    df["label"] = df["category"].map(label2id)

    # Strict Train / Val / Test split before tokenization
    train_df, temp_df = train_test_split(df[["text", "label"]], test_size=0.2, random_state=42, stratify=df["label"])
    val_df, test_df = train_test_split(temp_df, test_size=0.5, random_state=42, stratify=temp_df["label"])

    tokenizer = AutoTokenizer.from_pretrained(model_checkpoint)

    def tokenize_fn(batch: dict) -> dict:
        return tokenizer(batch["text"], truncation=True, max_length=256)

    train_ds = Dataset.from_pandas(train_df, preserve_index=False).map(tokenize_fn, batched=True)
    val_ds = Dataset.from_pandas(val_df, preserve_index=False).map(tokenize_fn, batched=True)
    test_ds = Dataset.from_pandas(test_df, preserve_index=False).map(tokenize_fn, batched=True)

    model = AutoModelForSequenceClassification.from_pretrained(
        model_checkpoint,
        num_labels=len(labels),
        id2label=id2label,
        label2id=label2id,
    )

    def compute_metrics(eval_pred):
        logits, y_true = eval_pred
        preds = np.argmax(logits, axis=-1)
        return {
            "accuracy": round(float(accuracy_score(y_true, preds)), 4),
            "macro_f1": round(float(f1_score(y_true, preds, average="macro")), 4),
        }

    save_dir = output_dir or (ROOT_DIR / "models" / "xlm_roberta_ticket_classifier")
    args = TrainingArguments(
        output_dir=str(save_dir / "checkpoints"),
        eval_strategy="epoch",
        save_strategy="epoch",
        learning_rate=2e-5,
        per_device_train_batch_size=16,
        per_device_eval_batch_size=32,
        num_train_epochs=epochs,
        weight_decay=0.01,
        fp16=True,
        load_best_model_at_end=True,
        metric_for_best_model="macro_f1",
        report_to="none",
    )

    trainer = Trainer(
        model=model,
        args=args,
        train_dataset=train_ds,
        eval_dataset=val_ds,
        processing_class=tokenizer,
        data_collator=DataCollatorWithPadding(tokenizer=tokenizer),
        compute_metrics=compute_metrics,
    )
    trainer.train()
    test_metrics = trainer.evaluate(test_ds)
    print("Final Holdout Test Metrics:", test_metrics)

    save_dir.mkdir(parents=True, exist_ok=True)
    trainer.save_model(str(save_dir))
    tokenizer.save_pretrained(str(save_dir))
    print(f"Saved fine-tuned multilingual model to: {save_dir}")


if __name__ == "__main__":
    run_colab_finetuning()
