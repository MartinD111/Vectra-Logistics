import math
from typing import Any, Dict, List, Optional, Tuple
from core.scorer import calculate_distance


def _finite_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (ValueError, TypeError):
        return None
    return number if math.isfinite(number) else None


def _coordinate_pair(value: Any) -> Optional[Tuple[float, float]]:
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


def _valid_route(
    stops: Any,
    legs: Any,
) -> Optional[Tuple[List[Dict[str, Any]], List[Dict[str, float]]]]:
    if not isinstance(stops, list) or len(stops) < 2:
        return None
    if not isinstance(legs, list) or len(legs) != len(stops) - 1:
        return None

    normalized_stops: List[Dict[str, Any]] = []
    sequence_start: Optional[int] = None
    for index, stop in enumerate(stops):
        if not isinstance(stop, dict):
            return None
        point = _coordinate_pair(stop)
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

    normalized_legs: List[Dict[str, float]] = []
    for index, leg in enumerate(legs):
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
                "spare_weight_kg": spare_weight,
                "spare_pallets": spare_pallets,
                "spare_volume_m3": spare_volume,
            }
        )

    return normalized_stops, normalized_legs


def find_optimal_insertion(
    stops: List[Dict[str, Any]],
    legs: List[Dict[str, Any]],
    pickup: Tuple[float, float],
    dropoff: Tuple[float, float],
    weight_kg: float,
    pallets: float,
    volume_m3: float,
    max_detour_pct: float,
) -> Optional[Dict[str, Any]]:
    """
    Evaluates all (i, j) insertion pairs for 0 <= i <= j <= N-2 along sequenced route stops.
    Enforces capacity feasibility across all onboard transit legs [i, j].
    Finds the pair minimizing detour distance within max_detour_pct.
    """
    validated_route = _valid_route(stops, legs)
    if validated_route is None:
        return None
    normalized_stops, normalized_legs = validated_route

    cargo_weight = _finite_float(weight_kg)
    cargo_pallets = _finite_float(pallets)
    cargo_volume = _finite_float(volume_m3)
    detour_limit = _finite_float(max_detour_pct)
    pickup_point = _coordinate_pair(pickup)
    dropoff_point = _coordinate_pair(dropoff)
    if (
        cargo_weight is None
        or cargo_pallets is None
        or cargo_volume is None
        or detour_limit is None
        or pickup_point is None
        or dropoff_point is None
        or cargo_weight <= 0
        or cargo_pallets < 0
        or cargo_volume < 0
        or detour_limit < 0
    ):
        return None

    n_stops = len(normalized_stops)

    m_legs = n_stops - 1
    base_dist = sum(
        calculate_distance(
            normalized_stops[k]["lat"],
            normalized_stops[k]["lng"],
            normalized_stops[k + 1]["lat"],
            normalized_stops[k + 1]["lng"],
        )
        for k in range(m_legs)
    )
    if not math.isfinite(base_dist) or base_dist <= 0:
        return None

    best_pair = None
    min_detour_km = float("inf")

    p_lat, p_lng = pickup_point
    d_lat, d_lng = dropoff_point

    for i in range(m_legs):
        for j in range(i, m_legs):
            # 1. Capacity feasibility across all legs in span [i, j]
            capacity_ok = True
            for k in range(i, j + 1):
                leg = normalized_legs[k]
                if (
                    cargo_weight > leg["spare_weight_kg"]
                    or cargo_pallets > leg["spare_pallets"]
                    or cargo_volume > leg["spare_volume_m3"]
                ):
                    capacity_ok = False
                    break

            if not capacity_ok:
                continue

            # 2. Compute detour distance
            s_i_lat = normalized_stops[i]["lat"]
            s_i_lng = normalized_stops[i]["lng"]
            s_i_next_lat = normalized_stops[i + 1]["lat"]
            s_i_next_lng = normalized_stops[i + 1]["lng"]

            if i == j:
                old_leg = calculate_distance(s_i_lat, s_i_lng, s_i_next_lat, s_i_next_lng)
                new_leg = (
                    calculate_distance(s_i_lat, s_i_lng, p_lat, p_lng)
                    + calculate_distance(p_lat, p_lng, d_lat, d_lng)
                    + calculate_distance(d_lat, d_lng, s_i_next_lat, s_i_next_lng)
                )
                detour_km = max(0.0, new_leg - old_leg)
            else:
                s_j_lat = normalized_stops[j]["lat"]
                s_j_lng = normalized_stops[j]["lng"]
                s_j_next_lat = normalized_stops[j + 1]["lat"]
                s_j_next_lng = normalized_stops[j + 1]["lng"]

                old_leg_i = calculate_distance(s_i_lat, s_i_lng, s_i_next_lat, s_i_next_lng)
                new_leg_i = (
                    calculate_distance(s_i_lat, s_i_lng, p_lat, p_lng)
                    + calculate_distance(p_lat, p_lng, s_i_next_lat, s_i_next_lng)
                )
                detour_i = max(0.0, new_leg_i - old_leg_i)

                old_leg_j = calculate_distance(s_j_lat, s_j_lng, s_j_next_lat, s_j_next_lng)
                new_leg_j = (
                    calculate_distance(s_j_lat, s_j_lng, d_lat, d_lng)
                    + calculate_distance(d_lat, d_lng, s_j_next_lat, s_j_next_lng)
                )
                detour_j = max(0.0, new_leg_j - old_leg_j)

                detour_km = detour_i + detour_j

            detour_pct = (detour_km / base_dist) * 100.0
            if not math.isfinite(detour_pct) or detour_pct > detour_limit:
                continue

            if detour_km < min_detour_km:
                min_detour_km = detour_km
                best_pair = {
                    "pickup_idx": i,
                    "dropoff_idx": j,
                    "detour_km": round(detour_km, 1),
                    "base_dist_km": round(base_dist, 1),
                }

    return best_pair
