import pytest
from core.bundler import apply_insertion, build_bundles
from core.cost import DEFAULT_BASE_COST_PER_KM


def test_apply_insertion_same_leg():
    stops = [
        {"lat": 46.0, "lng": 14.0, "name": "Stop 0"},
        {"lat": 48.0, "lng": 14.0, "name": "Stop 1"},
    ]
    legs = [{"spare_weight_kg": 24000.0, "spare_pallets": 33.0, "spare_volume_m3": 90.0}]
    p_stop = {"lat": 46.5, "lng": 14.0, "name": "Pickup P"}
    d_stop = {"lat": 47.5, "lng": 14.0, "name": "Dropoff D"}

    new_stops, new_legs = apply_insertion(
        stops=stops,
        legs=legs,
        pickup_stop=p_stop,
        dropoff_stop=d_stop,
        p_idx=0,
        d_idx=0,
        weight_kg=1000.0,
        pallets=1.0,
        volume_m3=1.0,
    )

    assert len(new_stops) == 4
    assert len(new_legs) == 3
    assert new_legs[0]["spare_weight_kg"] == 24000.0
    assert new_legs[1]["spare_weight_kg"] == 23000.0
    assert new_legs[2]["spare_weight_kg"] == 24000.0


def test_apply_insertion_diff_leg():
    stops = [
        {"lat": 46.0, "lng": 14.0, "name": "Stop 0"},
        {"lat": 47.0, "lng": 14.0, "name": "Stop 1"},
        {"lat": 48.0, "lng": 14.0, "name": "Stop 2"},
    ]
    legs = [
        {"spare_weight_kg": 24000.0, "spare_pallets": 33.0, "spare_volume_m3": 90.0},
        {"spare_weight_kg": 24000.0, "spare_pallets": 33.0, "spare_volume_m3": 90.0},
    ]
    p_stop = {"lat": 46.5, "lng": 14.0, "name": "Pickup P"}
    d_stop = {"lat": 47.5, "lng": 14.0, "name": "Dropoff D"}

    new_stops, new_legs = apply_insertion(
        stops=stops,
        legs=legs,
        pickup_stop=p_stop,
        dropoff_stop=d_stop,
        p_idx=0,
        d_idx=1,
        weight_kg=1000.0,
        pallets=1.0,
        volume_m3=1.0,
    )

    assert len(new_stops) == 5
    assert len(new_legs) == 4
    assert new_legs[0]["spare_weight_kg"] == 24000.0
    assert new_legs[1]["spare_weight_kg"] == 23000.0
    assert new_legs[2]["spare_weight_kg"] == 23000.0
    assert new_legs[3]["spare_weight_kg"] == 24000.0


def test_build_bundles_overlap_enforcement():
    # Truck total capacity is 24,000 kg.
    # Seed uses 10,000 kg along the whole 45.0 -> 48.0 corridor (leaving 14,000 kg spare).
    seed = {
        "id": "seed-1",
        "pickup": {"lat": 45.0, "lng": 14.0},
        "dropoff": {"lat": 48.0, "lng": 14.0},
        "weight_kg": 10000.0,
        "pallets": 10.0,
        "volume_m3": 30.0,
        "rate_eur": 1500.0,
    }
    # Candidate A takes 10,000 kg from 45.5 to 47.5 (leaving only 4,000 kg spare between 45.5 and 47.5)
    cand_a = {
        "id": "cand-a",
        "pickup": {"lat": 45.5, "lng": 14.0},
        "dropoff": {"lat": 47.5, "lng": 14.0},
        "weight_kg": 10000.0,
        "pallets": 10.0,
        "volume_m3": 30.0,
        "rate_eur": 900.0,
    }
    # Candidate B also wants 10,000 kg from 46.0 to 47.0 (overlapping where only 4,000 kg is spare)
    cand_b = {
        "id": "cand-b",
        "pickup": {"lat": 46.0, "lng": 14.0},
        "dropoff": {"lat": 47.0, "lng": 14.0},
        "weight_kg": 10000.0,
        "pallets": 10.0,
        "volume_m3": 30.0,
        "rate_eur": 800.0,
    }

    bundles = build_bundles([seed, cand_a, cand_b])
    # Ensure no bundle contains all three shipments because cand_a and cand_b overlap beyond spare capacity
    for b in bundles:
        assert not (
            "seed-1" in b["shipment_ids"]
            and "cand-a" in b["shipment_ids"]
            and "cand-b" in b["shipment_ids"]
        ), "Overlapping capacity violation: seed-1, cand-a, and cand-b should not all co-exist in one bundle"


def test_build_bundles_seed_selection():
    p_short = {
        "id": "short-1",
        "pickup": {"lat": 46.0, "lng": 14.0},
        "dropoff": {"lat": 46.5, "lng": 14.0},
        "weight_kg": 1000.0,
        "rate_eur": 300.0,
    }
    p_long = {
        "id": "long-1",
        "pickup": {"lat": 45.0, "lng": 14.0},
        "dropoff": {"lat": 49.0, "lng": 14.0},
        "weight_kg": 2000.0,
        "rate_eur": 1800.0,
    }
    p_medium = {
        "id": "medium-1",
        "pickup": {"lat": 46.0, "lng": 14.0},
        "dropoff": {"lat": 47.5, "lng": 14.0},
        "weight_kg": 1500.0,
        "rate_eur": 800.0,
    }

    bundles = build_bundles([p_short, p_long, p_medium])
    assert len(bundles) >= 1
    # The first bundle should be seeded by the longest route (long-1)
    first_bundle = bundles[0]
    assert "long-1" in first_bundle["shipment_ids"]
    assert first_bundle["stops"][0]["lat"] == p_long["pickup"]["lat"]


def test_build_bundles_greedy_generation():
    partials = [
        {
            "id": "corridor-seed",
            "pickup": {"lat": 45.0, "lng": 14.0},
            "dropoff": {"lat": 49.0, "lng": 14.0},
            "weight_kg": 2000.0,
            "pallets": 2.0,
            "volume_m3": 5.0,
            "rate_eur": 1500.0,
            "temp_regime": "ambient",
        }
    ]
    for i in range(1, 10):
        partials.append(
            {
                "id": f"shipment-{i}",
                "pickup": {"lat": 45.1 + i * 0.3, "lng": 14.0},
                "dropoff": {"lat": 45.3 + i * 0.3, "lng": 14.0},
                "weight_kg": 1000.0,
                "pallets": 2.0,
                "volume_m3": 5.0,
                "rate_eur": 400.0,
                "temp_regime": "ambient",
            }
        )

    bundles = build_bundles(partials, max_shipments_per_bundle=5)
    assert len(bundles) >= 1
    for b in bundles:
        assert 2 <= len(b["shipment_ids"]) <= 5
        assert len(b["stops"]) >= 4


def test_build_bundles_detour_geofence():
    # Seed route between 46.0 and 47.0 (approx 111 km)
    seed = {
        "id": "seed-geo",
        "pickup": {"lat": 46.0, "lng": 14.0},
        "dropoff": {"lat": 47.0, "lng": 14.0},
        "weight_kg": 3000.0,
        "rate_eur": 1000.0,
    }
    # Candidate 1: directly along route
    cand1 = {
        "id": "cand-corridor",
        "pickup": {"lat": 46.2, "lng": 14.0},
        "dropoff": {"lat": 46.8, "lng": 14.0},
        "weight_kg": 2000.0,
        "rate_eur": 500.0,
    }
    # Candidate 2: far away detour (+150 km away in longitude)
    cand2 = {
        "id": "cand-far-detour",
        "pickup": {"lat": 46.5, "lng": 17.5},
        "dropoff": {"lat": 46.5, "lng": 18.0},
        "weight_kg": 2000.0,
        "rate_eur": 500.0,
    }

    bundles = build_bundles([seed, cand1, cand2], max_detour_pct=30.0)
    for b in bundles:
        if "seed-geo" in b["shipment_ids"]:
            assert "cand-far-detour" not in b["shipment_ids"]
            assert b["metrics"]["detour_pct"] <= 30.0


def test_build_bundles_profit_margin_calculation():
    p1 = {
        "id": "p-1",
        "pickup": {"lat": 46.0, "lng": 14.0},
        "dropoff": {"lat": 48.0, "lng": 14.0},
        "weight_kg": 2000.0,
        "rate_eur": 1200.0,
    }
    p2 = {
        "id": "p-2",
        "pickup": {"lat": 46.5, "lng": 14.0},
        "dropoff": {"lat": 47.5, "lng": 14.0},
        "weight_kg": 1500.0,
        "rate_eur": 800.0,
    }

    bundles = build_bundles([p1, p2])
    assert len(bundles) == 1
    bundle = bundles[0]

    expected_revenue = 1200.0 + 800.0
    expected_cost = round(bundle["metrics"]["total_distance"] * DEFAULT_BASE_COST_PER_KM, 2)
    expected_margin = round(expected_revenue - expected_cost, 2)

    assert bundle["metrics"]["total_revenue"] == expected_revenue
    assert bundle["metrics"]["operating_cost"] == expected_cost
    assert bundle["metrics"]["margin_eur"] == expected_margin

    # Verify descending sort order when multiple bundles exist
    p3 = {
        "id": "p-3",
        "pickup": {"lat": 46.1, "lng": 14.0},
        "dropoff": {"lat": 47.9, "lng": 14.0},
        "weight_kg": 1000.0,
        "rate_eur": 2500.0,
    }
    multi_bundles = build_bundles([p1, p2, p3])
    for i in range(len(multi_bundles) - 1):
        assert (
            multi_bundles[i]["metrics"]["margin_eur"]
            >= multi_bundles[i + 1]["metrics"]["margin_eur"]
        )


def test_build_bundles_compatibility_rejection():
    # Ambient seed vs Frozen candidate
    seed = {
        "id": "ambient-seed",
        "pickup": {"lat": 46.0, "lng": 14.0},
        "dropoff": {"lat": 48.0, "lng": 14.0},
        "weight_kg": 2000.0,
        "rate_eur": 1000.0,
        "temp_regime": "ambient",
    }
    cand = {
        "id": "frozen-cand",
        "pickup": {"lat": 46.5, "lng": 14.0},
        "dropoff": {"lat": 47.5, "lng": 14.0},
        "weight_kg": 2000.0,
        "rate_eur": 1000.0,
        "temp_regime": "frozen",
    }

    bundles = build_bundles([seed, cand])
    # Since only 2 shipments exist and they cannot be co-loaded under reefer_single ambient, no bundle can form
    assert len(bundles) == 0
