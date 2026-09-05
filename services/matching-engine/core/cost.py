from typing import Optional, Tuple

DEFAULT_BASE_COST_PER_KM = 1.20       # €/km (fuel €0.48, tolls €0.36, driver wage €0.31, wear €0.05)
DEFAULT_REEFER_SURCHARGE_KM = 0.10    # €/km (diesel generator fuel for refrigeration unit)
DEFAULT_STOP_HANDLING_TIME_MIN = 30   # minutes per pickup or dropoff stop


def calculate_detour_metrics(
    detour_km: float,
    base_dist_km: float,
    cost_per_km: Optional[float] = None,
    is_reefer: bool = False,
    handling_time_per_stop_min: int = DEFAULT_STOP_HANDLING_TIME_MIN,
) -> Tuple[float, float, int, float]:
    """
    Computes detour percentage, marginal detour cost (€), added travel time (minutes),
    and the effective marginal cost rate (€/km).
    Returns: (detour_pct, detour_cost_eur, detour_min, effective_cost_per_km)
    """
    detour_km = max(0.0, float(detour_km or 0.0))
    base_dist_km = max(0.0, float(base_dist_km or 0.0))

    detour_pct = (detour_km / base_dist_km) * 100.0 if base_dist_km > 0 else 0.0

    rate = cost_per_km if cost_per_km is not None else DEFAULT_BASE_COST_PER_KM
    if is_reefer and cost_per_km is None:
        rate += DEFAULT_REEFER_SURCHARGE_KM

    detour_cost_eur = round(detour_km * rate, 2)

    # Added time: driving at 70 km/h average + 2 stops * handling time
    driving_min = int((detour_km / 70.0) * 60)
    total_min = driving_min + (2 * handling_time_per_stop_min)

    return round(detour_pct, 1), detour_cost_eur, total_min, round(rate, 2)
