import unittest
from core.compatibility import check_cargo_compatibility, is_adr_pair_prohibited, PROHIBITED_ADR_PAIRS


class TestCargoCompatibility(unittest.TestCase):
    def test_standard_ambient_freight(self):
        """Standard ambient freight on ambient curtainsider returns (True, None)."""
        ok, reason = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="ambient",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertTrue(ok)
        self.assertIsNone(reason)

    def test_refrigerated_or_frozen_on_ambient_curtainsider_rejected(self):
        """Refrigerated or frozen cargo on ambient curtainsider is rejected."""
        ok_reefer, reason_reefer = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="refrigerated",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_reefer)
        self.assertIn("no active refrigeration", reason_reefer)

        ok_frozen, reason_frozen = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="frozen",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_frozen)
        self.assertIn("no active refrigeration", reason_frozen)

    def test_refrigerated_or_frozen_on_dry_van_rejected(self):
        """Refrigerated or frozen cargo on dry van is rejected."""
        ok, reason = check_cargo_compatibility(
            equipment_type="dry_van",
            load_temp_regime="ambient",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="refrigerated",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok)
        self.assertIn("no active refrigeration", reason)

    def test_single_reefer_set_to_refrigerated(self):
        """Single reefer set to refrigerated accepts refrigerated and ambient, but rejects frozen."""
        ok_refrig, _ = check_cargo_compatibility(
            equipment_type="reefer_single",
            load_temp_regime="refrigerated",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="refrigerated",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertTrue(ok_refrig)

        ok_amb, _ = check_cargo_compatibility(
            equipment_type="reefer_single",
            load_temp_regime="refrigerated",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="ambient",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertTrue(ok_amb)

        ok_frozen, reason_frozen = check_cargo_compatibility(
            equipment_type="reefer_single",
            load_temp_regime="refrigerated",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="frozen",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_frozen)
        self.assertIn("cannot maintain frozen", reason_frozen)

    def test_single_reefer_set_to_frozen(self):
        """Single reefer set to frozen rejects refrigerated and ambient."""
        ok_refrig, reason_refrig = check_cargo_compatibility(
            equipment_type="reefer_single",
            load_temp_regime="frozen",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="refrigerated",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_refrig)
        self.assertIn("cannot co-load refrigerated cargo", reason_refrig)

        ok_amb, reason_amb = check_cargo_compatibility(
            equipment_type="reefer_single",
            load_temp_regime="frozen",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="ambient",
            partial_adr_class="none",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_amb)
        self.assertIn("cannot co-load ambient cargo", reason_amb)

    def test_single_reefer_no_regime_set(self):
        """Single reefer with no set regime accepts any regime."""
        for temp in ["ambient", "refrigerated", "frozen"]:
            ok, reason = check_cargo_compatibility(
                equipment_type="reefer_single",
                load_temp_regime=None,
                load_adr_classes=[],
                load_is_food_grade=False,
                adr_certified=False,
                partial_temp_regime=temp,
                partial_adr_class="none",
                partial_is_food_grade=False,
            )
            self.assertTrue(ok, f"Failed for temp={temp}: {reason}")

    def test_multi_reefer_accepts_all_combinations(self):
        """Multi reefer accepts any temperature combination."""
        for l_temp in ["ambient", "refrigerated", "frozen"]:
            for p_temp in ["ambient", "refrigerated", "frozen"]:
                ok, reason = check_cargo_compatibility(
                    equipment_type="reefer_multi",
                    load_temp_regime=l_temp,
                    load_adr_classes=[],
                    load_is_food_grade=False,
                    adr_certified=False,
                    partial_temp_regime=p_temp,
                    partial_adr_class="none",
                    partial_is_food_grade=False,
                )
                self.assertTrue(ok, f"Failed for {l_temp} + {p_temp}: {reason}")

    def test_adr_certification_guard(self):
        """ADR shipment rejected if vehicle is not adr_certified, accepted if certified."""
        ok_uncert, reason_uncert = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=False,
            partial_temp_regime="ambient",
            partial_adr_class="class_3",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_uncert)
        self.assertIn("not ADR certified", reason_uncert)

        ok_cert, reason_cert = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=[],
            load_is_food_grade=False,
            adr_certified=True,
            partial_temp_regime="ambient",
            partial_adr_class="class_3",
            partial_is_food_grade=False,
        )
        self.assertTrue(ok_cert)
        self.assertIsNone(reason_cert)

    def test_class_1_explosive_prohibitions(self):
        """Class 1 explosive rejected when load has Class 3 flammable or any dangerous class."""
        ok, reason = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=["class_3"],
            load_is_food_grade=False,
            adr_certified=True,
            partial_temp_regime="ambient",
            partial_adr_class="class_1",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok)
        self.assertIn("ADR mixed loading prohibited", reason)

        # Symmetry: partial is class_3, existing is class_1
        ok_sym, reason_sym = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=["class_1"],
            load_is_food_grade=False,
            adr_certified=True,
            partial_temp_regime="ambient",
            partial_adr_class="class_3",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_sym)
        self.assertIn("ADR mixed loading prohibited", reason_sym)

    def test_class_5_oxidizer_prohibitions(self):
        """Class 5 oxidizer rejected when load has Class 3 flammable liquid or Class 4 flammable solid."""
        for flamm in ["class_2", "class_3", "class_4"]:
            ok, reason = check_cargo_compatibility(
                equipment_type="ambient_curtainsider",
                load_temp_regime="ambient",
                load_adr_classes=[flamm],
                load_is_food_grade=False,
                adr_certified=True,
                partial_temp_regime="ambient",
                partial_adr_class="class_5",
                partial_is_food_grade=False,
            )
            self.assertFalse(ok, f"Class 5 should be prohibited with {flamm}")
            self.assertIn("ADR mixed loading prohibited", reason)

    def test_food_grade_vs_class_6_toxic(self):
        """Class 6 toxic rejected when load has food-grade goods, and food-grade rejected when load has class 6."""
        # Toxic partial + food-grade existing load
        ok_toxic, reason_toxic = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=[],
            load_is_food_grade=True,
            adr_certified=True,
            partial_temp_regime="ambient",
            partial_adr_class="class_6",
            partial_is_food_grade=False,
        )
        self.assertFalse(ok_toxic)
        self.assertIn("cannot be co-loaded with food-grade", reason_toxic)

        # Food-grade partial + toxic existing load
        ok_food, reason_food = check_cargo_compatibility(
            equipment_type="ambient_curtainsider",
            load_temp_regime="ambient",
            load_adr_classes=["class_6"],
            load_is_food_grade=False,
            adr_certified=True,
            partial_temp_regime="ambient",
            partial_adr_class="none",
            partial_is_food_grade=True,
        )
        self.assertFalse(ok_food)
        self.assertIn("cannot be co-loaded with Class 6 toxic", reason_food)

    def test_adr_pair_prohibited_function(self):
        """Direct test of helper function is_adr_pair_prohibited."""
        self.assertTrue(is_adr_pair_prohibited("class_1", "class_2"))
        self.assertTrue(is_adr_pair_prohibited("class_2", "class_1"))
        self.assertTrue(is_adr_pair_prohibited("class_5", "class_3"))
        self.assertFalse(is_adr_pair_prohibited("class_3", "class_8"))
        self.assertFalse(is_adr_pair_prohibited("class_3", "class_3"))
        self.assertFalse(is_adr_pair_prohibited("none", "class_1"))
        self.assertFalse(is_adr_pair_prohibited(None, "class_1"))


if __name__ == "__main__":
    unittest.main()
