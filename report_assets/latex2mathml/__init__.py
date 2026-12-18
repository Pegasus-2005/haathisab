from importlib import metadata

try:
    __version__ = metadata.version("latex2mathml")
except Exception:
    __version__ = "3.81.1"

from . import converter
