import unittest
from core.ltl import match_partials


class TestLtl3DCapacity(unittest.TestCase):
    def setUp(self):
        self.base_route = {
            "id": "route-1",
            "label": "Corridor A -> B",
            "origin": {"lat": 46.0, "lng": 14.0},
            "destination": {"lat": 48.0, "lng": 14.0},
            "spare_kg": 10000.0,
            "spare_pallets": 15,
            "spare_volume_m3": 40.0,
        }

    def test_fits_all_three_dimensions(self):
        """Test 1: Partial fitting weight, pallets, and volume generates a valid suggestion with score and margin."""
        partial = {
            "id": "partial-1",
            "label": "Insertion 1",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 4000.0,
            "pallets": 6,
            "volume_m3": 15.0,
            "rate_eur": 450.0,
        }
        suggestions = match_partials([self.base_route], [partial])
        self.assertEqual(len(suggestions), 1)
        s = suggestions[0]
        self.assertEqual(s["route_id"], "route-1")
        self.assertEqual(s["partial_id"], "partial-1")
        self.assertGreater(s["margin_eur"], 0)
        self.assertGreater(s["score"], 0)

    def test_rejects_when_weight_exceeds_spare(self):
        """Test 2: Rejects partial when payload weight exceeds spare_kg."""
        heavy_partial = {
            "id": "partial-heavy",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 12000.0,  # exceeds 10,000 kg spare
            "pallets": 6,
            "volume_m3": 15.0,
            "rate_eur": 600.0,
        }
        suggestions = match_partials([self.base_route], [heavy_partial])
        self.assertEqual(len(suggestions), 0)

    def test_rejects_when_pallets_exceed_spare(self):
        """Test 3: Rejects partial when EUR pallets exceed spare_pallets even if weight and volume fit."""
        bulky_pallets = {
            "id": "partial-pallets",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 3000.0,  # fits weight (3,000 < 10,000)
            "pallets": 18,        # exceeds pallets (18 > 15)
            "volume_m3": 25.0,    # fits volume (25 < 40)
            "rate_eur": 500.0,
        }
        suggestions = match_partials([self.base_route], [bulky_pallets])
        self.assertEqual(len(suggestions), 0)

    def test_rejects_when_volume_exceeds_spare(self):
        """Test 4: Rejects partial when cubic volume exceeds spare_volume_m3 even if weight and pallets fit."""
        volumetric_partial = {
            "id": "partial-vol",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 2000.0,  # fits weight (2,000 < 10,000)
            "pallets": 8,         # fits pallets (8 < 15)
            "volume_m3": 45.0,    # exceeds volume (45 > 40)
            "rate_eur": 500.0,
        }
        suggestions = match_partials([self.base_route], [volumetric_partial])
        self.assertEqual(len(suggestions), 0)

    def test_calculates_accurate_remaining_spare_metrics(self):
        """Test 5: Verifies spare_after_kg, spare_after_pallets, and spare_after_volume_m3 are calculated accurately."""
        partial = {
            "id": "partial-1",
            "pickup": {"lat": 46.5, "lng": 14.0},
            "dropoff": {"lat": 47.5, "lng": 14.0},
            "weight_kg": 3500.0,
            "pallets": 5,
            "volume_m3": 12.5,
            "rate_eur": 400.0,
        }
        suggestions = match_partials([self.base_route], [partial])
        self.assertEqual(len(suggestions), 1)
        s = suggestions[0]

        # Route spare: 10,000 kg, 15 pallets, 40.0 m3
        # Partial: 3,500 kg, 5 pallets, 12.5 m3
        self.assertEqual(s["spare_after_kg"], 6500.0)
        self.assertEqual(s["spare_after_pallets"], 10)
        self.assertEqual(s["spare_after_volume_m3"], 27.5)


if __name__ == "__main__":
    unittest.main()
