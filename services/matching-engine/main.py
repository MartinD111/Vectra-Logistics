from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from core.scorer import calculate_match_score
from core.ltl import match_partials
from core.bundler import build_bundles
from core.carrier_ranker import rank_carriers

app = FastAPI(title="VECTRA Matching Engine")


class RouteStop(BaseModel):
    id: Optional[str] = None
    sequence_index: int = 0
    stop_type: str = "relay"
    lat: float
    lng: float
    location_name: Optional[str] = None


class RouteLeg(BaseModel):
    from_stop_idx: int
    to_stop_idx: int
    spare_weight_kg: float = 0.0
    spare_pallets: float = 0.0
    spare_volume_m3: float = 0.0


class LtlRoute(BaseModel):
    id: str
    label: Optional[str] = None
    origin: Optional[Dict[str, float]] = None
    destination: Optional[Dict[str, float]] = None
    spare_kg: Optional[float] = 0.0
    spare_pallets: Optional[float] = 999.0
    spare_volume_m3: Optional[float] = 999.0
    stops: Optional[List[RouteStop]] = None
    legs: Optional[List[RouteLeg]] = None
    equipment_type: Optional[str] = "ambient_curtainsider"
    adr_certified: Optional[bool] = False
    current_temp_regime: Optional[str] = "ambient"
    adr_classes: Optional[List[str]] = None
    is_food_grade: Optional[bool] = False


class LtlPartial(BaseModel):
    id: str
    label: Optional[str] = None
    weight_kg: float = 0.0
    pallets: float = 0.0
    volume_m3: float = 0.0
    rate_eur: float = 0.0
    pickup: Optional[Dict[str, float]] = None
    dropoff: Optional[Dict[str, float]] = None
    temp_regime: Optional[str] = "ambient"
    temp_min_c: Optional[float] = None
    temp_max_c: Optional[float] = None
    adr_class: Optional[str] = "none"
    is_food_grade: Optional[bool] = False


class LtlSuggestion(BaseModel):
    route_id: str
    route_label: Optional[str] = None
    partial_id: str
    partial_label: Optional[str] = None
    detour_km: float
    detour_pct: float
    detour_min: int
    detour_cost_eur: float
    added_revenue_eur: float
    margin_eur: float
    score: int
    pickup_stop_idx: Optional[int] = None
    dropoff_stop_idx: Optional[int] = None
    spare_after_kg: Optional[float] = None
    spare_after_pallets: Optional[int] = None
    spare_after_volume_m3: Optional[float] = None


class MatchRequest(BaseModel):
    type: str  # "shipment" or "capacity"
    data: Dict[str, Any]


class BatchMatchRequest(BaseModel):
    shipments: List[Dict[str, Any]]
    capacities: List[Dict[str, Any]]


class LtlMatchRequest(BaseModel):
    routes: List[Dict[str, Any]]
    partials: List[Dict[str, Any]]
    max_detour_pct: Optional[float] = None
    cost_per_km: Optional[float] = None


class LtlBundleRequest(BaseModel):
    partials: List[Dict[str, Any]]
    max_detour_pct: Optional[float] = 30.0
    max_shipments_per_bundle: Optional[int] = 5


class CandidateQuote(BaseModel):
    carrier_id: str
    carrier_name: Optional[str] = None
    scac: Optional[str] = None
    quoted_rate_eur: float
    lifetime_volume: Optional[int] = 0
    onboarded_at: Optional[str] = None
    last_tendered_at: Optional[str] = None
    historical_metrics: Optional[Dict[str, Any]] = None


class HistoricalEvent(BaseModel):
    carrier_id: str
    event_type: str
    timestamp: str
    lane: Optional[str] = None
    on_time: Optional[bool] = None
    cost_eur: Optional[float] = None


class RankCarriersRequest(BaseModel):
    load_id: str
    target_rate_eur: Optional[float] = None
    corridor: Optional[str] = None
    candidates: List[CandidateQuote]
    historical_events: Optional[List[HistoricalEvent]] = []
    weight_on_time: Optional[float] = 0.40
    weight_acceptance: Optional[float] = 0.35
    weight_cost: Optional[float] = 0.25
    epsilon: Optional[float] = 0.10
    seed: Optional[str] = None
    eval_timestamp: Optional[str] = None


@app.get("/ping")
async def ping():
    return {"status": "OK", "service": "VECTRA Matching Engine"}


@app.post("/match")
async def match_single(request: MatchRequest):
    """
    Called when a single new shipment or capacity is added.
    For the MVP this is a mock returning a hardcoded score.
    """
    dummy_match = {
        "shipment_id": request.data.get("id", "unknown"),
        "capacity_listing_id": "dummy-capacity-id",
        "match_score": 85,
        "detour_distance_km": 12.5,
        "added_time_minutes": 18,
        "estimated_revenue": 150.00,
    }
    return {"matches": [dummy_match]}


@app.post("/batch-match")
async def batch_match(request: BatchMatchRequest):
    """
    Scheduled job calls this every 5 minutes.
    We cross-reference all pending shipments against all available capacities.
    """
    results = []
    for shipment in request.shipments:
        for capacity in request.capacities:
            score, detour, time_added = calculate_match_score(shipment, capacity)
            if score > 75 and detour <= 15:  # 15% Detour limit
                results.append(
                    {
                        "shipment_id": shipment.get("id"),
                        "capacity_listing_id": capacity.get("id"),
                        "match_score": score,
                        "detour_distance_km": detour,
                        "added_time_minutes": time_added,
                        "estimated_revenue": shipment.get("cargo_weight_kg", 0) * 0.1,  # dummy calc
                    }
                )
    return {"matches": results}


@app.post("/ltl-match")
async def ltl_match(request: LtlMatchRequest):
    """
    Silent LTL matching (Phase 7 & Phase 74): scan active routes against unassigned
    partial loads and return profitable multi-stop detour insertions.
    """
    kwargs = {}
    if request.max_detour_pct is not None:
        kwargs["max_detour_pct"] = request.max_detour_pct
    if request.cost_per_km is not None:
        kwargs["cost_per_km"] = request.cost_per_km
    suggestions = match_partials(request.routes, request.partials, **kwargs)
    return {"suggestions": suggestions}


@app.post("/ltl-bundle")
async def ltl_bundle(request: LtlBundleRequest):
    """
    Multi-shipment freight bundling (Phase 75 & Phase 76): scan unassigned partial
    shipments and assemble consolidated multi-stop bundles of 2-5 shipments.
    """
    bundles = build_bundles(
        partials=request.partials,
        max_detour_pct=request.max_detour_pct if request.max_detour_pct is not None else 30.0,
        max_shipments_per_bundle=request.max_shipments_per_bundle if request.max_shipments_per_bundle is not None else 5,
    )
    return {"bundles": bundles}


@app.post("/rank-carriers")
async def rank_carriers_endpoint(request: RankCarriersRequest):
    """
    Algorithmic Carrier Ranking (Phase 79 / TENDER-02): scores and ranks candidate carriers
    based on historical OTD, acceptance rate, cost ratio, credibility lane blending,
    SLA disqualification, and anti-starvation exploration.
    """
    return rank_carriers(request.model_dump())
