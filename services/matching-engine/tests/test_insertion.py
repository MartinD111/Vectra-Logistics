import copy
import unittest
from core.insertion import find_optimal_insertion
from core.ltl import match_partials


class TestMultiStopInsertion(unittest.TestCase):
    def setUp(self):
        self.three_stop_route = {
            "id": "route-multi-1",
            "label": "Ljubljana -> Graz -> Vienna",
            "equipment_type": "ambient_curtainsider",
            "current_temp_regime": "ambient",
            "adr_certified": True,
            "stops": [
                {"sequence_index": 0, "lat": 46.0, "lng": 14.0, "location_name": "Ljubljana"},
                {"sequence_index": 1, "lat": 47.0, "lng": 14.0, "location_name": "Graz"},
                {"sequence_index": 2, "lat": 48.0, "lng": 14.0, "location_name": "Vienna"},
            ],
            "legs": [
                {
                    "from_stop_idx": 0,
                    "to_stop_idx": 1,
                    "spare_weight_kg": 10000.0,
                    "spare_pallets": 15,
                    "spare_volume_m3": 40.0,
                },
                {
                    "from_stop_idx": 1,
                    "to_stop_idx": 2,
                    "spare_weight_kg": 10000.0,
                    "spare_pallets": 15,
                    "spare_volume_m3": 40.0,
                },
            ],
            "spare_kg": 10000.0,
            "spare_pallets": 15,
            "spare_volume_m3": 40.0,
        }

    def test_find_optimal_insertion_same_leg(self):
        """Test 1: Optimal insertion within leg 1 is correctly identified with pickup_idx=1, dropoff_idx=1."""
        pickup = (47.2, 14.0)
        dropoff = (47.8, 14.0)
        best = find_optimal_insertion(
            stops=self.three_stop_route["stops"],
            legs=self.three_stop_route["legs"],
            pickup=pickup,
            dropoff=dropoff,
            weight_kg=3000.0,
            pallets=4,
            volume_m3=10.0,
            max_detour_pct=30.0,
        )
        self.assertIsNotNone(best)
        self.assertEqual(best["pickup_idx"], 1)
        self.assertEqual(best["dropoff_idx"], 1)
        self.assertAlmostEqual(best["detour_km"], 0.0, delta=0.5)

    def test_bottleneck_leg_capacity_rejection(self):
        """Test 2: Spanning leg 0 (2t spare) and leg 1 (10t spare) rejects 5t cargo, but leg 1 alone accepts it."""
        route_with_bottleneck = {
            "id": "route-bottleneck",
            "label": "Bottleneck Corridor",
            "equipment_type": "ambient_curtainsider",
            "stops": self.three_stop_route["stops"],
            "legs": [
                {
                    "from_stop_idx": 0,
                    "to_stop_idx": 1,
                    "spare_weight_kg": 2000.0,  # Only 2t spare on leg 0!
                    "spare_pallets": 15,
                    "spare_volume_m3": 40.0,
                },
                {
                    "from_stop_idx": 1,
                    "to_stop_idx": 2,
                    "spare_weight_kg": 10000.0,  # 10t spare on leg 1
                    "spare_pallets": 15,
                    "spare_volume_m3": 40.0,
                },
            ],
            "spare_kg": 2000.0,
        }

        # Candidate A: Pickup in leg 0 (46.5), Dropoff in leg 1 (47.5) -> spans leg 0 and 1 -> 5000 kg > 2000 kg
        partial_spanning = {
            "id": "partial-spanning",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 5000.0,
            "pallets": 6,
            "volume_m3": 15.0,
            "rate_eur": 600.0,
        }
        res_spanning = match_partials([route_with_bottleneck], [partial_spanning])
        self.assertEqual(len(res_spanning), 0)

        # Candidate B: Pickup in leg 1 (47.2), Dropoff in leg 1 (47.8) -> only leg 1 -> 5000 kg <= 10000 kg
        partial_leg1_only = {
            "id": "partial-leg1",
            "pickup": {"lat": 47.2, "lng": 14.0},
            "dropoff": {"lat": 47.8, "lng": 14.0},
            "weight_kg": 5000.0,
            "pallets": 6,
            "volume_m3": 15.0,
            "rate_eur": 500.0,
        }
        res_leg1 = match_partials([route_with_bottleneck], [partial_leg1_only])
        self.assertEqual(len(res_leg1), 1)
        self.assertEqual(res_leg1[0]["pickup_stop_idx"], 1)
        self.assertEqual(res_leg1[0]["dropoff_stop_idx"], 1)
        self.assertEqual(res_leg1[0]["spare_after_kg"], 5000.0)

    def test_excessive_detour_rejection(self):
        """Test 3: Detour exceeding max_detour_pct is rejected."""
        far_pickup = (46.5, 18.0)  # ~300 km east of line
        far_dropoff = (47.5, 14.0)
        best = find_optimal_insertion(
            stops=self.three_stop_route["stops"],
            legs=self.three_stop_route["legs"],
            pickup=far_pickup,
            dropoff=far_dropoff,
            weight_kg=2000.0,
            pallets=4,
            volume_m3=10.0,
            max_detour_pct=30.0,
        )
        self.assertIsNone(best)

    def test_cargo_compatibility_in_match_partials(self):
        """Test 4: Cargo compatibility gates reject incompatible temperature in match_partials."""
        frozen_partial = {
            "id": "partial-frozen",
            "pickup": {"lat": 47.2, "lng": 14.0},
            "dropoff": {"lat": 47.8, "lng": 14.0},
            "weight_kg": 2000.0,
            "pallets": 4,
            "volume_m3": 10.0,
            "rate_eur": 600.0,
            "temp_regime": "frozen",
        }
        # Ambient curtainsider rejects frozen cargo
        suggestions = match_partials([self.three_stop_route], [frozen_partial])
        self.assertEqual(len(suggestions), 0)

    def test_adr_certification_in_match_partials(self):
        """Test 5: ADR cargo is rejected if route vehicle is not ADR certified."""
        uncertified_route = dict(self.three_stop_route)
        uncertified_route["id"] = "route-uncertified"
        uncertified_route["adr_certified"] = False

        adr_partial = {
            "id": "partial-adr",
            "pickup": {"lat": 47.2, "lng": 14.0},
            "dropoff": {"lat": 47.8, "lng": 14.0},
            "weight_kg": 2000.0,
            "pallets": 4,
            "volume_m3": 10.0,
            "rate_eur": 600.0,
            "adr_class": "class_3",
        }
        suggestions = match_partials([uncertified_route], [adr_partial])
        self.assertEqual(len(suggestions), 0)

    def test_reefer_surcharge_calculation(self):
        """Test 6: Reefer route applies €0.10/km surcharge (+€1.30/km effective rate)."""
        reefer_route = dict(self.three_stop_route)
        reefer_route["id"] = "route-reefer"
        reefer_route["equipment_type"] = "reefer_single"
        reefer_route["current_temp_regime"] = "refrigerated"

        # Deviation of a few kilometers
        deviated_partial = {
            "id": "partial-reefer",
            "pickup": {"lat": 47.2, "lng": 14.2},  # slight detour off the 14.0 meridian
            "dropoff": {"lat": 47.8, "lng": 14.2},
            "weight_kg": 3000.0,
            "pallets": 5,
            "volume_m3": 12.0,
            "rate_eur": 500.0,
            "temp_regime": "refrigerated",
        }
        suggestions = match_partials([reefer_route], [deviated_partial])
        self.assertEqual(len(suggestions), 1)
        s = suggestions[0]
        self.assertGreater(s["detour_km"], 0)
        # Verify rate applied was 1.30 (detour_km * 1.30 rounded)
        expected_cost = round(s["detour_km"] * 1.30, 2)
        self.assertEqual(s["detour_cost_eur"], expected_cost)

    def test_core_rejects_malformed_legs_and_capacity_values(self):
        valid_legs = copy.deepcopy(self.three_stop_route["legs"])
        cases = {}

        cases["missing leg"] = valid_legs[:1]
        cases["extra leg"] = valid_legs + [copy.deepcopy(valid_legs[-1])]
        cases["reordered legs"] = list(reversed(valid_legs))
        cases["null leg"] = [copy.deepcopy(valid_legs[0]), None]

        missing_capacity = copy.deepcopy(valid_legs)
        missing_capacity[0].pop("spare_pallets")
        cases["missing capacity dimension"] = missing_capacity

        null_capacity = copy.deepcopy(valid_legs)
        null_capacity[0]["spare_weight_kg"] = None
        cases["null capacity"] = null_capacity

        negative_capacity = copy.deepcopy(valid_legs)
        negative_capacity[0]["spare_weight_kg"] = -1
        cases["negative capacity"] = negative_capacity

        nan_capacity = copy.deepcopy(valid_legs)
        nan_capacity[0]["spare_pallets"] = float("nan")
        cases["NaN capacity"] = nan_capacity

        infinite_capacity = copy.deepcopy(valid_legs)
        infinite_capacity[0]["spare_volume_m3"] = float("inf")
        cases["infinite capacity"] = infinite_capacity

        mismatched_bounds = copy.deepcopy(valid_legs)
        mismatched_bounds[0]["to_stop_idx"] = 2
        cases["mismatched indices"] = mismatched_bounds

        for name, legs in cases.items():
            with self.subTest(case=name):
                result = find_optimal_insertion(
                    stops=self.three_stop_route["stops"],
                    legs=legs,
                    pickup=(47.2, 14.0),
                    dropoff=(47.8, 14.0),
                    weight_kg=3000.0,
                    pallets=4,
                    volume_m3=10.0,
                    max_detour_pct=30.0,
                )
                self.assertIsNone(result)

    def test_core_rejects_out_of_range_coordinates(self):
        invalid_stops = []
        latitude_stop = copy.deepcopy(self.three_stop_route["stops"])
        latitude_stop[1]["lat"] = 90.1
        invalid_stops.append(latitude_stop)
        longitude_stop = copy.deepcopy(self.three_stop_route["stops"])
        longitude_stop[1]["lng"] = -180.1
        invalid_stops.append(longitude_stop)

        for stops in invalid_stops:
            with self.subTest(stops=stops[1]):
                self.assertIsNone(
                    find_optimal_insertion(
                        stops=stops,
                        legs=self.three_stop_route["legs"],
                        pickup=(47.2, 14.0),
                        dropoff=(47.8, 14.0),
                        weight_kg=3000.0,
                        pallets=4,
                        volume_m3=10.0,
                        max_detour_pct=30.0,
                    )
                )

        invalid_partials = [
            ((90.1, 14.0), (47.8, 14.0)),
            ((47.2, -180.1), (47.8, 14.0)),
            ((47.2, 14.0), (-90.1, 14.0)),
            ((47.2, 14.0), (47.8, 180.1)),
        ]
        for pickup, dropoff in invalid_partials:
            with self.subTest(pickup=pickup, dropoff=dropoff):
                self.assertIsNone(
                    find_optimal_insertion(
                        stops=self.three_stop_route["stops"],
                        legs=self.three_stop_route["legs"],
                        pickup=pickup,
                        dropoff=dropoff,
                        weight_kg=3000.0,
                        pallets=4,
                        volume_m3=10.0,
                        max_detour_pct=30.0,
                    )
                )

    def test_fifty_ton_partial_cannot_use_missing_route_capacity(self):
        incomplete_route = {
            "id": "route-missing-capacity",
            "origin": {"lat": 46.0, "lng": 14.0},
            "destination": {"lat": 48.0, "lng": 14.0},
            "spare_kg": 100000.0,
            "spare_pallets": 999.0,
            # Missing volume must invalidate the legacy route rather than defaulting.
        }
        fifty_ton_partial = {
            "id": "partial-50000kg",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 50000.0,
            "pallets": 20,
            "volume_m3": 50.0,
            "rate_eur": 1000.0,
        }
        self.assertEqual(match_partials([incomplete_route], [fifty_ton_partial]), [])

    def test_valid_capacity_on_every_spanned_leg_still_matches(self):
        partial = {
            "id": "partial-valid-span",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 1000.0,
            "pallets": 2,
            "volume_m3": 5.0,
            "rate_eur": 600.0,
        }
        suggestions = match_partials([self.three_stop_route], [partial])
        self.assertEqual(len(suggestions), 1)
        self.assertEqual(suggestions[0]["partial_id"], "partial-valid-span")


if __name__ == "__main__":
    unittest.main()
