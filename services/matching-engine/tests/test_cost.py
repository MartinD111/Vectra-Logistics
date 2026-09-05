import unittest
from core.cost import calculate_detour_metrics, DEFAULT_BASE_COST_PER_KM, DEFAULT_REEFER_SURCHARGE_KM


class TestDetourCost(unittest.TestCase):
    def test_standard_ambient_detour(self):
        """Standard ambient detour of 50 km on base 500 km."""
        pct, cost, total_min, rate = calculate_detour_metrics(
            detour_km=50.0,
            base_dist_km=500.0,
            cost_per_km=None,
            is_reefer=False,
        )
        self.assertEqual(pct, 10.0)
        self.assertEqual(cost, 60.00)
        self.assertEqual(total_min, 102)  # 42 min driving + 60 min handling
        self.assertEqual(rate, 1.20)

    def test_reefer_surcharge(self):
        """Reefer surcharge adds €0.10/km to base rate."""
        pct, cost, total_min, rate = calculate_detour_metrics(
            detour_km=50.0,
            base_dist_km=500.0,
            cost_per_km=None,
            is_reefer=True,
        )
        self.assertEqual(pct, 10.0)
        self.assertEqual(cost, 65.00)  # 50 * 1.30
        self.assertEqual(total_min, 102)
        self.assertEqual(rate, 1.30)

    def test_custom_cost_override(self):
        """Custom cost_per_km override takes precedence."""
        pct, cost, total_min, rate = calculate_detour_metrics(
            detour_km=50.0,
            base_dist_km=500.0,
            cost_per_km=1.50,
            is_reefer=True,  # Even with reefer, custom explicit rate is used
        )
        self.assertEqual(pct, 10.0)
        self.assertEqual(cost, 75.00)  # 50 * 1.50
        self.assertEqual(rate, 1.50)

    def test_zero_base_distance(self):
        """Zero base distance returns detour_pct = 0.0 without division by zero."""
        pct, cost, total_min, rate = calculate_detour_metrics(
            detour_km=25.0,
            base_dist_km=0.0,
        )
        self.assertEqual(pct, 0.0)
        self.assertEqual(cost, 30.00)  # 25 * 1.20
        self.assertEqual(rate, 1.20)

    def test_negative_detour_clamped(self):
        """Negative detour distance is clamped to 0.0."""
        pct, cost, total_min, rate = calculate_detour_metrics(
            detour_km=-10.0,
            base_dist_km=200.0,
        )
        self.assertEqual(pct, 0.0)
        self.assertEqual(cost, 0.0)
        self.assertEqual(total_min, 60)  # 0 driving + 60 min handling
        self.assertEqual(rate, 1.20)

    def test_custom_handling_time(self):
        """Custom handling time per stop alters total minutes."""
        pct, cost, total_min, rate = calculate_detour_metrics(
            detour_km=70.0,
            base_dist_km=700.0,
            handling_time_per_stop_min=15,
        )
        self.assertEqual(pct, 10.0)
        self.assertEqual(cost, 84.00)  # 70 * 1.20
        self.assertEqual(total_min, 60 + 30)  # 60 min driving + 2*15 handling = 90


if __name__ == "__main__":
    unittest.main()
