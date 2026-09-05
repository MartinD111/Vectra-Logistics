"""
Silent LTL (less-than-truckload) matching (Phase 7, Phase 73 & Phase 74).

Given active FTL routes (each with sequenced stops or origin->destination and leg spare capacities)
and unassigned partial loads, find profitable insertions.
Evaluates cargo compatibility (temperature control regimes and ADR hazmat segregation),
multi-stop insertion heuristics across all (i, j) legs, marginal detour operating cost
(€/km base + reefer surcharge + added stop handling time), and multi-dimensional capacity constraints.
"""

from typing import Dict, Any, List, Optional, Tuple
from core.scorer import calculate_distance
from core.compatibility import check_cargo_compatibility
from core.cost import calculate_detour_metrics, DEFAULT_BASE_COST_PER_KM
from core.insertion import find_optimal_insertion, _safe_float

DEFAULT_MAX_DETOUR_PCT = 30.0   # detour capped at 30% of the base route
DEFAULT_COST_PER_KM = DEFAULT_BASE_COST_PER_KM  # 1.20 €/km


def _pt(obj: Dict[str, Any], key: str) -> Tuple[float, float]:
    p = obj.get(key)
    if isinstance(p, dict):
        return _safe_float(p.get("lat")), _safe_float(p.get("lng"))
    if isinstance(p, (list, tuple)) and len(p) >= 2:
        return _safe_float(p[0]), _safe_float(p[1])
    lat = obj.get(f"{key}_lat")
    lng = obj.get(f"{key}_lng")
    if lat is not None and lng is not None:
        return _safe_float(lat), _safe_float(lng)
    return 0.0, 0.0


def match_partials(
    routes: List[Dict[str, Any]],
    partials: List[Dict[str, Any]],
    max_detour_pct: float = DEFAULT_MAX_DETOUR_PCT,
    cost_per_km: Optional[float] = None,
) -> List[Dict[str, Any]]:
    """
    Return the best profitable route for each partial, sorted by margin desc.
    Enforces cargo compatibility, multi-stop leg capacity, and detour cost economics.
    """
    best_by_partial: Dict[str, Dict[str, Any]] = {}

    for partial in partials:
        weight = _safe_float(partial.get("weight_kg"))
        pallets = _safe_float(partial.get("pallets"))
        vol_raw = partial.get("volume_m3")
        if vol_raw is None:
            vol_raw = partial.get("volume")
        volume = _safe_float(vol_raw)
        rate = _safe_float(partial.get("rate_eur"))

        if weight <= 0:
            continue

        p_lat, p_lng = _pt(partial, "pickup")
        d_lat, d_lng = _pt(partial, "dropoff")
        pickup_pt = (p_lat, p_lng)
        dropoff_pt = (d_lat, d_lng)

        p_temp = partial.get("temp_regime") or "ambient"
        p_adr = partial.get("adr_class") or "none"
        p_food = bool(partial.get("is_food_grade", False))

        for route in routes:
            # 1. Backward compatibility for route stops and legs
            raw_spare_kg = _safe_float(route.get("spare_kg"))
            raw_spare_pallets = _safe_float(
                route.get("spare_pallets") if route.get("spare_pallets") is not None else 999.0, 999.0
            )
            raw_spare_vol_val = route.get("spare_volume_m3")
            if raw_spare_vol_val is None:
                raw_spare_vol_val = route.get("spare_m3")
            raw_spare_volume = _safe_float(
                raw_spare_vol_val if raw_spare_vol_val is not None else 999.0, 999.0
            )

            route_stops = route.get("stops")
            if not route_stops or len(route_stops) < 2:
                o_lat, o_lng = _pt(route, "origin")
                e_lat, e_lng = _pt(route, "destination")
                route_stops = [
                    {"lat": o_lat, "lng": o_lng, "sequence_index": 0, "stop_type": "pickup"},
                    {"lat": e_lat, "lng": e_lng, "sequence_index": 1, "stop_type": "delivery"},
                ]
                route_legs = [
                    {
                        "from_stop_idx": 0,
                        "to_stop_idx": 1,
                        "spare_weight_kg": raw_spare_kg,
                        "spare_pallets": raw_spare_pallets,
                        "spare_volume_m3": raw_spare_volume,
                    }
                ]
            else:
                route_legs = route.get("legs") or []
                if not route_legs:
                    route_legs = [
                        {
                            "from_stop_idx": k,
                            "to_stop_idx": k + 1,
                            "spare_weight_kg": raw_spare_kg,
                            "spare_pallets": raw_spare_pallets,
                            "spare_volume_m3": raw_spare_volume,
                        }
                        for k in range(len(route_stops) - 1)
                    ]

            # 2. Cargo Compatibility Check (LTL-04)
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

            # 3. Multi-stop Detour Insertion Optimizer (LTL-03)
            best_pair = find_optimal_insertion(
                stops=route_stops,
                legs=route_legs,
                pickup=pickup_pt,
                dropoff=dropoff_pt,
                weight_kg=weight,
                pallets=pallets,
                volume_m3=volume,
                max_detour_pct=max_detour_pct,
            )
            if best_pair is None:
                continue

            # 4. Detour Metrics & Marginal Operating Cost
            eq_type = route.get("equipment_type") or ""
            is_reefer = bool(
                eq_type.startswith("reefer")
                or route.get("current_temp_regime") in ("refrigerated", "frozen")
                or p_temp in ("refrigerated", "frozen")
            )

            detour_pct, detour_cost_eur, detour_min, effective_rate = calculate_detour_metrics(
                detour_km=best_pair["detour_km"],
                base_dist_km=best_pair["base_dist_km"],
                cost_per_km=cost_per_km,
                is_reefer=is_reefer,
            )

            # 5. Economic Viability Gate
            margin_eur = round(rate - detour_cost_eur, 2)
            if margin_eur <= 0:
                continue

            # 6. Capacity Remaining across Onboard Transit Legs [i, j]
            i = best_pair["pickup_idx"]
            j = best_pair["dropoff_idx"]
            onboard_legs = route_legs[i : j + 1]

            def _leg_w(l: Dict[str, Any]) -> float:
                rw = l.get("spare_weight_kg")
                if rw is None:
                    rw = l.get("spare_kg")
                return _safe_float(rw, raw_spare_kg if raw_spare_kg > 0 else 99999.0)

            def _leg_p(l: Dict[str, Any]) -> float:
                return _safe_float(l.get("spare_pallets"), raw_spare_pallets)

            def _leg_v(l: Dict[str, Any]) -> float:
                return _safe_float(l.get("spare_volume_m3"), raw_spare_volume)

            bottleneck_w = min((_leg_w(l) for l in onboard_legs), default=raw_spare_kg)
            bottleneck_p = min((_get_p := (_leg_p(l) for l in onboard_legs)), default=raw_spare_pallets)
            bottleneck_v = min((_get_v := (_leg_v(l) for l in onboard_legs)), default=raw_spare_volume)

            spare_after_kg = round(bottleneck_w - weight, 0)
            spare_after_pallets = max(0, int(bottleneck_p - pallets))
            spare_after_volume_m3 = round(max(0.0, bottleneck_v - volume), 1)

            # 7. Match Score (0-100)
            utilization = weight / bottleneck_w if bottleneck_w > 0 else 0.0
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
                "pickup_stop_idx": best_pair["pickup_idx"],
                "dropoff_stop_idx": best_pair["dropoff_idx"],
                "spare_after_kg": spare_after_kg,
                "spare_after_pallets": spare_after_pallets,
                "spare_after_volume_m3": spare_after_volume_m3,
            }

            prev = best_by_partial.get(partial.get("id"))
            if prev is None or suggestion["margin_eur"] > prev["margin_eur"]:
                best_by_partial[partial.get("id")] = suggestion

    return sorted(best_by_partial.values(), key=lambda s: s["margin_eur"], reverse=True)
