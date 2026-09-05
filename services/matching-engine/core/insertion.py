from typing import Dict, Any, List, Optional, Tuple
from core.scorer import calculate_distance


def _safe_float(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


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
    n_stops = len(stops)
    if n_stops < 2:
        return None

    m_legs = n_stops - 1
    base_dist = sum(
        calculate_distance(
            _safe_float(stops[k].get("lat")),
            _safe_float(stops[k].get("lng")),
            _safe_float(stops[k + 1].get("lat")),
            _safe_float(stops[k + 1].get("lng")),
        )
        for k in range(m_legs)
    )
    if base_dist <= 0:
        return None

    best_pair = None
    min_detour_km = float("inf")

    p_lat = _safe_float(pickup[0])
    p_lng = _safe_float(pickup[1])
    d_lat = _safe_float(dropoff[0])
    d_lng = _safe_float(dropoff[1])

    for i in range(m_legs):
        for j in range(i, m_legs):
            # 1. Capacity feasibility across all legs in span [i, j]
            capacity_ok = True
            for k in range(i, j + 1):
                leg = legs[k] if k < len(legs) else {}
                raw_w = leg.get("spare_weight_kg")
                if raw_w is None:
                    raw_w = leg.get("spare_kg")
                leg_spare_w = _safe_float(raw_w, 99999.0)
                leg_spare_p = _safe_float(leg.get("spare_pallets"), 999.0)
                leg_spare_v = _safe_float(leg.get("spare_volume_m3"), 999.0)

                if (
                    (weight_kg > 0 and weight_kg > leg_spare_w)
                    or (pallets > 0 and pallets > leg_spare_p)
                    or (volume_m3 > 0 and volume_m3 > leg_spare_v)
                ):
                    capacity_ok = False
                    break

            if not capacity_ok:
                continue

            # 2. Compute detour distance
            s_i_lat = _safe_float(stops[i].get("lat"))
            s_i_lng = _safe_float(stops[i].get("lng"))
            s_i_next_lat = _safe_float(stops[i + 1].get("lat"))
            s_i_next_lng = _safe_float(stops[i + 1].get("lng"))

            if i == j:
                old_leg = calculate_distance(s_i_lat, s_i_lng, s_i_next_lat, s_i_next_lng)
                new_leg = (
                    calculate_distance(s_i_lat, s_i_lng, p_lat, p_lng)
                    + calculate_distance(p_lat, p_lng, d_lat, d_lng)
                    + calculate_distance(d_lat, d_lng, s_i_next_lat, s_i_next_lng)
                )
                detour_km = max(0.0, new_leg - old_leg)
            else:
                s_j_lat = _safe_float(stops[j].get("lat"))
                s_j_lng = _safe_float(stops[j].get("lng"))
                s_j_next_lat = _safe_float(stops[j + 1].get("lat"))
                s_j_next_lng = _safe_float(stops[j + 1].get("lng"))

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
            if detour_pct > max_detour_pct:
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
