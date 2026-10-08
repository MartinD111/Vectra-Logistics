"""
Silent LTL (less-than-truckload) matching (Phase 7, Phase 73 & Phase 74).

Missing or malformed route capacity is never converted into a usable default.
Legacy origin/destination routes are normalized only when all three spare-capacity
dimensions are explicitly present and valid.
"""

import math
from typing import Any, Dict, List, Optional, Tuple

from core.compatibility import check_cargo_compatibility
from core.cost import calculate_detour_metrics, DEFAULT_BASE_COST_PER_KM
from core.insertion import find_optimal_insertion

DEFAULT_MAX_DETOUR_PCT = 30.0
DEFAULT_COST_PER_KM = DEFAULT_BASE_COST_PER_KM


def _finite_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _point(value: Any) -> Optional[Tuple[float, float]]:
    if isinstance(value, dict):
        lat = _finite_float(value.get("lat"))
        lng = _finite_float(value.get("lng"))
    elif isinstance(value, (list, tuple)) and len(value) == 2:
        lat = _finite_float(value[0])
        lng = _finite_float(value[1])
    else:
        return None

    if lat is None or lng is None or not -90 <= lat <= 90 or not -180 <= lng <= 180:
        return None
    return lat, lng


def _validated_route(
    route: Dict[str, Any],
) -> Optional[Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]]:
    raw_stops = route.get("stops")
    if raw_stops is None:
        if route.get("legs") is not None:
            return None
        origin = _point(route.get("origin"))
        destination = _point(route.get("destination"))
        spare_weight = _finite_float(route.get("spare_kg"))
        spare_pallets = _finite_float(route.get("spare_pallets"))
        spare_volume = _finite_float(route.get("spare_volume_m3"))
        if (
            origin is None
            or destination is None
            or spare_weight is None
            or spare_pallets is None
            or spare_volume is None
            or spare_weight < 0
            or spare_pallets < 0
            or spare_volume < 0
        ):
            return None
        stops = [
            {"lat": origin[0], "lng": origin[1], "sequence_index": 0, "stop_type": "pickup"},
            {"lat": destination[0], "lng": destination[1], "sequence_index": 1, "stop_type": "delivery"},
        ]
        legs = [
            {
                "from_stop_idx": 0,
                "to_stop_idx": 1,
                "spare_weight_kg": spare_weight,
                "spare_pallets": spare_pallets,
                "spare_volume_m3": spare_volume,
            }
        ]
        return stops, legs

    if not isinstance(raw_stops, list) or len(raw_stops) < 2:
        return None
    raw_legs = route.get("legs")
    if not isinstance(raw_legs, list) or len(raw_legs) != len(raw_stops) - 1:
        return None

    normalized_stops: List[Dict[str, Any]] = []
    sequence_start: Optional[int] = None
    for index, stop in enumerate(raw_stops):
        if not isinstance(stop, dict):
            return None
        point = _point(stop)
        sequence_index = stop.get("sequence_index")
        if (
            point is None
            or isinstance(sequence_index, bool)
            or not isinstance(sequence_index, int)
        ):
            return None
        if index == 0:
            sequence_start = sequence_index
            if sequence_start not in (0, 1):
                return None
        if sequence_index != sequence_start + index:
            return None
        normalized_stops.append(
            {**stop, "lat": point[0], "lng": point[1], "sequence_index": sequence_index}
        )

    normalized_legs: List[Dict[str, Any]] = []
    for index, leg in enumerate(raw_legs):
        if not isinstance(leg, dict):
            return None
        from_stop_idx = leg.get("from_stop_idx")
        to_stop_idx = leg.get("to_stop_idx")
        if (
            isinstance(from_stop_idx, bool)
            or isinstance(to_stop_idx, bool)
            or not isinstance(from_stop_idx, int)
            or not isinstance(to_stop_idx, int)
            or from_stop_idx != index
            or to_stop_idx != index + 1
        ):
            return None

        raw_weight = leg.get("spare_weight_kg")
        if raw_weight is None:
            raw_weight = leg.get("spare_kg")
        spare_weight = _finite_float(raw_weight)
        spare_pallets = _finite_float(leg.get("spare_pallets"))
        spare_volume = _finite_float(leg.get("spare_volume_m3"))
        if (
            spare_weight is None
            or spare_pallets is None
            or spare_volume is None
            or spare_weight < 0
            or spare_pallets < 0
            or spare_volume < 0
        ):
            return None
        normalized_legs.append(
            {
                "from_stop_idx": index,
                "to_stop_idx": index + 1,
                "spare_weight_kg": spare_weight,
                "spare_pallets": spare_pallets,
                "spare_volume_m3": spare_volume,
            }
        )

    return normalized_stops, normalized_legs


def match_partials(
    routes: List[Dict[str, Any]],
    partials: List[Dict[str, Any]],
    max_detour_pct: float = DEFAULT_MAX_DETOUR_PCT,
    cost_per_km: Optional[float] = None,
) -> List[Dict[str, Any]]:
    """Return profitable insertions only when route, capacity, and partial facts are valid."""
    detour_limit = _finite_float(max_detour_pct)
    unit_cost = _finite_float(cost_per_km) if cost_per_km is not None else None
    if detour_limit is None or detour_limit < 0:
        return []
    if cost_per_km is not None and (unit_cost is None or unit_cost < 0):
        return []

    best_by_partial: Dict[str, Dict[str, Any]] = {}

    for partial in partials:
        if not isinstance(partial, dict):
            continue
        weight = _finite_float(partial.get("weight_kg"))
        pallets = _finite_float(partial.get("pallets"))
        raw_volume = partial.get("volume_m3")
        if raw_volume is None:
            raw_volume = partial.get("volume")
        volume = _finite_float(raw_volume)
        rate = _finite_float(partial.get("rate_eur"))
        pickup_point = _point(partial.get("pickup"))
        dropoff_point = _point(partial.get("dropoff"))

        if (
            weight is None
            or pallets is None
            or volume is None
            or rate is None
            or pickup_point is None
            or dropoff_point is None
            or weight <= 0
            or pallets < 0
            or volume < 0
            or rate < 0
        ):
            continue

        p_temp = partial.get("temp_regime") or "ambient"
        p_adr = partial.get("adr_class") or "none"
        p_food = bool(partial.get("is_food_grade", False))

        for route in routes:
            if not isinstance(route, dict):
                continue
            normalized_route = _validated_route(route)
            if normalized_route is None:
                continue
            route_stops, route_legs = normalized_route

            compat_ok, _ = check_cargo_compatibility(
                equipment_type=route.get("equipment_type"),
                load_temp_regime=route.get("current_temp_regime"),
                load_adr_classes=route.get("adr_classes") or [],
                load_is_food_grade=bool(route.get("is_food_grade", False)),
                adr_certified=bool(route.get("adr_certified", False)),
                partial_temp_regime=p_temp,
                partial_adr_class=p_adr,
                partial_is_food_grade=p_food,
            )
            if not compat_ok:
                continue

            best_pair = find_optimal_insertion(
                stops=route_stops,
                legs=route_legs,
                pickup=pickup_point,
                dropoff=dropoff_point,
                weight_kg=weight,
                pallets=pallets,
                volume_m3=volume,
                max_detour_pct=detour_limit,
            )
            if best_pair is None:
                continue

            eq_type = route.get("equipment_type") or ""
            is_reefer = bool(
                eq_type.startswith("reefer")
                or route.get("current_temp_regime") in ("refrigerated", "frozen")
                or p_temp in ("refrigerated", "frozen")
            )
            detour_pct, detour_cost_eur, detour_min, _ = calculate_detour_metrics(
                detour_km=best_pair["detour_km"],
                base_dist_km=best_pair["base_dist_km"],
                cost_per_km=unit_cost,
                is_reefer=is_reefer,
            )

            margin_eur = round(rate - detour_cost_eur, 2)
            if margin_eur <= 0:
                continue

            pickup_idx = best_pair["pickup_idx"]
            dropoff_idx = best_pair["dropoff_idx"]
            onboard_legs = route_legs[pickup_idx : dropoff_idx + 1]
            if not onboard_legs:
                continue

            bottleneck_weight = min(leg["spare_weight_kg"] for leg in onboard_legs)
            bottleneck_pallets = min(leg["spare_pallets"] for leg in onboard_legs)
            bottleneck_volume = min(leg["spare_volume_m3"] for leg in onboard_legs)
            spare_after_kg = round(bottleneck_weight - weight, 0)
            spare_after_pallets = max(0, int(bottleneck_pallets - pallets))
            spare_after_volume_m3 = round(max(0.0, bottleneck_volume - volume), 1)
            utilization = weight / bottleneck_weight if bottleneck_weight > 0 else 0.0
            score = int(max(0, min(100, 100 - detour_pct * 1.5 + utilization * 15)))

            suggestion = {
                "route_id": route.get("id"),
                "route_label": route.get("label"),
                "partial_id": partial.get("id"),
                "partial_label": partial.get("label"),
                "detour_km": best_pair["detour_km"],
                "detour_pct": detour_pct,
                "detour_min": detour_min,
                "detour_cost_eur": detour_cost_eur,
                "added_revenue_eur": round(rate, 2),
                "margin_eur": margin_eur,
                "score": score,
                "pickup_stop_idx": pickup_idx,
                "dropoff_stop_idx": dropoff_idx,
                "spare_after_kg": spare_after_kg,
                "spare_after_pallets": spare_after_pallets,
                "spare_after_volume_m3": spare_after_volume_m3,
            }
            partial_id = partial.get("id")
            if partial_id is None:
                continue
            previous = best_by_partial.get(partial_id)
            if previous is None or suggestion["margin_eur"] > previous["margin_eur"]:
                best_by_partial[partial_id] = suggestion

    return sorted(
        best_by_partial.values(),
        key=lambda suggestion: suggestion["margin_eur"],
        reverse=True,
    )
