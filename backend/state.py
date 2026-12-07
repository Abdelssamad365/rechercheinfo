"""Centralized in-memory state for the Admin & Search Engine API."""

import os
from typing import Any, Dict, List, Optional, Tuple
from core.indexer import MultiModelIndex
from core.parser import Document, parse_document_file
from core.pipeline import DynamicNLPPipeline
from core.search_engine import load_search_config
from core.storage import load_classes_json, load_index_from_disk


SAMPLE_FILE_PATH = os.path.join(
    os.path.dirname(__file__), "data", "samples", "reuters_sample.sgm"
)
SAMPLE_DATASET_NAME = "Reuters-21578 Sample (20 Documents)"

PART2_FILE_PATH = os.path.join(
    os.path.dirname(__file__), "data", "samples", "reuters_part2_1000.sgm"
)
PART2_DATASET_NAME = "Reuters-21578 Part 2 Benchmark (1,050 Docs)"


class AppState:
    """Holds the active Admin collection/index AND Search Portal index/corpus."""

    def __init__(self):
        self.documents: List[Document] = []
        self.full_documents: List[Document] = []
        self.base_dataset_name: str = "None"
        self.docs_by_id: Dict[str, Document] = {}
        self.current_dataset_name: str = "None"
        self.active_pipeline: DynamicNLPPipeline = DynamicNLPPipeline()
        self.current_index: Optional[MultiModelIndex] = None
        self.latest_metrics: Dict[str, Any] = {}
        self.last_execution_time_ms: float = 0.0
        self.total_tokens_processed: int = 0

        # Dedicated Search & Evaluation context (auto-hydrated from search_config.json)
        self.search_index: Optional[MultiModelIndex] = None
        self.search_index_name: str = ""
        self.search_pipeline: DynamicNLPPipeline = DynamicNLPPipeline()
        self.search_docs_by_id: Dict[str, Document] = {}
        self.classes_map: Dict[str, List[str]] = {}

    def set_documents(
        self,
        docs: List[Document],
        dataset_name: str = "Uploaded Dataset",
        full_docs: Optional[List[Document]] = None,
        base_name: Optional[str] = None,
    ) -> None:
        """Replaces the active corpus and clears any previously generated index."""
        self.full_documents = list(full_docs) if full_docs is not None else list(docs)
        self.base_dataset_name = base_name or dataset_name
        self.documents = docs
        self.docs_by_id = {str(d.doc_id): d for d in docs}
        self.current_dataset_name = dataset_name
        self.current_index = None
        self.latest_metrics = {}
        self.last_execution_time_ms = 0.0
        self.total_tokens_processed = 0

    def apply_document_limit(self, limit: Optional[int] = None) -> List[Document]:
        """Slices the full loaded collection to at most `limit` documents (or restores all)."""
        source = self.full_documents or self.documents
        if not source:
            raise ValueError("No documents are currently loaded.")
        if limit is not None and limit >= 1 and limit < len(source):
            sliced = source[:limit]
            name = f"{self.base_dataset_name} ({len(sliced)} of {len(source)} Docs)"
        else:
            sliced = list(source)
            name = self.base_dataset_name
        self.set_documents(sliced, name, full_docs=source, base_name=self.base_dataset_name)
        return sliced

    def load_sample_dataset(self, limit: Optional[int] = None) -> List[Document]:
        """Loads and parses the built-in 20-document Reuters-21578 SGML sample (optionally limited)."""
        if not os.path.isfile(SAMPLE_FILE_PATH):
            raise FileNotFoundError(f"Sample dataset missing at {SAMPLE_FILE_PATH}")

        with open(SAMPLE_FILE_PATH, "r", encoding="utf-8", errors="ignore") as f:
            all_docs = parse_document_file(f.read(), "reuters_sample.sgm")

        if limit is not None and limit >= 1 and limit < len(all_docs):
            docs = all_docs[:limit]
            name = f"Reuters-21578 Sample ({len(docs)} of {len(all_docs)} Docs)"
        else:
            docs = all_docs
            name = SAMPLE_DATASET_NAME

        self.set_documents(docs, name, full_docs=all_docs, base_name=SAMPLE_DATASET_NAME)
        return docs

    def load_part2_dataset(self, limit: Optional[int] = None) -> List[Document]:
        """Loads the 1,050-document Part 2 Reuters-21578 working corpus (optionally limited)."""
        if not os.path.isfile(PART2_FILE_PATH):
            raise FileNotFoundError(f"Part 2 dataset missing at {PART2_FILE_PATH}")

        with open(PART2_FILE_PATH, "r", encoding="utf-8", errors="ignore") as f:
            all_docs = parse_document_file(f.read(), "reuters_part2_1000.sgm")

        if limit is not None and limit >= 1 and limit < len(all_docs):
            docs = all_docs[:limit]
            name = f"Reuters-21578 Part 2 ({len(docs)} of {len(all_docs)} Docs)"
        else:
            docs = all_docs
            name = PART2_DATASET_NAME

        self.set_documents(docs, name, full_docs=all_docs, base_name=PART2_DATASET_NAME)
        return docs

    def set_index(
        self,
        index: MultiModelIndex,
        metrics: Dict[str, Any],
        execution_time_ms: float = 0.0,
        total_tokens: int = 0,
    ) -> None:
        """Stores a newly built or restored index along with its RAM metrics."""
        self.current_index = index
        self.latest_metrics = metrics
        self.last_execution_time_ms = execution_time_ms
        self.total_tokens_processed = total_tokens

    def get_document_by_id(self, doc_id: str) -> Optional[Document]:
        """Finds a document in the active or search corpus by its string ID."""
        target = str(doc_id)
        return self.docs_by_id.get(target) or self.search_docs_by_id.get(target)

    def ensure_search_ready(self, force_reload_index: bool = False) -> Tuple[MultiModelIndex, DynamicNLPPipeline, Dict[str, Document]]:
        """Ensures `search_index`, `search_pipeline`, and `search_docs_by_id` are loaded."""
        if not self.classes_map:
            self.classes_map = load_classes_json()

        cfg = load_search_config()
        target_name = cfg["index_name"]

        if force_reload_index or self.search_index is None or self.search_index_name != target_name:
            loaded_idx, meta = load_index_from_disk(target_name)
            if loaded_idx is not None:
                self.search_index = loaded_idx
                self.search_index_name = target_name
                steps = meta.get("pipeline_steps") or self.active_pipeline.step_order
                self.search_pipeline = DynamicNLPPipeline(steps)
            elif self.current_index is not None:
                self.search_index = self.current_index
                self.search_index_name = "active_memory"
                self.search_pipeline = DynamicNLPPipeline(self.active_pipeline.step_order)
            else:
                raise FileNotFoundError(
                    f"No index available ('{target_name}' not found and no active index in memory)."
                )

        # Ensure document texts are available for snippets & titles
        if not self.search_docs_by_id:
            if os.path.isfile(PART2_FILE_PATH):
                with open(PART2_FILE_PATH, "r", encoding="utf-8", errors="ignore") as f:
                    p2_docs = parse_document_file(f.read(), "reuters_part2_1000.sgm")
                self.search_docs_by_id = {str(d.doc_id): d for d in p2_docs}
            for doc in self.documents:
                self.search_docs_by_id.setdefault(str(doc.doc_id), doc)

        return self.search_index, self.search_pipeline, self.search_docs_by_id


state = AppState()
