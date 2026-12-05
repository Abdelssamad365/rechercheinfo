"""REST API route modules for the Admin & Search Engine."""

from .routes_dataset import router as dataset_router
from .routes_eval import router as eval_router
from .routes_export import router as export_router
from .routes_index import router as index_router
from .routes_pipeline import router as pipeline_router
from .routes_search import router as search_router
from .routes_users import router as users_router

__all__ = [
    "dataset_router",
    "eval_router",
    "export_router",
    "index_router",
    "pipeline_router",
    "search_router",
    "users_router",
]
