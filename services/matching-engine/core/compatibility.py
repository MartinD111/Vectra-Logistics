from typing import Tuple, List, Optional, Set

PROHIBITED_ADR_PAIRS: Set[Tuple[str, str]] = {
    # Class 1 (Explosives) prohibited with all other dangerous classes (ADR 7.5.2)
    ("class_1", "class_2"), ("class_1", "class_3"), ("class_1", "class_4"),
    ("class_1", "class_5"), ("class_1", "class_6"), ("class_1", "class_7"),
    ("class_1", "class_8"), ("class_1", "class_9"),
    # Class 5 (Oxidizers) prohibited with flammables
    ("class_5", "class_2"), ("class_5", "class_3"), ("class_5", "class_4"),
}


def is_adr_pair_prohibited(c1: str, c2: str) -> bool:
    if not c1 or not c2 or c1 == "none" or c2 == "none" or c1 == c2:
        return False
    return (c1, c2) in PROHIBITED_ADR_PAIRS or (c2, c1) in PROHIBITED_ADR_PAIRS


def check_cargo_compatibility(
    equipment_type: Optional[str],
    load_temp_regime: Optional[str],
    load_adr_classes: Optional[List[str]],
    load_is_food_grade: bool,
    adr_certified: bool,
    partial_temp_regime: Optional[str],
    partial_adr_class: Optional[str],
    partial_is_food_grade: bool,
) -> Tuple[bool, Optional[str]]:
    """
    Validates trailer capability, temperature regime, ADR dangerous goods segregation,
    and food-grade protection rules.
    Returns (True, None) if compatible, or (False, reason) if rejected.
    """
    eq = equipment_type or "ambient_curtainsider"
    p_temp = partial_temp_regime or "ambient"
    l_temp = load_temp_regime or "ambient"
    p_adr = partial_adr_class or "none"
    existing_adr_list = load_adr_classes or []

    # 1. ADR Certification Guard
    if p_adr != "none" and not adr_certified:
        return False, f"Cargo requires ADR ({p_adr}) but vehicle is not ADR certified"

    # 2. Food Grade vs Toxic Guard (ADR 7.5.4)
    if p_adr == "class_6" and load_is_food_grade:
        return False, "Class 6 toxic substance cannot be co-loaded with food-grade goods"
    if partial_is_food_grade and "class_6" in existing_adr_list:
        return False, "Food-grade cargo cannot be co-loaded with Class 6 toxic substances"

    # 3. ADR Mixed Loading Prohibitions (ADR 7.5.2)
    for existing_adr in existing_adr_list:
        if is_adr_pair_prohibited(p_adr, existing_adr):
            return False, f"ADR mixed loading prohibited: {p_adr} with {existing_adr}"

    # 4. Temperature Control & Trailer Capability
    if eq in ("ambient_curtainsider", "dry_van"):
        if p_temp != "ambient":
            return False, f"Trailer type '{eq}' has no active refrigeration for {p_temp} cargo"

    elif eq == "reefer_single":
        if load_temp_regime:
            if l_temp == "frozen":
                if p_temp != "frozen":
                    return False, f"Single-temp reefer set to frozen cannot co-load {p_temp} cargo"
            elif l_temp == "refrigerated":
                if p_temp == "frozen":
                    return False, "Single-temp reefer set to refrigerated cannot maintain frozen cargo (-18°C)"
            elif l_temp == "ambient":
                if p_temp != "ambient":
                    return False, f"Single-temp reefer set to ambient cannot cool {p_temp} cargo"

    # reefer_multi supports all combinations due to independent compartments

    return True, None
