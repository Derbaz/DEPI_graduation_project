"""Language-Routed Bilingual TF-IDF + Platt-Calibrated LinearSVC Estimator.

Separates Latin-script (`en`, `de`) and Arabic-script (`ar`) feature spaces and intercepts
to eliminate disjoint-alphabet prior skew while sharing a unified 6-class probability output.
"""

from __future__ import annotations

import re
from typing import Any

import numpy as np
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.svm import LinearSVC

AR_CHAR_RE = re.compile(r"[\u0600-\u06FF]")
AR_PREFIX_RE = re.compile(r"^(?:وال|بال|كال|فال|لل|ال|و|ف|ب|ك|ل)(?=.{3,})")
AR_SUFFIX_RE = re.compile(r"(?:ات|ون|ين|ان|هم|هن|كم|نا|ها|يه|تي|ه|ي)$")


def stem_arabic_for_tfidf(text: str) -> str:
    """Append light-stemmed Arabic roots alongside surface tokens for morphological recall."""
    stems = []
    for tok in text.split():
        s = AR_PREFIX_RE.sub("", tok)
        if len(s) >= 5:
            s = AR_SUFFIX_RE.sub("", s)
        stems.append(s)
    return f"{text} {' '.join(stems)}" if stems else text


class LanguageRoutedLinearSVC(BaseEstimator, ClassifierMixin):
    """Routes Arabic vs Latin queries to dedicated calibrated LinearSVC pipelines."""

    def __init__(self, c_latin: float = 0.9, c_arabic: float = 0.85) -> None:
        self.c_latin = c_latin
        self.c_arabic = c_arabic

    @staticmethod
    def _is_arabic(text: str) -> bool:
        return bool(AR_CHAR_RE.search(text))

    def fit(self, X: Any, y: Any) -> LanguageRoutedLinearSVC:
        texts = [str(t) for t in X]
        labels = np.asarray(list(y))
        self.classes_ = np.unique(labels)

        is_ar = np.array([self._is_arabic(t) for t in texts], dtype=bool)
        lat_X = [t for t, a in zip(texts, is_ar) if not a]
        lat_y = labels[~is_ar]
        ar_X = [stem_arabic_for_tfidf(t) for t, a in zip(texts, is_ar) if a]
        ar_y = labels[is_ar]

        self.latin_pipe_ = Pipeline(
            [
                (
                    "feats",
                    FeatureUnion(
                        [
                            ("w", TfidfVectorizer(ngram_range=(1, 2), max_features=45000, sublinear_tf=True, dtype=np.float32)),
                            ("c", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), max_features=30000, sublinear_tf=True, dtype=np.float32)),
                        ]
                    ),
                ),
                ("clf", CalibratedClassifierCV(LinearSVC(class_weight="balanced", C=self.c_latin, random_state=42), cv=3)),
            ]
        )
        self.latin_pipe_.fit(lat_X, lat_y)

        self.arabic_pipe_ = Pipeline(
            [
                (
                    "feats",
                    FeatureUnion(
                        [
                            ("w", TfidfVectorizer(ngram_range=(1, 2), max_features=22000, sublinear_tf=True, dtype=np.float32)),
                            ("c", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), max_features=32000, sublinear_tf=True, dtype=np.float32)),
                        ]
                    ),
                ),
                ("clf", CalibratedClassifierCV(LinearSVC(class_weight="balanced", C=self.c_arabic, random_state=42), cv=3)),
            ]
        )
        if len(ar_X) >= 30:
            self.arabic_pipe_.fit(ar_X, ar_y)
        else:
            self.arabic_pipe_ = self.latin_pipe_
        return self

    def _align_probs(self, sub_pipe: Pipeline, sub_X: list[str]) -> np.ndarray:
        raw_p = sub_pipe.predict_proba(sub_X)
        sub_classes = list(sub_pipe.classes_)
        if sub_classes == list(self.classes_):
            return raw_p
        out = np.zeros((len(sub_X), len(self.classes_)), dtype=np.float64)
        idx_map = {c: i for i, c in enumerate(self.classes_)}
        for j, c in enumerate(sub_classes):
            out[:, idx_map[c]] = raw_p[:, j]
        return out

    def predict_proba(self, X: Any) -> np.ndarray:
        texts = [str(t) for t in X]
        n = len(texts)
        probs = np.zeros((n, len(self.classes_)), dtype=np.float64)
        ar_idx = [i for i, t in enumerate(texts) if self._is_arabic(t)]
        lat_idx = [i for i, t in enumerate(texts) if not self._is_arabic(t)]

        if lat_idx:
            probs[lat_idx] = self._align_probs(self.latin_pipe_, [texts[i] for i in lat_idx])
        if ar_idx:
            ar_stemmed = [stem_arabic_for_tfidf(texts[i]) for i in ar_idx]
            probs[ar_idx] = self._align_probs(self.arabic_pipe_, ar_stemmed)
        return probs

    def predict(self, X: Any) -> np.ndarray:
        probs = self.predict_proba(X)
        return self.classes_[np.argmax(probs, axis=1)]
