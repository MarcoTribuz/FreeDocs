"""What a stretch of an Office document's extracted text is, for the preview.

Its own module because it needs both locator kinds: ``AttributeLocator`` from
``common`` and ``ImageLocator`` from ``media``, which imports ``common``.
"""

from __future__ import annotations

from ...core.stream import Anchor
from .common import AttributeLocator, is_drawing_properties
from .media import ImageLocator

#: A drawing's own attributes, named for the reader. ``title`` is the alt text's
#: title and reads as alt text; ``name`` is the selection pane's label.
_DRAWING_ROLES = {"descr": "alt-text", "title": "alt-text", "name": "shape-name"}


def ooxml_anchor_role(anchor: Anchor) -> str | None:
    """The ``ANCHOR_ROLES`` entry for one anchor of a docx, pptx or xlsx."""
    locator = anchor.locator
    if isinstance(locator, ImageLocator):
        return "picture"
    if isinstance(locator, AttributeLocator):
        if is_drawing_properties(locator.element):
            return _DRAWING_ROLES.get(locator.name)
        if locator.name == "Target":
            return "link"
        if locator.name == "name":
            return "structure-name"
    return None
