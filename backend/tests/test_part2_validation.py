"""Mandatory Part 2 validation tests (§2.4.f) + auth/profile unit checks."""

import os
import sys
import unittest

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient
from core.evaluator import evaluate_ranked_query
from core.indexer import MultiModelIndex
from core.parser import Document
from core.pipeline import DynamicNLPPipeline
from core.search_engine import build_query_vector, execute_search, score_from_inverted_lists
from main import app


class TestPart2Validation(unittest.TestCase):
    """Exact verification against §2.4.f specification numbers."""

    def setUp(self):
        self.docs = {
            "1": Document("1", "Oil prices rise", "Oil prices rose as OPEC cut its output."),
            "2": Document("2", "", "OPEC meets; oil output is steady."),
            "3": Document("3", "", "Wheat prices fall."),
        }
        self.pipeline = DynamicNLPPipeline(
            ["tag_cleaning", "normalisation", "stopwords_removal", "stemming"]
        )
        self.corpus = {doc_id: self.pipeline.process(doc.full_text) for doc_id, doc in self.docs.items()}
        self.index = MultiModelIndex(idf_mode="log2", round_digits=None)
        self.index.build(self.corpus)
        self.query_raw = "OPEC oil prices"

    def _scores_by_doc(self, model_key: str, matching: str):
        q_tokens = self.pipeline.process(self.query_raw)
        q_vec, _ = build_query_vector(q_tokens, self.index, model_key)
        ranked = score_from_inverted_lists(q_vec, self.index, model_key, matching)
        return {doc_id: score for doc_id, score, _ in ranked}

    def test_validation_preprocessing_tokens(self):
        q_tokens = self.pipeline.process(self.query_raw)
        self.assertEqual(q_tokens, ["opec", "oil", "price"])
        self.assertEqual(
            self.corpus["1"],
            ["oil", "price", "rise", "oil", "price", "rose", "opec", "cut", "output"],
        )

    def test_validation_cosine_all_models(self):
        expected = {
            "bow": {"1": 0.6547, "2": 0.5164, "3": 0.3333},
            "f": {"1": 0.8006, "2": 0.5164, "3": 0.3333},
            "tf": {"1": 0.8006, "2": 0.5164, "3": 0.3333},
            "tfidf": {"1": 0.5101, "2": 0.2746, "3": 0.1458},
        }
        for model_key, exp_scores in expected.items():
            got = self._scores_by_doc(model_key, "cosine")
            for doc_id, exp_val in exp_scores.items():
                self.assertAlmostEqual(got[doc_id], exp_val, places=4, msg=f"{model_key} cosine d{doc_id}")

    def test_validation_dot_all_models(self):
        expected = {
            "bow": {"1": 3.0000, "2": 2.0000, "3": 1.0000},
            "f": {"1": 5.0000, "2": 2.0000, "3": 1.0000},
            "tf": {"1": 2.5000, "2": 2.0000, "3": 1.0000},
            "tfidf": {"1": 0.8555, "2": 0.6844, "3": 0.3422},
        }
        for model_key, exp_scores in expected.items():
            got = self._scores_by_doc(model_key, "dot")
            for doc_id, exp_val in exp_scores.items():
                self.assertAlmostEqual(got[doc_id], exp_val, places=4, msg=f"{model_key} dot d{doc_id}")

    def test_validation_tfidf_dice_jaccard_euclidean(self):
        expected = {
            "dice": {"1": 0.4543, "2": 0.1934, "3": 0.1070},
            "jaccard": {"1": 0.2939, "2": 0.1070, "3": 0.0566},
            "euclidean": {"1": 1.4336, "2": 2.3893, "3": 2.3893},
        }
        for matching, exp_scores in expected.items():
            got = self._scores_by_doc("tfidf", matching)
            for doc_id, exp_val in exp_scores.items():
                self.assertAlmostEqual(got[doc_id], exp_val, places=4, msg=f"tfidf {matching} d{doc_id}")

    def test_validation_td3_exercice2_evaluation(self):
        # 4 relevant docs: r1..r4
        rel = {"r1", "r2", "r3", "r4"}
        # System 1 = R N N R N N N N R R
        sys1 = ["r1", "n1", "n2", "r2", "n3", "n4", "n5", "n6", "r3", "r4"]
        ev1 = evaluate_ranked_query(sys1, rel)
        self.assertAlmostEqual(ev1["ap"], 0.5583, places=4)
        self.assertAlmostEqual(ev1["r_precision"], 0.50, places=4)

        # System 2 = N R N N R R R N N N
        sys2 = ["n1", "r1", "n2", "n3", "r2", "r3", "r4", "n4", "n5", "n6"]
        ev2 = evaluate_ranked_query(sys2, rel)
        self.assertAlmostEqual(ev2["ap"], 0.4929, places=4)
        self.assertAlmostEqual(ev2["r_precision"], 0.25, places=4)

    def test_boolean_and_tie_breaking_and_oov(self):
        res_and = execute_search(
            "OPEC oil unknownword",
            self.index,
            self.pipeline,
            self.docs,
            model="bow",
            matching="boolean_and",
            top_k=10,
        )
        self.assertEqual(res_and["oov_terms"], ["unknownword"])
        self.assertEqual([r["newid"] for r in res_and["results"]], ["1", "2"])


class TestPart2APIs(unittest.TestCase):
    """End-to-end tests for Search, Auth/Profile, and Evaluation APIs."""

    def test_search_auth_profile_and_eval_api(self):
        from core import users as users_mod

        pending_user = "unittest_pending_p2"
        validated_admin = "unittest_admin_p2"
        users_mod.ensure_default_admin()
        users_snapshot = users_mod._read_json(users_mod.USERS_FILE, {})
        users_snapshot[pending_user] = {
            "username": pending_user,
            "password_hash": users_mod._hash_password("secret123"),
            "role": "user",
            "validated": False,
            "created_at": "2026-12-07T00:00:00",
        }
        users_snapshot[validated_admin] = {
            "username": validated_admin,
            "password_hash": users_mod._hash_password("adminsecret123"),
            "role": "admin",
            "validated": True,
            "created_at": "2026-12-07T00:00:00",
        }
        users_mod._write_json(users_mod.USERS_FILE, users_snapshot)

        try:
            with TestClient(app) as client:
                cfg_resp = client.get("/api/search/config")
                self.assertEqual(cfg_resp.status_code, 200)
                self.assertIn("config", cfg_resp.json())

                # Guest search on 1,050-doc Part 2 index
                guest_q = client.post("/api/search/query", json={"query": "OPEC oil crude prices", "test_qid": "crude"})
                self.assertEqual(guest_q.status_code, 200)
                gq_data = guest_q.json()
                self.assertGreater(gq_data["total_hits"], 10)
                self.assertIsNotNone(gq_data["p_at_k"])
                self.assertIsNone(gq_data["history_id"])
                self.assertEqual(gq_data["role"], "guest")

                # Guest cannot access protected profile or admin endpoints
                self.assertEqual(client.get("/api/users/me").status_code, 401)
                self.assertEqual(client.get("/api/eval/summary").status_code, 401)

                # Public registration is disabled
                reg = client.post("/api/users/register", json={"username": "anyone", "password": "secret123"})
                self.assertEqual(reg.status_code, 403)

                # Unvalidated non-admin user in DB cannot log in (must enter as Guest)
                pending_login = client.post(
                    "/api/users/login",
                    json={"username": pending_user, "password": "secret123"},
                )
                self.assertEqual(pending_login.status_code, 403)

                # Validated admin in DB can log in with salted PBKDF2 hash verification
                login = client.post(
                    "/api/users/login",
                    json={"username": validated_admin, "password": "adminsecret123"},
                )
                self.assertEqual(login.status_code, 200)
                self.assertEqual(login.json()["role"], "admin")
                self.assertTrue(login.json()["validated"])
                token = login.json()["token"]
                headers = {"Authorization": f"Bearer {token}"}

                # Authenticated search -> relevance mark -> save -> download -> profile
                auth_q = client.post(
                    "/api/search/query",
                    json={"query": "acquisition merger takeover"},
                    headers=headers,
                )
                self.assertEqual(auth_q.status_code, 200)
                self.assertEqual(auth_q.json()["role"], "admin")
                hid = auth_q.json()["history_id"]
                self.assertIsNotNone(hid)
                first_doc = auth_q.json()["results"][0]["newid"]

                rel = client.post(
                    f"/api/users/history/{hid}/relevance",
                    json={"newid": first_doc, "relevant": True},
                    headers=headers,
                )
                self.assertEqual(rel.status_code, 200)
                self.assertIn(first_doc, rel.json()["profile"]["relevant_docs"])

                save_r = client.post(f"/api/users/history/{hid}/save", headers=headers)
                self.assertEqual(save_r.status_code, 200)
                self.assertTrue(save_r.json()["entry"]["saved"])

                dl_r = client.get(f"/api/users/history/{hid}/download?fmt=csv", headers=headers)
                self.assertEqual(dl_r.status_code, 200)
                self.assertIn("newid", dl_r.text)

                me_r = client.get("/api/users/me", headers=headers)
                self.assertEqual(me_r.status_code, 200)
                self.assertEqual(me_r.json()["user"], validated_admin)
                self.assertEqual(me_r.json()["role"], "admin")
                self.assertGreater(len(me_r.json()["profile"]["term_weights"]), 0)

                ev_r = client.get("/api/eval/summary", headers=headers)
                self.assertEqual(ev_r.status_code, 200)
                self.assertTrue(ev_r.json()["has_summary"])

                # Logout revokes token
                client.post("/api/users/logout", headers=headers)
                self.assertEqual(client.get("/api/users/me", headers=headers).status_code, 401)
        finally:
            # Clean up test user artifacts
            u_data = users_mod._read_json(users_mod.USERS_FILE, {})
            changed = False
            for uname in (pending_user, validated_admin):
                if uname in u_data:
                    del u_data[uname]
                    changed = True
                p_path = users_mod._profile_path(uname)
                if os.path.isfile(p_path):
                    os.remove(p_path)
            if changed:
                users_mod._write_json(users_mod.USERS_FILE, u_data)


if __name__ == "__main__":
    unittest.main()
