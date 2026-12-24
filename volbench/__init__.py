"""Paired, date-balanced forecast comparisons. Standard library only."""

from .core import compare, paired_loss

__all__ = ["compare", "paired_loss"]
