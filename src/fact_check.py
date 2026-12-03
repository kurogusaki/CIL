import re
import unicodedata
from dataclasses import dataclass
from typing import Iterable


@dataclass(frozen=True)
class FactCheckResult:
    supported: bool
    supported_claims: list[str]
    unsupported_claims: list[str]


def _normalize(text: str) -> str:
    normalized = unicodedata.normalize("NFKC", text).casefold()
    return " ".join(re.findall(r"[^\W_]+", normalized))


def fact_check_claims(claims: Iterable[str], evidence: Iterable[str]) -> FactCheckResult:
    normalized_evidence = [
        f" {_normalize(item)} "
        for item in evidence
        if item and _normalize(item)
    ]
    supported_claims = []
    unsupported_claims = []

    for claim in claims:
        normalized_claim = _normalize(claim)
        if normalized_claim and any(
            f" {normalized_claim} " in source
            for source in normalized_evidence
        ):
            supported_claims.append(claim)
        else:
            unsupported_claims.append(claim)

    return FactCheckResult(
        supported=not unsupported_claims,
        supported_claims=supported_claims,
        unsupported_claims=unsupported_claims,
    )
