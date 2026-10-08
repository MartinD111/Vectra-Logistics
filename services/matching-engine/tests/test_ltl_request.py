import copy
import json
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from main import app


class TestLtlRequestValidation(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.valid_legacy_route = {
            "id": "route-legacy",
            "origin": {"lat": 46.0, "lng": 14.0},
            "destination": {"lat": 48.0, "lng": 14.0},
            "spare_kg": 10000.0,
            "spare_pallets": 15.0,
            "spare_volume_m3": 40.0,
        }
        self.valid_partial = {
            "id": "partial-1",
            "weight_kg": 1000.0,
            "pallets": 2.0,
            "volume_m3": 5.0,
            "rate_eur": 500.0,
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
        }

    def payload(self, route=None, partial=None):
        return {
            "routes": [copy.deepcopy(route if route is not None else self.valid_legacy_route)],
            "partials": [copy.deepcopy(partial if partial is not None else self.valid_partial)],
        }

    def test_valid_legacy_route_is_normalized_before_matching(self):
        expected = [{"route_id": "route-legacy"}]
        with patch("main.match_partials", return_value=expected) as matcher:
            response = self.client.post("/ltl-match", json=self.payload())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"suggestions": expected})
        matcher.assert_called_once()
        routes, partials = matcher.call_args.args[:2]
        self.assertEqual(len(routes[0]["legs"]), 1)
        self.assertEqual(routes[0]["legs"][0]["spare_weight_kg"], 10000.0)
        self.assertEqual(len(routes[0]["stops"]), 2)
        self.assertEqual(partials[0]["weight_kg"], 1000.0)

    def test_valid_multi_stop_route_reaches_matcher(self):
        route = {
            "id": "route-multi",
            "stops": [
                {"sequence_index": 1, "lat": 46.0, "lng": 14.0},
                {"sequence_index": 2, "lat": 47.0, "lng": 14.0},
                {"sequence_index": 3, "lat": 48.0, "lng": 14.0},
            ],
            "legs": [
                {
                    "from_stop_idx": 0,
                    "to_stop_idx": 1,
                    "spare_weight_kg": 10000.0,
                    "spare_pallets": 15.0,
                    "spare_volume_m3": 40.0,
                },
                {
                    "from_stop_idx": 1,
                    "to_stop_idx": 2,
                    "spare_weight_kg": 9000.0,
                    "spare_pallets": 14.0,
                    "spare_volume_m3": 35.0,
                },
            ],
        }
        with patch("main.match_partials", return_value=[]) as matcher:
            response = self.client.post("/ltl-match", json=self.payload(route=route))

        self.assertEqual(response.status_code, 200)
        matcher.assert_called_once()
        self.assertEqual(len(matcher.call_args.args[0][0]["legs"]), 2)

    def assert_rejected_before_matching(self, payload, *, allow_nan=False):
        with patch("main.match_partials", return_value=[]) as matcher:
            if allow_nan:
                response = self.client.post(
                    "/ltl-match",
                    content=json.dumps(payload, allow_nan=True),
                    headers={"content-type": "application/json"},
                )
            else:
                response = self.client.post("/ltl-match", json=payload)
        self.assertEqual(response.status_code, 422)
        matcher.assert_not_called()

    def test_legacy_route_requires_every_capacity_dimension(self):
        route = copy.deepcopy(self.valid_legacy_route)
        del route["spare_volume_m3"]
        self.assert_rejected_before_matching(self.payload(route=route))

        ambiguous_legacy = copy.deepcopy(self.valid_legacy_route)
        ambiguous_legacy["legs"] = []
        self.assert_rejected_before_matching(self.payload(route=ambiguous_legacy))

    def test_route_relationship_and_capacity_errors_return_422(self):
        valid_stops_route = {
            "id": "route-stops",
            "stops": [
                {"sequence_index": 0, "lat": 46.0, "lng": 14.0},
                {"sequence_index": 1, "lat": 47.0, "lng": 14.0},
                {"sequence_index": 2, "lat": 48.0, "lng": 14.0},
            ],
            "legs": [
                {
                    "from_stop_idx": 0,
                    "to_stop_idx": 1,
                    "spare_weight_kg": 10000.0,
                    "spare_pallets": 15.0,
                    "spare_volume_m3": 40.0,
                },
                {
                    "from_stop_idx": 1,
                    "to_stop_idx": 2,
                    "spare_weight_kg": 10000.0,
                    "spare_pallets": 15.0,
                    "spare_volume_m3": 40.0,
                },
            ],
        }

        short_legs = copy.deepcopy(valid_stops_route)
        short_legs["legs"].pop()
        reordered_legs = copy.deepcopy(valid_stops_route)
        reordered_legs["legs"].reverse()
        negative_capacity = copy.deepcopy(valid_stops_route)
        negative_capacity["legs"][0]["spare_weight_kg"] = -1
        missing_capacity = copy.deepcopy(valid_stops_route)
        del missing_capacity["legs"][0]["spare_volume_m3"]
        out_of_range_stop = copy.deepcopy(valid_stops_route)
        out_of_range_stop["stops"][1]["lat"] = 91.0
        reordered_stop_sequence = copy.deepcopy(valid_stops_route)
        reordered_stop_sequence["stops"][1]["sequence_index"] = 2

        for name, route in (
            ("short legs", short_legs),
            ("reordered legs", reordered_legs),
            ("negative capacity", negative_capacity),
            ("missing capacity", missing_capacity),
            ("out of range stop", out_of_range_stop),
            ("reordered stop sequence", reordered_stop_sequence),
        ):
            with self.subTest(case=name):
                response_payload = self.payload(route=route)
                self.assert_rejected_before_matching(response_payload)

    def test_non_finite_capacity_is_rejected_before_matching(self):
        route = copy.deepcopy(self.valid_legacy_route)
        route["spare_pallets"] = float("nan")
        self.assert_rejected_before_matching(self.payload(route=route), allow_nan=True)

    def test_partial_requires_valid_dimensions_and_coordinates(self):
        missing_pickup = copy.deepcopy(self.valid_partial)
        del missing_pickup["pickup"]
        non_finite_weight = copy.deepcopy(self.valid_partial)
        non_finite_weight["weight_kg"] = float("inf")
        negative_volume = copy.deepcopy(self.valid_partial)
        negative_volume["volume_m3"] = -1

        for name, partial, allow_nan in (
            ("missing pickup", missing_pickup, False),
            ("non finite weight", non_finite_weight, True),
            ("negative volume", negative_volume, False),
        ):
            with self.subTest(case=name):
                self.assert_rejected_before_matching(self.payload(partial=partial), allow_nan=allow_nan)


if __name__ == "__main__":
    unittest.main()
