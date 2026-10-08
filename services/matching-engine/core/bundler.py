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


def _set_route_indexes(stops: List[Dict[str, Any]], legs: List[Dict[str, Any]]) -> None:
    """Keep generated bundle routes valid for the strict stop/leg insertion contract."""
    for index, stop in enumerate(stops):
        stop["sequence_index"] = index
    for index, leg in enumerate(legs):
        leg["from_stop_idx"] = index
        leg["to_stop_idx"] = index + 1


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

        for k in range(p_idx + 1, d_idx):
            new_legs[k]["spare_weight_kg"] = new_legs[k].get("spare_weight_kg", 24000.0) - w
            new_legs[k]["spare_pallets"] = new_legs[k].get("spare_pallets", 33.0) - p
            new_legs[k]["spare_volume_m3"] = new_legs[k].get("spare_volume_m3", 90.0) - v

        new_legs[d_idx : d_idx + 1] = [leg_d1, leg_d2]
        new_legs[p_idx : p_idx + 1] = [leg_p1, leg_p2]

    return new_stops, new_legs


def _normalize_partial(p: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    p_copy = copy.deepcopy(p)
    w = _safe_float(p_copy.get("weight_kg", p_copy.get("weight", p_copy.get("cargo_weight_kg", 0.0))))
    if w <= 0:
        return None

    pickup = p_copy.get("pickup")
    if not isinstance(pickup, dict):
        p_lat = p_copy.get("pickup_lat")
        p_lng = p_copy.get("pickup_lng")
        if p_lat is None or p_lng is None:
            return None
        pickup = {"lat": _safe_float(p_lat), "lng": _safe_float(p_lng), "name": p_copy.get("pickup_name", "Pickup")}
    else:
        if pickup.get("lat") is None or pickup.get("lng") is None:
            return None
        pickup["lat"] = _safe_float(pickup.get("lat"))
        pickup["lng"] = _safe_float(pickup.get("lng"))

    dropoff = p_copy.get("dropoff")
    if not isinstance(dropoff, dict):
        d_lat = p_copy.get("dropoff_lat", p_copy.get("delivery_lat"))
        d_lng = p_copy.get("dropoff_lng", p_copy.get("delivery_lng"))
        if d_lat is None or d_lng is None:
            return None
        dropoff = {"lat": _safe_float(d_lat), "lng": _safe_float(d_lng), "name": p_copy.get("dropoff_name", "Dropoff")}
    else:
        if dropoff.get("lat") is None or dropoff.get("lng") is None:
            return None
        dropoff["lat"] = _safe_float(dropoff.get("lat"))
        dropoff["lng"] = _safe_float(dropoff.get("lng"))

    p_copy["pickup"] = pickup
    p_copy["dropoff"] = dropoff
    p_copy["weight_kg"] = w
    p_copy["pallets"] = _safe_float(p_copy.get("pallets", 0.0))
    p_copy["volume_m3"] = _safe_float(p_copy.get("volume_m3", p_copy.get("volume", 0.0)))
    p_copy["rate_eur"] = _safe_float(p_copy.get("rate_eur", 0.0))
    p_copy["id"] = str(p_copy.get("id", uuid.uuid4()))

    base_dist = calculate_distance(pickup["lat"], pickup["lng"], dropoff["lat"], dropoff["lng"])
    p_copy["base_dist_km"] = base_dist

    return p_copy


def build_bundles(
    partials: List[Dict[str, Any]],
    max_detour_pct: float = 30.0,
    max_shipments_per_bundle: int = 5,
) -> List[Dict[str, Any]]:
    """
    Greedy combinatorial freight bundler assembling 2 to max_shipments_per_bundle
    compatible partial shipments into consolidated multi-stop routes.
    Ranked descending by net margin (€).
    """
    valid_partials: List[Dict[str, Any]] = []
    for p in partials:
        norm = _normalize_partial(p)
        if norm is not None:
            valid_partials.append(norm)

    # Sort descending by seed base distance
    valid_partials.sort(key=lambda x: x["base_dist_km"], reverse=True)

    bundles: List[Dict[str, Any]] = []

    for seed in valid_partials:
        bundle_id = str(uuid.uuid4())
        shipment_ids = [seed["id"]]
        stops: List[Dict[str, Any]] = [copy.deepcopy(seed["pickup"]), copy.deepcopy(seed["dropoff"])]

        seed_w = seed["weight_kg"]
        seed_p = seed["pallets"]
        seed_v = seed["volume_m3"]
        seed_base_dist = seed["base_dist_km"]

        legs: List[Dict[str, Any]] = [
            {
                "from_stop_idx": 0,
                "to_stop_idx": 1,
                "spare_weight_kg": 24000.0 - seed_w,
                "spare_pallets": 33.0 - seed_p,
                "spare_volume_m3": 90.0 - seed_v,
                "distance_km": round(seed_base_dist, 1),
            }
        ]
        _set_route_indexes(stops, legs)

        adr_classes: List[str] = (
            [seed["adr_class"]]
            if seed.get("adr_class") and seed.get("adr_class") != "none"
            else []
        )
        is_food_grade: bool = bool(seed.get("is_food_grade", False))
        temp_regime: str = seed.get("temp_regime", "ambient")
        total_revenue: float = seed["rate_eur"]

        max_detour_km_allowed = seed_base_dist * (max_detour_pct / 100.0)

        for cand in valid_partials:
            if len(shipment_ids) >= max_shipments_per_bundle:
                break
            if cand["id"] in shipment_ids:
                continue

            # 1. Check compatibility
            is_compat, _ = check_cargo_compatibility(
                equipment_type="reefer_single",
                load_temp_regime=temp_regime,
                load_adr_classes=adr_classes,
                load_is_food_grade=is_food_grade,
                adr_certified=True,
                partial_temp_regime=cand.get("temp_regime", "ambient"),
                partial_adr_class=cand.get("adr_class", "none"),
                partial_is_food_grade=bool(cand.get("is_food_grade", False)),
            )
            if not is_compat:
                continue

            # 2. Check remaining detour geofence against seed base distance
            current_bundle_dist = sum(
                calculate_distance(
                    _safe_float(stops[k].get("lat")),
                    _safe_float(stops[k].get("lng")),
                    _safe_float(stops[k + 1].get("lat")),
                    _safe_float(stops[k + 1].get("lng")),
                )
                for k in range(len(stops) - 1)
            )

            remaining_detour_km = (seed_base_dist + max_detour_km_allowed) - current_bundle_dist
            if remaining_detour_km <= 0:
                continue

            dynamic_detour_pct = (
                (remaining_detour_km / current_bundle_dist) * 100.0
                if current_bundle_dist > 0
                else 0.0
            )

            # 3. Find optimal insertion
            c_p = (_safe_float(cand["pickup"].get("lat")), _safe_float(cand["pickup"].get("lng")))
            c_d = (_safe_float(cand["dropoff"].get("lat")), _safe_float(cand["dropoff"].get("lng")))

            cand_w = cand["weight_kg"]
            cand_p = cand["pallets"]
            cand_v = cand["volume_m3"]

            insertion = find_optimal_insertion(
                stops=stops,
                legs=legs,
                pickup=c_p,
                dropoff=c_d,
                weight_kg=cand_w,
                pallets=cand_p,
                volume_m3=cand_v,
                max_detour_pct=dynamic_detour_pct,
            )

            if insertion is not None:
                stops, legs = apply_insertion(
                    stops=stops,
                    legs=legs,
                    pickup_stop=cand["pickup"],
                    dropoff_stop=cand["dropoff"],
                    p_idx=insertion["pickup_idx"],
                    d_idx=insertion["dropoff_idx"],
                    weight_kg=cand_w,
                    pallets=cand_p,
                    volume_m3=cand_v,
                )
                _set_route_indexes(stops, legs)
                shipment_ids.append(cand["id"])
                total_revenue += cand["rate_eur"]

                c_adr = cand.get("adr_class")
                if c_adr and c_adr != "none" and c_adr not in adr_classes:
                    adr_classes.append(c_adr)
                if cand.get("is_food_grade"):
                    is_food_grade = True

        # Only bundles with 2+ shipments qualify
        if len(shipment_ids) > 1:
            total_distance = round(
                sum(
                    calculate_distance(
                        _safe_float(stops[k].get("lat")),
                        _safe_float(stops[k].get("lng")),
                        _safe_float(stops[k + 1].get("lat")),
                        _safe_float(stops[k + 1].get("lng")),
                    )
                    for k in range(len(stops) - 1)
                ),
                1,
            )
            operating_cost = round(total_distance * DEFAULT_BASE_COST_PER_KM, 2)
            margin_eur = round(total_revenue - operating_cost, 2)
            detour_pct = (
                round(((total_distance - seed_base_dist) / seed_base_dist) * 100.0, 1)
                if seed_base_dist > 0
                else 0.0
            )

            bundles.append(
                {
                    "bundle_id": bundle_id,
                    "shipment_ids": shipment_ids,
                    "stops": stops,
                    "legs": legs,
                    "metrics": {
                        "total_revenue": round(total_revenue, 2),
                        "operating_cost": operating_cost,
                        "margin_eur": margin_eur,
                        "total_distance": total_distance,
                        "detour_pct": detour_pct,
                    },
                }
            )

    bundles.sort(key=lambda b: b["metrics"]["margin_eur"], reverse=True)
    return bundles
