import copy
import uuid
from typing import List, Dict, Any, Tuple, Optional
from core.scorer import calculate_distance
from core.insertion import find_optimal_insertion
from core.compatibility import check_cargo_compatibility
from core.cost import DEFAULT_BASE_COST_PER_KM


def _safe_float(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


def apply_insertion(
    stops: List[Dict[str, Any]],
    legs: List[Dict[str, Any]],
    pickup_stop: Dict[str, Any],
    dropoff_stop: Dict[str, Any],
    p_idx: int,
    d_idx: int,
    weight_kg: float,
    pallets: float,
    volume_m3: float,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Applies the insertion of pickup_stop and dropoff_stop into an existing route
    at leg indices p_idx and d_idx, updating stops and transit legs capacities.
    """
    new_stops = copy.deepcopy(stops)
    new_legs = copy.deepcopy(legs)

    w = _safe_float(weight_kg)
    p = _safe_float(pallets)
    v = _safe_float(volume_m3)

    p_stop = copy.deepcopy(pickup_stop)
    d_stop = copy.deepcopy(dropoff_stop)

    if p_idx == d_idx:
        # Scenario A: pickup and dropoff inserted along the same original leg
        orig_leg = new_legs[p_idx]
        stop_before = new_stops[p_idx]
        stop_after = new_stops[p_idx + 1]

        # Insert stops
        new_stops.insert(p_idx + 1, p_stop)
        new_stops.insert(p_idx + 2, d_stop)

        # 3 new legs replace orig_leg:
        # 1: stop[p_idx] -> pickup
        leg1 = {
            "spare_weight_kg": orig_leg.get("spare_weight_kg", 24000.0),
            "spare_pallets": orig_leg.get("spare_pallets", 33.0),
            "spare_volume_m3": orig_leg.get("spare_volume_m3", 90.0),
            "distance_km": round(
                calculate_distance(
                    _safe_float(stop_before.get("lat")),
                    _safe_float(stop_before.get("lng")),
                    _safe_float(p_stop.get("lat")),
                    _safe_float(p_stop.get("lng")),
                ),
                1,
            ),
        }

        # 2: pickup -> dropoff (capacity decremented)
        leg2 = {
            "spare_weight_kg": orig_leg.get("spare_weight_kg", 24000.0) - w,
            "spare_pallets": orig_leg.get("spare_pallets", 33.0) - p,
            "spare_volume_m3": orig_leg.get("spare_volume_m3", 90.0) - v,
            "distance_km": round(
                calculate_distance(
                    _safe_float(p_stop.get("lat")),
                    _safe_float(p_stop.get("lng")),
                    _safe_float(d_stop.get("lat")),
                    _safe_float(d_stop.get("lng")),
                ),
                1,
            ),
        }

        # 3: dropoff -> stop[p_idx + 3] (original capacity restored)
        leg3 = {
            "spare_weight_kg": orig_leg.get("spare_weight_kg", 24000.0),
            "spare_pallets": orig_leg.get("spare_pallets", 33.0),
            "spare_volume_m3": orig_leg.get("spare_volume_m3", 90.0),
            "distance_km": round(
                calculate_distance(
                    _safe_float(d_stop.get("lat")),
                    _safe_float(d_stop.get("lng")),
                    _safe_float(stop_after.get("lat")),
                    _safe_float(stop_after.get("lng")),
                ),
                1,
            ),
        }

        new_legs[p_idx : p_idx + 1] = [leg1, leg2, leg3]

    else:
        # Scenario B: pickup and dropoff inserted along different legs (p_idx < d_idx)
        orig_leg_p = new_legs[p_idx]
        orig_leg_d = new_legs[d_idx]

        stop_p_before = new_stops[p_idx]
        stop_p_after = new_stops[p_idx + 1]

        stop_d_before = new_stops[d_idx]
        stop_d_after = new_stops[d_idx + 1]

        # Insert stops
        new_stops.insert(p_idx + 1, p_stop)
        new_stops.insert(d_idx + 2, d_stop)

        # Replace leg at d_idx first (to avoid index shift confusion if handled backwards)
        # However, let's construct clearly:
        # Leg p splits into 2 legs:
        leg_p1 = {
            "spare_weight_kg": orig_leg_p.get("spare_weight_kg", 24000.0),
            "spare_pallets": orig_leg_p.get("spare_pallets", 33.0),
            "spare_volume_m3": orig_leg_p.get("spare_volume_m3", 90.0),
            "distance_km": round(
                calculate_distance(
                    _safe_float(stop_p_before.get("lat")),
                    _safe_float(stop_p_before.get("lng")),
                    _safe_float(p_stop.get("lat")),
                    _safe_float(p_stop.get("lng")),
                ),
                1,
            ),
        }
        leg_p2 = {
            "spare_weight_kg": orig_leg_p.get("spare_weight_kg", 24000.0) - w,
            "spare_pallets": orig_leg_p.get("spare_pallets", 33.0) - p,
            "spare_volume_m3": orig_leg_p.get("spare_volume_m3", 90.0) - v,
            "distance_km": round(
                calculate_distance(
                    _safe_float(p_stop.get("lat")),
                    _safe_float(p_stop.get("lng")),
                    _safe_float(stop_p_after.get("lat")),
                    _safe_float(stop_p_after.get("lng")),
                ),
                1,
            ),
        }

        # Leg d splits into 2 legs:
        leg_d1 = {
            "spare_weight_kg": orig_leg_d.get("spare_weight_kg", 24000.0) - w,
            "spare_pallets": orig_leg_d.get("spare_pallets", 33.0) - p,
            "spare_volume_m3": orig_leg_d.get("spare_volume_m3", 90.0) - v,
            "distance_km": round(
                calculate_distance(
                    _safe_float(stop_d_before.get("lat")),
                    _safe_float(stop_d_before.get("lng")),
                    _safe_float(d_stop.get("lat")),
                    _safe_float(d_stop.get("lng")),
                ),
                1,
            ),
        }
        leg_d2 = {
            "spare_weight_kg": orig_leg_d.get("spare_weight_kg", 24000.0),
            "spare_pallets": orig_leg_d.get("spare_pallets", 33.0),
            "spare_volume_m3": orig_leg_d.get("spare_volume_m3", 90.0),
            "distance_km": round(
                calculate_distance(
                    _safe_float(d_stop.get("lat")),
                    _safe_float(d_stop.get("lng")),
                    _safe_float(stop_d_after.get("lat")),
                    _safe_float(stop_d_after.get("lng")),
                ),
                1,
            ),
        }

        # Intermediate legs strictly between p_idx and d_idx in original legs array
        # Intermediate legs are new_legs[p_idx + 1 : d_idx]
        for k in range(p_idx + 1, d_idx):
            new_legs[k]["spare_weight_kg"] = new_legs[k].get("spare_weight_kg", 24000.0) - w
            new_legs[k]["spare_pallets"] = new_legs[k].get("spare_pallets", 33.0) - p
            new_legs[k]["spare_volume_m3"] = new_legs[k].get("spare_volume_m3", 90.0) - v

        # Replace d_idx leg first
        new_legs[d_idx : d_idx + 1] = [leg_d1, leg_d2]
        # Replace p_idx leg second
        new_legs[p_idx : p_idx + 1] = [leg_p1, leg_p2]

    return new_stops, new_legs
