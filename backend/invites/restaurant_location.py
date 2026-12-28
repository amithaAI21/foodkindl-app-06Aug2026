"""Resolve FoodKindl partner coordinates without accepting unrelated city matches."""
import hashlib
import json
import math
import re
import unicodedata

from django.core.cache import cache
from django.core.exceptions import ValidationError

from .geocoding import _request_ors_geocode

LOCATION_FIELDS = ("name", "address", "locality", "city", "pincode")
FIELD_LIMITS = {"name": 220, "address": 1000, "locality": 180, "city": 120, "pincode": 12}
AREA_LAYERS = {"neighbourhood", "neighborhood", "locality", "borough", "localadmin"}
PRECISE_LAYERS = {"address", "venue"}
CACHE_SECONDS = 120


class RestaurantLocationUnavailable(ValidationError):
    """The location provider could not be reached."""


class AmbiguousRestaurantLocation(ValidationError):
    """More than one geographically distinct candidate remains."""


def normalize(value):
    text = unicodedata.normalize("NFKC", str(value or "")).casefold()
    text = re.sub(r"[^\w]+", " ", text).strip().replace("_", " ")
    return re.sub(r"\bbangalore\b", "bengaluru", text)


def contains(text, query):
    query = normalize(query)
    return bool(query) and f" {query} " in f" {normalize(text)} "


def valid_coordinates(latitude, longitude):
    try:
        lat, lon = float(latitude), float(longitude)
    except (TypeError, ValueError, OverflowError):
        return False
    return (math.isfinite(lat) and math.isfinite(lon)
            and -90 <= lat <= 90 and -180 <= lon <= 180
            and (lat, lon) != (0, 0))


def clean_location(values):
    cleaned = {}
    for field, limit in FIELD_LIMITS.items():
        value = str(values.get(field) or "").strip()
        if len(value) > limit:
            raise ValidationError(f"{field.capitalize()} is too long for location lookup.")
        cleaned[field] = value
    return cleaned


def _query(*parts):
    result = []
    seen = set()
    for part in parts:
        key = normalize(part)
        if key and key not in seen:
            result.append(part)
            seen.add(key)
    return ", ".join(result)


def _label(row):
    return " ".join(str(row.get(key) or "") for key in
                    ("name", "display_name", "locality", "city", "state", "postcode"))


def _postal_evidence(row, pin):
    if not pin:
        return 0
    expected = normalize(pin)
    reported = normalize(row.get("postcode"))
    if reported:
        return 2 if reported == expected else -1
    # Some Pelias records have no postcode property; the label may still have it.
    label_pins = set(re.findall(r"(?<!\d)\d{6}(?!\d)", str(row.get("display_name") or "")))
    if label_pins:
        return 1 if expected in label_pins else -1
    return 0


def _city_matches(row, city, pin):
    requested = normalize(city)
    if not requested:
        return True
    reported = normalize(row.get("city"))
    # Normalize Bangalore/Bengaluru, but do not treat Bangalore Rural as
    # Bangalore city. Urban districts/directional urban subdivisions can
    # legitimately be returned by Pelias as a city's administrative field.
    allowed = {
        requested, f"{requested} city", f"{requested} urban",
        f"{requested} north", f"{requested} south",
        f"{requested} east", f"{requested} west",
    }
    if reported:
        return reported in allowed
    # Without a reported city, require a full component, not a substring
    # of a different district name such as "Bengaluru Rural".
    parts = [normalize(part) for part in str(row.get("display_name") or "").split(",")]
    if any(part == f"{requested} rural" for part in parts) and requested not in parts:
        return False
    return any(part in allowed for part in parts) or _postal_evidence(row, pin) > 0


def _matches(row, values):
    if not valid_coordinates(row.get("latitude"), row.get("longitude")):
        return False
    country = normalize(row.get("country"))
    if country and country not in {"india", "ind", "in"}:
        return False
    label = _label(row)
    locality, city, pin = (values[key] for key in ("locality", "city", "pincode"))
    if _postal_evidence(row, pin) < 0:
        return False
    # A city centre is NOT an acceptable substitute for an explicitly supplied locality.
    if locality and not contains(label, locality):
        return False
    if not _city_matches(row, city, pin):
        return False
    return True


def _precision(row, values):
    layer = normalize(row.get("layer"))
    label = _label(row)
    name = normalize(row.get("name"))
    if layer in PRECISE_LAYERS:
        # Do not call a random station/venue or broad area a precise restaurant match.
        restaurant_name = normalize(values["name"])
        address = normalize(values["address"])
        exact_name = bool(restaurant_name) and restaurant_name == name
        exact_address = bool(address) and contains(label, address)
        if exact_name or exact_address:
            return "address"
    if values["locality"] and layer in AREA_LAYERS:
        return "locality"
    # Some providers resolve the locality as a venue; don't assume a specific
    # business location. Accept only a feature named exactly like the area.
    if values["locality"] and name == normalize(values["locality"]) and layer in PRECISE_LAYERS:
        return "locality"
    return None


def _distance_km(a, b):
    lat1, lon1 = math.radians(float(a["latitude"])), math.radians(float(a["longitude"]))
    lat2, lon2 = math.radians(float(b["latitude"])), math.radians(float(b["longitude"]))
    h = (math.sin((lat2 - lat1) / 2) ** 2 +
         math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2)
    return 12742 * math.asin(min(1, math.sqrt(max(0, h))))


def _choose(rows, values, precision):
    candidates = [row for row in rows if _matches(row, values)
                  and _precision(row, values) == precision]
    if not candidates:
        return None
    # Prefer an area feature with exactly the supplied name.
    if precision == "locality":
        exact = [row for row in candidates if
                 normalize(row.get("name")) == normalize(values["locality"])]
        if exact:
            candidates = exact
    # A verified postcode outranks an unknown one. Never resolve a tie
    # between genuinely distant, otherwise equally supported candidates.
    best_pin = max(_postal_evidence(row, values["pincode"]) for row in candidates)
    if best_pin > 0:
        candidates = [row for row in candidates
                      if _postal_evidence(row, values["pincode"]) == best_pin]
    if any(_distance_km(candidates[0], other) > 5 for other in candidates[1:]):
        raise AmbiguousRestaurantLocation(
            "Several locations match. Add or correct the city, PIN code and street address."
        )
    return candidates[0]


def _result(row, precision):
    return {
        "latitude": float(row["latitude"]),
        "longitude": float(row["longitude"]),
        "display_name": str(row.get("display_name") or row.get("name") or ""),
        "precision": precision,
        "approximate": precision == "locality",
    }


def resolve_restaurant_location(**raw):
    """Use a verified address/name match or a clearly identified matching locality."""
    values = clean_location(raw)
    address, locality, city, pin = (values[key] for key in ("address", "locality", "city", "pincode"))
    if len(locality) < 3 and len(address) < 5:
        raise ValidationError("Enter a locality or the restaurant's street address.")
    key = "fk-restaurant-location-v2:" + hashlib.sha256(
        json.dumps(values, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()
    cached = cache.get(key)
    if cached is not None:
        return cached

    # The supplied historical geocoder tried city-only fallbacks. Never do that here.
    queries = []
    if address:
        queries.append((_query(address, locality, city, pin, "India"), "address"))
    if values["name"] and locality:
        queries.append((_query(values["name"], locality, city, pin, "India"), "address"))
    if locality:
        queries.append((_query(locality, city, pin, "India"), "locality"))
        if pin:
            queries.append((_query(locality, city, "India"), "locality"))

    seen = set()
    received = False
    ambiguous = None
    for query, precision in queries:
        marker = (normalize(query), precision)
        if marker in seen:
            continue
        seen.add(marker)
        try:
            rows = _request_ors_geocode(query, size=6, use_focus=False)
        except ValidationError:
            continue
        received = True
        try:
            match = _choose(rows, values, precision)
        except AmbiguousRestaurantLocation as exc:
            # Try the more focused locality query before reporting ambiguity.
            ambiguous = exc
            continue
        if match is not None:
            result = _result(match, precision)
            cache.set(key, result, CACHE_SECONDS)
            return result

    if ambiguous is not None:
        raise ambiguous
    if not received and queries:
        raise RestaurantLocationUnavailable("Location service unavailable. Try again shortly.")
    raise ValidationError("No matching restaurant location was found. Check the locality, city and PIN code.")
