"""Deterministic unit tests for consumers of the canonical knowledge RPC."""
from __future__ import annotations

import unittest
import sys
from pathlib import Path
from unittest.mock import patch

import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))

import evaluate_recommender
import train_recommender


class KnowledgeRecommenderTests(unittest.TestCase):
    def test_training_uses_scores_and_eligibility_from_rpc(self) -> None:
        rows=[{"game_id":"b","score":2.0},{"game_id":"c","score":5.0}]
        with patch.object(train_recommender,"rpc",return_value=rows) as mocked:
            scores,eligible=train_recommender.knowledge_for_user("user-1",["a","b","c"])
        np.testing.assert_allclose(scores,np.asarray([0.0,0.4,1.0]))
        self.assertEqual(eligible,{"b","c"})
        self.assertTrue(mocked.call_args.args[1]["apply_user_exclusions"])

    def test_evaluation_passes_temporal_cutoff_without_current_exclusions(self) -> None:
        rows=[{"game_id":"a","score":3.0}]
        with patch.object(evaluate_recommender,"rpc",return_value=rows) as mocked:
            scores,eligible=evaluate_recommender.knowledge_scores_at(
                "user-1","2026-07-01T00:00:00+00:00",["a","b"]
            )
        np.testing.assert_allclose(scores,np.asarray([1.0,0.0]))
        self.assertEqual(eligible,{"a"})
        payload=mocked.call_args.args[1]
        self.assertEqual(payload["preference_cutoff"],"2026-07-01T00:00:00+00:00")
        self.assertFalse(payload["apply_user_exclusions"])

    def test_ineligible_games_cannot_enter_top_k(self) -> None:
        scores=np.asarray([0.2,0.9,0.7])
        self.assertEqual(evaluate_recommender.top_k(scores,{1},2),[2,0])


if __name__=="__main__":unittest.main()
