"""Bilingual (Arabic + English) text cleaner & language detector.

Preserves Egyptian & MSA negation tokens ('مش', 'مفيش', 'لم', 'لا', 'بدون')
because dropping them flips sentiment/intent in support complaints (e.g. 'المنتج مش شغال').
"""

from __future__ import annotations

import re

ARABIC_CHARS_RE = re.compile(r"[\u0600-\u06FF]")
TASHKEEL_RE = re.compile(r"[\u0617-\u061A\u064B-\u0652]")
TATWEEL_RE = re.compile(r"\u0640+")
URL_RE = re.compile(r"https?://\S+|www\.\S+")
MULTISPACE_RE = re.compile(r"\s+")


def detect_language(text: str) -> str:
    """Return 'ar' if Arabic script dominates/appears meaningfully, else 'en'."""
    ar_count = len(ARABIC_CHARS_RE.findall(text))
    return "ar" if ar_count >= 3 else "en"


def normalize_bilingual_text(text: str) -> str:
    """Clean Arabic (MSA + Egyptian dialect) and English ticket text safely."""
    if not text:
        return ""
    cleaned = URL_RE.sub(" [URL] ", text)
    cleaned = TASHKEEL_RE.sub("", cleaned)
    cleaned = TATWEEL_RE.sub("", cleaned)

    # Standardize Arabic Alef / Teh Marbuta / Yeh variants while preserving negation words
    cleaned = re.sub(r"[إأآا]", "ا", cleaned)
    cleaned = re.sub(r"ى", "ي", cleaned)
    cleaned = re.sub(r"ؤ", "و", cleaned)
    cleaned = re.sub(r"ئ", "ي", cleaned)

    # Repeat-character compression (e.g., 'كبيييييير' -> 'كبير', 'pleaaaase' -> 'please')
    cleaned = re.sub(r"(.)\1{2,}", r"\1\1", cleaned)
    cleaned = MULTISPACE_RE.sub(" ", cleaned).strip()
    return cleaned
