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

    def set_documents(self, docs: List[Document], dataset_name: str = "Uploaded Dataset") -> None:
        """Replaces the active corpus and clears any previously generated index."""
        self.documents = docs
        self.docs_by_id = {str(d.doc_id): d for d in docs}
        self.current_dataset_name = dataset_name
        self.current_index = None
        self.latest_metrics = {}
        self.last_execution_time_ms = 0.0
        self.total_tokens_processed = 0

    def load_sample_dataset(self) -> List[Document]:
        """Loads and parses the built-in 20-document Reuters-21578 SGML sample."""
        if not os.path.isfile(SAMPLE_FILE_PATH):
            raise FileNotFoundError(f"Sample dataset missing at {SAMPLE_FILE_PATH}")

        with open(SAMPLE_FILE_PATH, "r", encoding="utf-8", errors="ignore") as f:
            docs = parse_document_file(f.read(), "reuters_sample.sgm")

        self.set_documents(docs, SAMPLE_DATASET_NAME)
        return docs

    def load_part2_dataset(self) -> List[Document]:
        """Loads the 1,050-document Part 2 Reuters-21578 working corpus."""
        if not os.path.isfile(PART2_FILE_PATH):
            raise FileNotFoundError(f"Part 2 dataset missing at {PART2_FILE_PATH}")

        with open(PART2_FILE_PATH, "r", encoding="utf-8", errors="ignore") as f:
            docs = parse_document_file(f.read(), "reuters_part2_1000.sgm")

        self.set_documents(docs, PART2_DATASET_NAME)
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
