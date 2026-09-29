import math
from datetime import datetime, timezone, timedelta
import pytest
from fastapi.testclient import TestClient

from core.carrier_ranker import (
    calculate_cost_score,
    calculate_recency_weight,
    aggregate_carrier_metrics,
    evaluate_anti_starvation,
    rank_carriers,
)
from main import app


def test_calculate_cost_score():
    target = 1000.0
    # Meets target -> 100.0
    assert calculate_cost_score(1000.0, target) == 100.0
    assert calculate_cost_score(850.0, target) == 100.0

    # 120% target -> 50.0
    assert calculate_cost_score(1200.0, target) == 50.0

    # 140% target -> 0.0
    assert calculate_cost_score(1400.0, target) == 0.0

    # > 140% target -> 0.0
    assert calculate_cost_score(1550.0, target) == 0.0

    # Missing target -> 75.0 neutral
    assert calculate_cost_score(1100.0, None) == 75.0
    assert calculate_cost_score(1100.0, 0.0) == 75.0


def test_calculate_recency_weight():
    now = datetime(2026, 9, 27, 12, 0, 0, tzinfo=timezone.utc)

    # 0 days old -> weight 1.0
    assert calculate_recency_weight(now, now) == 1.0

    # 45 days old -> half life (~0.50)
    w_45 = calculate_recency_weight(now - timedelta(days=45), now)
    assert abs(w_45 - 0.50) < 0.01

    # 90 days old -> quarter life (~0.25)
    w_90 = calculate_recency_weight(now - timedelta(days=90), now)
    assert abs(w_90 - 0.25) < 0.01

    # 91 days old -> outside 90d window, 0.0
    w_91 = calculate_recency_weight(now - timedelta(days=91), now)
    assert w_91 == 0.0


def test_cold_start_neutral_prior():
    candidate = {"carrier_id": "c-new", "quoted_rate_eur": 1000.0}
    metrics = aggregate_carrier_metrics(candidate, raw_events=[], eval_timestamp="2026-09-27T12:00:00Z")

    assert metrics["on_time_score"] == 75.0
    assert metrics["acceptance_score"] == 75.0
    assert metrics["disqualified"] is False
    assert metrics["disqualification_reason"] is None


def test_sla_disqualification():
    eval_ts = "2026-09-27T12:00:00Z"

    # Carrier with 10 tenders, high acceptance (90%), but 40% OTD
    events_low_otd = [
        {"carrier_id": "c-low-otd", "event_type": "tender_accepted", "timestamp": "2026-09-20T10:00:00Z"}
        for _ in range(9)
    ] + [
        {"carrier_id": "c-low-otd", "event_type": "tender_declined", "timestamp": "2026-09-20T11:00:00Z"}
    ] + [
        {"carrier_id": "c-low-otd", "event_type": "delivery", "on_time": True, "timestamp": "2026-09-21T10:00:00Z"}
        for _ in range(4)
    ] + [
        {"carrier_id": "c-low-otd", "event_type": "delivery", "on_time": False, "timestamp": "2026-09-22T10:00:00Z"}
        for _ in range(6)
    ]

    candidate = {"carrier_id": "c-low-otd", "quoted_rate_eur": 1000.0}
    res = aggregate_carrier_metrics(candidate, events_low_otd, eval_timestamp=eval_ts)
    assert res["disqualified"] is True
    assert res["disqualification_reason"] == "SLA_LOW_OTD"

    # Below 5 tenders threshold -> not disqualified even if 0% acceptance
    events_few = [
        {"carrier_id": "c-few", "event_type": "tender_declined", "timestamp": "2026-09-20T10:00:00Z"}
        for _ in range(3)
    ]
    candidate_few = {"carrier_id": "c-few", "quoted_rate_eur": 1000.0}
    res_few = aggregate_carrier_metrics(candidate_few, events_few, eval_timestamp=eval_ts)
    assert res_few["disqualified"] is False


def test_corridor_credibility_blending():
    eval_ts = "2026-09-27T12:00:00Z"
    corridor = "DE-FR"

    # Carrier has 5 corridor deliveries (100% on-time on corridor)
    events = [
        {"carrier_id": "c-lane", "event_type": "delivery", "on_time": True, "lane": "DE-FR", "timestamp": "2026-09-25T10:00:00Z"}
        for _ in range(5)
    ] + [
        # And 5 other deliveries (0% on-time globally outside lane)
        {"carrier_id": "c-lane", "event_type": "delivery", "on_time": False, "lane": "DE-PL", "timestamp": "2026-09-25T10:00:00Z"}
        for _ in range(5)
    ]

    candidate = {"carrier_id": "c-lane", "quoted_rate_eur": 1000.0}
    res = aggregate_carrier_metrics(candidate, events, corridor=corridor, eval_timestamp=eval_ts)
    # With 5 lane loads, lane_weight = min(5/5, 1) = 1.0 -> 100% lane score used
    assert res["on_time_score"] > 85.0
    assert res["metrics_summary"]["lane_experience_count"] == 5


def test_deterministic_tiebreaker():
    # Two carriers with identical quotes and stats: tiebreaker chooses lower rate or volume
    req = {
        "load_id": "load-tie-1",
        "target_rate_eur": 1000.0,
        "candidates": [
            {
                "carrier_id": "c-1",
                "quoted_rate_eur": 1000.0,
                "lifetime_volume": 10,
                "onboarded_at": "2026-01-01T00:00:00Z",
            },
            {
                "carrier_id": "c-2",
                "quoted_rate_eur": 1000.0,
                "lifetime_volume": 25,  # Higher volume breaks tie
                "onboarded_at": "2026-02-01T00:00:00Z",
            },
        ],
        "epsilon": 0.0,  # Disable exploration to isolate tiebreaker
    }

    res = rank_carriers(req)
    ranked = res["ranked_carriers"]
    assert len(ranked) == 2
    assert ranked[0]["carrier_id"] == "c-2"
    assert ranked[0]["rank"] == 1
    assert ranked[1]["carrier_id"] == "c-1"
    assert ranked[1]["rank"] == 2


def test_anti_starvation_exploration():
    # Force exploration by setting epsilon = 1.0
    req = {
        "load_id": "load-explore-1",
        "target_rate_eur": 1000.0,
        "epsilon": 1.0,
        "seed": "fixed-test-seed",
        "candidates": [
            {
                "carrier_id": "c-veteran",
                "quoted_rate_eur": 950.0,
                "lifetime_volume": 100,
                "last_tendered_at": "2026-09-27T08:00:00Z",
            },
            {
                "carrier_id": "c-starved",
                "quoted_rate_eur": 1100.0,
                "lifetime_volume": 1,  # Under 5 lifetime loads -> starved
                "last_tendered_at": None,
            },
        ],
    }

    res = rank_carriers(req)
    assert res["exploration_triggered"] is True
    ranked = res["ranked_carriers"]
    # Starved carrier is elevated to rank 1
    assert ranked[0]["carrier_id"] == "c-starved"
    assert ranked[0]["rank"] == 1
    assert ranked[0]["is_exploration"] is True

    # Veteran follows at rank 2
    assert ranked[1]["carrier_id"] == "c-veteran"
    assert ranked[1]["rank"] == 2
    assert ranked[1]["is_exploration"] is False


def test_fastapi_rank_carriers_endpoint():
    client = TestClient(app)
    payload = {
        "load_id": "load-api-test-01",
        "target_rate_eur": 1200.0,
        "corridor": "DE-FR",
        "candidates": [
            {
                "carrier_id": "carrier-a",
                "carrier_name": "Alpha Freight",
                "scac": "ALPH",
                "quoted_rate_eur": 1150.0,
                "lifetime_volume": 40,
            },
            {
                "carrier_id": "carrier-b",
                "carrier_name": "Beta Haulage",
                "scac": "BETA",
                "quoted_rate_eur": 1350.0,
                "lifetime_volume": 20,
            },
        ],
        "weight_on_time": 0.40,
        "weight_acceptance": 0.35,
        "weight_cost": 0.25,
        "epsilon": 0.0,
    }

    response = client.post("/rank-carriers", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["load_id"] == "load-api-test-01"
    assert "ranked_carriers" in data
    assert len(data["ranked_carriers"]) == 2
    assert data["ranked_carriers"][0]["rank"] == 1
    assert data["ranked_carriers"][1]["rank"] == 2
    assert "sub_scores" in data["ranked_carriers"][0]
