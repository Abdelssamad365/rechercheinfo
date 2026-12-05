"""Builds the Part 2 working corpus (>= 1,000 Reuters-21578 documents across 10 classes).

Outputs:
  - backend/data/samples/reuters_part2_1000.sgm
  - backend/data/saved_indexes/classes.json
  - backend/data/eval/qrels.txt
  - backend/data/eval/queries.json
"""

import ast
import collections
import csv
import json
import os
from typing import Dict, List, Set

CSV_PATH = r"C:\Users\benzm\OneDrive\Bureau\RI\archive (2)\reuters21578_news.csv"

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SGM_OUT = os.path.join(BACKEND_DIR, "data", "samples", "reuters_part2_1000.sgm")
CLASSES_OUT = os.path.join(BACKEND_DIR, "data", "saved_indexes", "classes.json")
EVAL_DIR = os.path.join(BACKEND_DIR, "data", "eval")
QRELS_OUT = os.path.join(EVAL_DIR, "qrels.txt")
QUERIES_OUT = os.path.join(EVAL_DIR, "queries.json")

TARGET_CLASSES: List[str] = [
    "earn",
    "acq",
    "money-fx",
    "grain",
    "crude",
    "trade",
    "interest",
    "ship",
    "wheat",
    "corn",
]

# Frozen Q-nom and Q-desc benchmark queries (derived from Reuters-21578 category descriptions)
FROZEN_QUERIES: List[Dict[str, str]] = [
    {
        "qid": "earn",
        "q_nom": "earn",
        "q_desc": "corporate earnings quarterly profit dividend revenue share",
    },
    {
        "qid": "acq",
        "q_nom": "acq",
        "q_desc": "acquisition merger takeover buyout stake shares",
    },
    {
        "qid": "money-fx",
        "q_nom": "money-fx",
        "q_desc": "foreign exchange currency dollar yen central bank",
    },
    {
        "qid": "grain",
        "q_nom": "grain",
        "q_desc": "grain harvest agriculture crop cereal exports",
    },
    {
        "qid": "crude",
        "q_nom": "crude",
        "q_desc": "crude oil petroleum opec barrel refinery prices",
    },
    {
        "qid": "trade",
        "q_nom": "trade",
        "q_desc": "international trade deficit tariff import export surplus",
    },
    {
        "qid": "interest",
        "q_nom": "interest",
        "q_desc": "interest rate federal reserve discount prime lending",
    },
    {
        "qid": "ship",
        "q_nom": "ship",
        "q_desc": "shipping vessel tanker port cargo maritime freight",
    },
    {
        "qid": "wheat",
        "q_nom": "wheat",
        "q_desc": "wheat flour winter spring harvest export bushel",
    },
    {
        "qid": "corn",
        "q_nom": "corn",
        "q_desc": "corn maize feed grain bushel crop",
    },
]


def _escape_sgml_text(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def _parse_topics(raw_topics: str) -> List[str]:
    if not raw_topics or raw_topics.strip() in ("", "[]"):
        return []
    try:
        parsed = ast.literal_eval(raw_topics)
        if isinstance(parsed, list):
            return [str(t).strip() for t in parsed if str(t).strip()]
    except Exception:
        pass
    cleaned = raw_topics.replace("[", "").replace("]", "").replace("'", "").replace('"', "")
    return [t.strip() for t in cleaned.split(",") if t.strip()]


def build_corpus(target_per_class: int = 115, min_total_docs: int = 1050) -> None:
    if not os.path.isfile(CSV_PATH):
        raise FileNotFoundError(f"Source CSV not found: {CSV_PATH}")

    target_set: Set[str] = set(TARGET_CLASSES)
    candidates_by_class: Dict[str, List[Dict]] = {c: [] for c in TARGET_CLASSES}
    all_eligible: List[Dict] = []

    with open(CSV_PATH, "r", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader:
            topics = _parse_topics(row.get("topics", ""))
            matched = [t for t in topics if t in target_set]
            if not matched:
                continue

            new_id = str(row.get("newID", "")).strip()
            title = (row.get("title") or "").strip()
            body = (row.get("topic_body") or "").strip()
            if not new_id or (not title and not body):
                continue

            record = {
                "newid": new_id,
                "oldid": str(row.get("oldID", "")).strip() or "0",
                "split": (row.get("data_split") or "TRAIN").strip().upper(),
                "date": (row.get("document_date") or "").strip(),
                "dateline": (row.get("dateline") or "").strip(),
                "title": title,
                "body": body,
                "topics": topics,
            }
            all_eligible.append(record)
            for c in matched:
                candidates_by_class[c].append(record)

    # Select balanced subset starting from rarest target class so each gets >= 100 docs
    selected: Dict[str, Dict] = {}
    class_counts: collections.Counter = collections.Counter()
    ordered_classes = sorted(TARGET_CLASSES, key=lambda c: len(candidates_by_class[c]))

    for cls in ordered_classes:
        for rec in candidates_by_class[cls]:
            if class_counts[cls] >= target_per_class:
                break
            nid = rec["newid"]
            if nid not in selected:
                selected[nid] = rec
                for t in rec["topics"]:
                    if t in target_set:
                        class_counts[t] += 1

    # Top up to min_total_docs if needed
    if len(selected) < min_total_docs:
        for rec in all_eligible:
            if len(selected) >= min_total_docs:
                break
            nid = rec["newid"]
            if nid not in selected:
                selected[nid] = rec
                for t in rec["topics"]:
                    if t in target_set:
                        class_counts[t] += 1

    ordered_docs = sorted(selected.values(), key=lambda r: int(r["newid"]) if r["newid"].isdigit() else 0)

    os.makedirs(os.path.dirname(SGM_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(CLASSES_OUT), exist_ok=True)
    os.makedirs(EVAL_DIR, exist_ok=True)

    # 1. Write SGML file
    with open(SGM_OUT, "w", encoding="utf-8") as f:
        f.write('<!DOCTYPE lewis SYSTEM "lewis.dtd">\n')
        for rec in ordered_docs:
            topics_xml = "".join(f"<D>{_escape_sgml_text(t)}</D>" for t in rec["topics"])
            split_attr = rec["split"] if rec["split"] in ("TRAIN", "TEST", "NOT-USED") else "TRAIN"
            f.write(
                f'<REUTERS TOPICS="YES" LEWISSPLIT="{split_attr}" '
                f'OLDID="{rec["oldid"]}" NEWID="{rec["newid"]}">\n'
            )
            if rec["date"]:
                f.write(f"<DATE>{_escape_sgml_text(rec['date'])}</DATE>\n")
            f.write(f"<TOPICS>{topics_xml}</TOPICS>\n")
            f.write("<TEXT>&#2;\n")
            if rec["title"]:
                f.write(f"<TITLE>{_escape_sgml_text(rec['title'])}</TITLE>\n")
            if rec["dateline"]:
                f.write(f"<DATELINE>{_escape_sgml_text(rec['dateline'])}</DATELINE>\n")
            f.write(f"<BODY>{_escape_sgml_text(rec['body'])}\n</BODY>\n")
            f.write("</TEXT>\n</REUTERS>\n")

    # 2. Write classes.json
    classes_map = {rec["newid"]: rec["topics"] for rec in ordered_docs}
    with open(CLASSES_OUT, "w", encoding="utf-8") as f:
        json.dump(classes_map, f, indent=2)

    # 3. Write TREC qrels.txt
    qrel_lines = 0
    with open(QRELS_OUT, "w", encoding="utf-8") as f:
        for cls in TARGET_CLASSES:
            for rec in ordered_docs:
                if cls in rec["topics"]:
                    f.write(f"{cls} 0 {rec['newid']} 1\n")
                    qrel_lines += 1

    # 4. Write frozen queries.json
    with open(QUERIES_OUT, "w", encoding="utf-8") as f:
        json.dump(
            {
                "target_classes": TARGET_CLASSES,
                "queries": FROZEN_QUERIES,
            },
            f,
            indent=2,
        )

    print(f"Built corpus: {len(ordered_docs)} unique documents -> {SGM_OUT}")
    print(f"Exported classes.json ({len(classes_map)} entries) -> {CLASSES_OUT}")
    print(f"Exported qrels.txt ({qrel_lines} relevance judgments) -> {QRELS_OUT}")
    print(f"Exported frozen queries.json -> {QUERIES_OUT}")
    print("Target class counts:")
    for cls in TARGET_CLASSES:
        print(f"  {cls:10s}: {class_counts[cls]}")


if __name__ == "__main__":
    build_corpus()
