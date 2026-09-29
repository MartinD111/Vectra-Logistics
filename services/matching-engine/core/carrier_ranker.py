import math
import hashlib
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional, Tuple


def parse_iso_timestamp(ts_str: Optional[str]) -> Optional[datetime]:
    if not ts_str:
        return None
    try:
        clean_str = ts_str.replace("Z", "+00:00")
        dt = datetime.fromisoformat(clean_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def calculate_cost_score(carrier_rate: float, target_rate: Optional[float]) -> float:
    """
    Evaluates cost competitiveness against target/benchmark rate (D-02):
    - If carrier_rate <= target_rate: 100.0
    - If carrier_rate > target_rate: linearly scales down to 50 at 120% target; 0 at >= 140% target
    - If target_rate is missing or <= 0: defaults to neutral 75.0
    """
    if target_rate is None or target_rate <= 0:
        return 75.0

    ratio = carrier_rate / target_rate
    if ratio <= 1.0:
        return 100.0
    if ratio >= 1.40:
        return 0.0

    # Linearly interpolate: (1.0 -> 100.0, 1.2 -> 50.0, 1.4 -> 0.0)
    score = 100.0 - ((ratio - 1.0) / 0.40) * 100.0
    return round(score, 2)


def calculate_recency_weight(
    event_time: datetime,
    eval_time: datetime,
    half_life_days: float = 45.0,
    window_days: float = 90.0,
) -> float:
    """
    Rolling 90-day window with exponential recency decay (D-03):
    - Events older than window_days receive weight 0.0
    - Weight decays with half_life_days (default 45 days)
    """
    age_seconds = (eval_time - event_time).total_seconds()
    if age_seconds < 0:
        age_days = 0.0
    else:
        age_days = age_seconds / 86400.0

    if age_days > window_days:
        return 0.0

    decay_lambda = math.log(2.0) / half_life_days
    weight = math.exp(-decay_lambda * age_days)
    return weight


def aggregate_carrier_metrics(
    candidate: Dict[str, Any],
    raw_events: List[Dict[str, Any]],
    corridor: Optional[str] = None,
    eval_timestamp: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Aggregates historical tender and delivery performance with recency decay,
    Bayesian cold-start prior, corridor blending, and SLA disqualification checks.
    """
    eval_dt = parse_iso_timestamp(eval_timestamp) or datetime.now(timezone.utc)
    carrier_id = candidate.get("carrier_id")
    scac = candidate.get("scac")

    # Filter events for this carrier
    carrier_events: List[Dict[str, Any]] = []
    for ev in raw_events:
        ev_cid = ev.get("carrier_id")
        ev_scac = ev.get("scac")
        if (ev_cid and ev_cid == carrier_id) or (scac and ev_scac == scac):
            carrier_events.append(ev)

    # Check if pre-aggregated metrics exist and no raw events provided
    if not carrier_events and candidate.get("historical_metrics"):
        hm = candidate["historical_metrics"]
        total_tenders = hm.get("total_tenders", 0)
        accepted_tenders = hm.get("accepted_tenders", 0)
        completed_loads = hm.get("completed_loads", 0)
        on_time_deliveries = hm.get("on_time_deliveries", 0)
        lane_count = hm.get("lane_experience_count", 0)
        global_acc = (accepted_tenders / total_tenders * 100.0) if total_tenders > 0 else 75.0
        global_otd = (on_time_deliveries / completed_loads * 100.0) if completed_loads > 0 else 75.0

        lane_acc = hm.get("lane_acceptance_rate", global_acc)
        lane_otd = hm.get("lane_on_time_rate", global_otd)
        if isinstance(lane_acc, float) and lane_acc <= 1.0:
            lane_acc *= 100.0
        if isinstance(lane_otd, float) and lane_otd <= 1.0:
            lane_otd *= 100.0
    else:
        # Aggregate from raw events
        weighted_accept_sum = 0.0
        weighted_tender_sum = 0.0
        weighted_ontime_sum = 0.0
        weighted_delivery_sum = 0.0

        lane_weighted_accept_sum = 0.0
        lane_weighted_tender_sum = 0.0
        lane_weighted_ontime_sum = 0.0
        lane_weighted_delivery_sum = 0.0

        total_tenders = 0
        accepted_tenders = 0
        completed_loads = 0
        on_time_deliveries = 0
        lane_count = 0

        for ev in carrier_events:
            ev_dt = parse_iso_timestamp(ev.get("timestamp"))
            if not ev_dt:
                continue
            w = calculate_recency_weight(ev_dt, eval_dt)
            if w <= 0.0:
                continue

            ev_lane = ev.get("lane")
            is_corridor = corridor and ev_lane and (ev_lane.lower() == corridor.lower())
            if is_corridor:
                lane_count += 1

            ev_type = ev.get("event_type")
            if ev_type in ("tender_accepted", "tender_declined", "tender_offered"):
                total_tenders += 1
                weighted_tender_sum += w
                if is_corridor:
                    lane_weighted_tender_sum += w

                if ev_type == "tender_accepted" or ev.get("accepted") is True:
                    accepted_tenders += 1
                    weighted_accept_sum += w
                    if is_corridor:
                        lane_weighted_accept_sum += w

            elif ev_type in ("delivery", "completed", "load_completed"):
                completed_loads += 1
                weighted_delivery_sum += w
                if is_corridor:
                    lane_weighted_delivery_sum += w

                if ev.get("on_time") is True:
                    on_time_deliveries += 1
                    weighted_ontime_sum += w
                    if is_corridor:
                        lane_weighted_ontime_sum += w

        # Bayesian smoothing with neutral prior: 3 pseudo-transactions at 75% (D-06)
        prior_weight = 3.0
        prior_val = 0.75

        # Global stats with smoothing
        global_acc = ((weighted_accept_sum + (prior_weight * prior_val)) / (weighted_tender_sum + prior_weight)) * 100.0
        global_otd = ((weighted_ontime_sum + (prior_weight * prior_val)) / (weighted_delivery_sum + prior_weight)) * 100.0

        # Corridor stats
        if corridor and lane_weighted_tender_sum > 0:
            lane_acc = ((lane_weighted_accept_sum + (prior_weight * prior_val)) / (lane_weighted_tender_sum + prior_weight)) * 100.0
        else:
            lane_acc = global_acc

        if corridor and lane_weighted_delivery_sum > 0:
            lane_otd = ((lane_weighted_ontime_sum + (prior_weight * prior_val)) / (lane_weighted_delivery_sum + prior_weight)) * 100.0
        else:
            lane_otd = global_otd

    # Credibility-weighted corridor blending (D-14)
    # lane_weight = min(lane_count / 5.0, 1.0)
    # blended_score = (lane_weight * lane_score) + ((1 - lane_weight) * global_score)
    lane_weight = min(lane_count / 5.0, 1.0) if corridor else 0.0
    final_otd = (lane_weight * lane_otd) + ((1.0 - lane_weight) * global_otd)
    final_acc = (lane_weight * lane_acc) + ((1.0 - lane_weight) * global_acc)

    # Minimum SLA cutoff and disqualification (D-04):
    # Minimum threshold of 5 historical tenders.
    # On-Time < 70% or Tender Acceptance < 20% -> disqualified
    disqualified = False
    disqualification_reason: Optional[str] = None

    effective_tenders = total_tenders or candidate.get("lifetime_volume", 0)
    # Also calculate raw non-smoothed rates to verify genuine historical breaches
    raw_otd_rate = (on_time_deliveries / completed_loads * 100.0) if completed_loads > 0 else final_otd
    raw_acc_rate = (accepted_tenders / total_tenders * 100.0) if total_tenders > 0 else final_acc

    if effective_tenders >= 5:
        low_otd = raw_otd_rate < 70.0
        low_acc = raw_acc_rate < 20.0
        if low_otd and low_acc:
            disqualified = True
            disqualification_reason = "SLA_LOW_OTD_AND_ACCEPTANCE"
        elif low_otd:
            disqualified = True
            disqualification_reason = "SLA_LOW_OTD"
        elif low_acc:
            disqualified = True
            disqualification_reason = "SLA_LOW_ACCEPTANCE"

    return {
        "on_time_score": round(final_otd, 2),
        "acceptance_score": round(final_acc, 2),
        "disqualified": disqualified,
        "disqualification_reason": disqualification_reason,
        "metrics_summary": {
            "total_tenders": total_tenders,
            "accepted_tenders": accepted_tenders,
            "acceptance_rate": round(final_acc / 100.0, 3),
            "completed_loads": completed_loads,
            "on_time_deliveries": on_time_deliveries,
            "on_time_rate": round(final_otd / 100.0, 3),
            "lane_experience_count": lane_count,
        },
    }


def evaluate_anti_starvation(
    candidates: List[Dict[str, Any]],
    load_id: str,
    epsilon: float = 0.10,
    seed: Optional[str] = None,
    eval_timestamp: Optional[str] = None,
) -> Tuple[Optional[str], bool]:
    """
    Epsilon-greedy exploration (D-05, D-07, D-08):
    - Computes deterministic roll via SHA-256 of seed:load_id
    - In 10% (epsilon) of requests, picks eligible starved carrier (fewer than 5 lifetime loads
      or no tender in last 14+ days) and elevates to top slot
    """
    salt = f"{seed or ''}:{load_id}"
    hash_hex = hashlib.sha256(salt.encode("utf-8")).hexdigest()[:8]
    hash_int = int(hash_hex, 16)
    roll = hash_int / 0xFFFFFFFF

    if roll > epsilon:
        return None, False

    eval_dt = parse_iso_timestamp(eval_timestamp) or datetime.now(timezone.utc)
    starved_candidates: List[Dict[str, Any]] = []

    for c in candidates:
        if c.get("disqualified") is True:
            continue

        lifetime_vol = c.get("lifetime_volume", 0)
        last_tendered = c.get("last_tendered_at")

        is_starved = False
        if lifetime_vol < 5:
            is_starved = True
        elif last_tendered:
            lt_dt = parse_iso_timestamp(last_tendered)
            if lt_dt:
                days_inactive = (eval_dt - lt_dt).total_seconds() / 86400.0
                if days_inactive >= 14.0:
                    is_starved = True
            else:
                is_starved = True
        else:
            is_starved = True

        if is_starved:
            starved_candidates.append(c)

    if not starved_candidates:
        return None, False

    # Priority goes to least-recently tendered carrier (oldest or null first)
    def sort_key(c: Dict[str, Any]):
        lt = c.get("last_tendered_at")
        if not lt:
            return datetime.min.replace(tzinfo=timezone.utc)
        parsed = parse_iso_timestamp(lt)
        return parsed or datetime.min.replace(tzinfo=timezone.utc)

    starved_candidates.sort(key=sort_key)
    return starved_candidates[0]["carrier_id"], True


def rank_carriers(request_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Ranks candidate carriers for a given load specification based on composite performance,
    target rate benchmarking, and anti-starvation exploration.
    """
    load_id = request_data.get("load_id", "unknown-load")
    target_rate = request_data.get("target_rate_eur")
    corridor = request_data.get("corridor")
    candidates = request_data.get("candidates", [])
    raw_events = request_data.get("historical_events", [])
    eval_ts = request_data.get("eval_timestamp")
    epsilon = request_data.get("epsilon", 0.10)
    seed = request_data.get("seed")

    # Normalize weights (D-01): Default 40% OTD, 35% Acceptance, 25% Cost
    w_otd = float(request_data.get("weight_on_time", 0.40))
    w_acc = float(request_data.get("weight_acceptance", 0.35))
    w_cost = float(request_data.get("weight_cost", 0.25))

    total_w = w_otd + w_acc + w_cost
    if total_w > 0:
        w_otd /= total_w
        w_acc /= total_w
        w_cost /= total_w
    else:
        w_otd, w_acc, w_cost = 0.40, 0.35, 0.25

    scored_candidates: List[Dict[str, Any]] = []

    for cand in candidates:
        quoted_rate = float(cand.get("quoted_rate_eur", 0.0))
        cost_score = calculate_cost_score(quoted_rate, target_rate)
        metrics_eval = aggregate_carrier_metrics(cand, raw_events, corridor, eval_ts)

        otd_score = metrics_eval["on_time_score"]
        acc_score = metrics_eval["acceptance_score"]
        disqualified = metrics_eval["disqualified"]
        reason = metrics_eval["disqualification_reason"]

        if disqualified:
            composite_score = 0.0
        else:
            composite_score = round(
                (w_otd * otd_score) + (w_acc * acc_score) + (w_cost * cost_score), 2
            )

        scored_candidates.append(
            {
                "carrier_id": cand.get("carrier_id"),
                "carrier_name": cand.get("carrier_name"),
                "scac": cand.get("scac"),
                "quoted_rate_eur": quoted_rate,
                "lifetime_volume": cand.get("lifetime_volume", 0),
                "onboarded_at": cand.get("onboarded_at"),
                "last_tendered_at": cand.get("last_tendered_at"),
                "composite_score": composite_score,
                "sub_scores": {
                    "on_time_score": otd_score,
                    "acceptance_score": acc_score,
                    "cost_score": cost_score,
                },
                "disqualified": disqualified,
                "disqualification_reason": reason,
                "metrics_summary": metrics_eval["metrics_summary"],
                "is_exploration": False,
            }
        )

    # Deterministic Multi-Tier Sorting (D-16):
    # 1. Composite score DESC
    # 2. Quoted rate ASC
    # 3. Lifetime volume DESC
    # 4. Onboarded date ASC
    def tiebreaker_key(c: Dict[str, Any]):
        c_score = -c["composite_score"]
        rate = c["quoted_rate_eur"]
        vol = -c["lifetime_volume"]
        onboarded = c.get("onboarded_at") or "9999-12-31"
        return (c_score, rate, vol, onboarded, c["carrier_id"])

    scored_candidates.sort(key=tiebreaker_key)

    # Evaluate Anti-Starvation Exploration (D-05, D-07, D-08)
    elevated_carrier_id, exploration_triggered = evaluate_anti_starvation(
        scored_candidates, load_id, epsilon, seed, eval_ts
    )

    if exploration_triggered and elevated_carrier_id:
        elevated_idx = next(
            (i for i, c in enumerate(scored_candidates) if c["carrier_id"] == elevated_carrier_id),
            None,
        )
        if elevated_idx is not None and elevated_idx != 0:
            elevated = scored_candidates.pop(elevated_idx)
            elevated["is_exploration"] = True
            scored_candidates.insert(0, elevated)
        elif elevated_idx == 0:
            scored_candidates[0]["is_exploration"] = True

    # Assign integer ranks (1-indexed)
    for idx, c in enumerate(scored_candidates):
        c["rank"] = idx + 1

    return {
        "load_id": load_id,
        "corridor": corridor,
        "exploration_triggered": exploration_triggered,
        "ranked_carriers": scored_candidates,
    }
