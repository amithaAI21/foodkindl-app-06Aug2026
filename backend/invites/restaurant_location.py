
"""
Resolve FoodKindl partner coordinates using Google Geocoding API.

Rejects unrelated city, locality and postcode matches.
Supports exact-address and approximate-locality results.

Google only. No ORS, HEIGIT or Pelias.
"""

import hashlib
import json
import logging
import math
import re
import unicodedata

import requests

from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import ValidationError


logger = logging.getLogger(__name__)


# ============================================================
# GEOCODING CONFIGURATION
# ============================================================

GOOGLE_GEOCODE_URL = (
    "https://maps.googleapis.com/maps/api/geocode/json"
)

DEFAULT_COUNTRY = "IN"
DEFAULT_TIMEOUT = 15
DEFAULT_RESULT_SIZE = 10
CACHE_SECONDS = 120

LOCATION_FIELDS = (
    "name",
    "address",
    "locality",
    "city",
    "pincode",
)

FIELD_LIMITS = {
    "name": 220,
    "address": 1000,
    "locality": 180,
    "city": 120,
    "pincode": 12,
}

AREA_LAYERS = {
    "neighborhood",
    "sublocality",
    "sublocality_level_1",
    "sublocality_level_2",
    "sublocality_level_3",
    "locality",
    "administrative_area_level_3",
}

PRECISE_LAYERS = {
    "street_address",
    "premise",
    "subpremise",
    "establishment",
    "point_of_interest",
}

INVALID_AREA_LAYERS = {
    "country",
    "administrative_area_level_1",
    "administrative_area_level_2",
}

CITY_ALIASES = {
    "bengaluru": {
        "bengaluru",
        "bangalore",
        "bengaluru urban",
        "bangalore urban",
    },
}

CITY_STATE_MAP = {
    "bengaluru": "Karnataka",
    "bangalore": "Karnataka",
}


# ============================================================
# EXCEPTIONS
# ============================================================

class RestaurantLocationUnavailable(ValidationError):
    """Google location service could not be reached."""


class AmbiguousRestaurantLocation(ValidationError):
    """More than one geographically distinct candidate remains."""


# ============================================================
# TEXT NORMALIZATION
# ============================================================

def normalize(value):

    text = unicodedata.normalize(
        "NFKC",
        str(value or ""),
    ).casefold()

    text = re.sub(r"[^\w]+", " ", text).strip()
    text = text.replace("_", " ")

    text = re.sub(
        r"\bbangalore\b",
        "bengaluru",
        text,
    )

    text = re.sub(
        r"\byeswanthpur\b",
        "yeshwanthpur",
        text,
    )

    return re.sub(r"\s+", " ", text).strip()


def contains(text, query):

    query = normalize(query)

    return bool(query) and (
        f" {query} " in f" {normalize(text)} "
    )


def valid_coordinates(latitude, longitude):

    try:
        lat = float(latitude)
        lon = float(longitude)

    except (TypeError, ValueError, OverflowError):
        return False

    return (
        math.isfinite(lat)
        and math.isfinite(lon)
        and -90 <= lat <= 90
        and -180 <= lon <= 180
        and (lat, lon) != (0, 0)
    )


def clean_location(values):

    cleaned = {}

    for field, limit in FIELD_LIMITS.items():

        value = str(values.get(field) or "").strip()

        if len(value) > limit:
            raise ValidationError(
                f"{field.capitalize()} is too long for location lookup."
            )

        cleaned[field] = value

    return cleaned


def _query(*parts):

    result = []
    seen = set()

    for part in parts:

        key = normalize(part)

        if key and key not in seen:
            result.append(str(part).strip())
            seen.add(key)

    return ", ".join(result)


def _label(row):

    return " ".join(
        str(row.get(key) or "")
        for key in (
            "name",
            "display_name",
            "locality",
            "city",
            "state",
            "postcode",
        )
    )


# ============================================================
# GOOGLE ADDRESS COMPONENT HELPERS
# ============================================================

def _component_value(components, component_types):

    for component in components:

        types = component.get("types", [])

        if any(item in types for item in component_types):

            return (
                component.get("long_name")
                or component.get("short_name")
                or ""
            )

    return ""


def _google_layer(result):

    types = result.get("types", [])

    # Most specific result types first.
    priority = (
        "street_address",
        "subpremise",
        "premise",
        "establishment",
        "point_of_interest",
        "neighborhood",
        "sublocality_level_3",
        "sublocality_level_2",
        "sublocality_level_1",
        "sublocality",
        "locality",
        "administrative_area_level_3",
        "administrative_area_level_2",
        "administrative_area_level_1",
        "country",
    )

    for item in priority:

        if item in types:
            return item

    return "unknown"


def _normalize_google_result(result):

    components = result.get("address_components") or []

    geometry = result.get("geometry") or {}
    location = geometry.get("location") or {}

    latitude = location.get("lat")
    longitude = location.get("lng")

    if not valid_coordinates(latitude, longitude):
        return None

    locality = _component_value(
        components,
        (
            "sublocality_level_1",
            "sublocality",
            "neighborhood",
        ),
    )

    city = _component_value(
        components,
        (
            "locality",
            "postal_town",
            "administrative_area_level_3",
        ),
    )

    state = _component_value(
        components,
        ("administrative_area_level_1",),
    )

    country = _component_value(
        components,
        ("country",),
    )

    postcode = _component_value(
        components,
        ("postal_code",),
    )

    return {
        "id": str(result.get("place_id") or ""),
        "name": str(result.get("name") or ""),
        "display_name": str(
            result.get("formatted_address") or ""
        ),
        "locality": str(locality),
        "city": str(city),
        "state": str(state),
        "country": str(country),
        "postcode": str(postcode),
        "latitude": float(latitude),
        "longitude": float(longitude),
        "layer": _google_layer(result),
        "types": result.get("types", []),
        "location_type": (
            geometry.get("location_type") or ""
        ),
    }


# ============================================================
# GOOGLE GEOCODING REQUEST
# ============================================================

def _request_google_geocode(
    query,
    size=DEFAULT_RESULT_SIZE,
    use_focus=False,
):

    query = str(query or "").strip()

    if not query:
        return []

    api_key = getattr(
        settings,
        "GOOGLE_MAPS_API_KEY",
        "",
    ) or getattr(
        settings,
        "GOOGLE_GEOCODING_API_KEY",
        "",
    )

    if not api_key:

        logger.error(
            "FoodKindl Google Maps API key is not configured."
        )

        raise RestaurantLocationUnavailable(
            "Google Geocoding API key is not configured."
        )

    params = {
        "address": query,
        "key": api_key,
        "components": "country:IN",
        "region": "in",
    }

    try:

        response = requests.get(
            GOOGLE_GEOCODE_URL,
            params=params,
            timeout=DEFAULT_TIMEOUT,
        )

        response.raise_for_status()

        data = response.json()

    except requests.RequestException as exc:

        logger.exception(
            "Google Geocoding API request failed."
        )

        raise RestaurantLocationUnavailable(
            "Location service unavailable. Try again shortly."
        ) from exc

    except ValueError as exc:

        logger.exception(
            "Invalid Google Geocoding API response."
        )

        raise RestaurantLocationUnavailable(
            "Invalid response from location service."
        ) from exc

    status = data.get("status")

    if status == "ZERO_RESULTS":
        return []

    if status != "OK":

        logger.error(
            "Google Geocoding API error: status=%s error=%s",
            status,
            data.get("error_message"),
        )

        if status in {
            "REQUEST_DENIED",
            "OVER_QUERY_LIMIT",
            "UNKNOWN_ERROR",
        }:
            raise RestaurantLocationUnavailable(
                "Location service unavailable. Try again shortly."
            )

        return []

    results = data.get("results", [])

    if not isinstance(results, list):
        return []

    normalized = []

    for result in results[:size]:

        if not isinstance(result, dict):
            continue

        row = _normalize_google_result(result)

        if row:
            normalized.append(row)

    return normalized


# ============================================================
# POSTCODE VALIDATION
# ============================================================

def _postal_evidence(row, pin):

    if not pin:
        return 0

    expected = normalize(pin)
    reported = normalize(row.get("postcode"))

    if reported:
        return 2 if reported == expected else -1

    label_pins = set(
        re.findall(
            r"(?<!\d)\d{6}(?!\d)",
            str(row.get("display_name") or ""),
        )
    )

    if label_pins:
        return 1 if expected in label_pins else -1

    return 0


# ============================================================
# CITY VALIDATION
# ============================================================

def _city_matches(row, city, pin=None):

    requested = normalize(city)

    if not requested:
        return True

    aliases = CITY_ALIASES.get(
        requested,
        {requested},
    )

    aliases = {
        normalize(alias)
        for alias in aliases
    }

    reported = normalize(row.get("city"))

    parts = [
        normalize(part)
        for part in str(
            row.get("display_name") or ""
        ).split(",")
    ]

    if (
        any(
            part in {
                f"{alias} rural"
                for alias in aliases
            }
            for part in parts
        )
        and not any(
            part in aliases
            for part in parts
        )
    ):
        return False

    if reported in aliases:
        return True

    if any(part in aliases for part in parts):
        return True

    return False


# ============================================================
# LOCALITY AND CITY MATCHING
# ============================================================

def _matches(row, values):

    if not valid_coordinates(
        row.get("latitude"),
        row.get("longitude"),
    ):
        return False

    country = normalize(row.get("country"))

    if country and country not in {
        "india",
        "ind",
        "in",
    }:
        return False

    # Preserve raw Google layer identifiers.
    layer = str(
        row.get("layer") or ""
    ).strip().casefold()

    if layer in INVALID_AREA_LAYERS:
        return False

    label = _label(row)

    locality = values["locality"]
    city = values["city"]
    pin = values["pincode"]

    if _postal_evidence(row, pin) < 0:
        return False

    if locality and not contains(label, locality):
        return False

    if city and not _city_matches(row, city, pin):
        return False

    return True


# ============================================================
# RESULT PRECISION
# ============================================================

def _precision(row, values):

    # IMPORTANT:
    # Do not use normalize() on Google result type identifiers.
    # It changes underscores and breaks type comparisons.
    layer = str(
        row.get("layer") or ""
    ).strip().casefold()

    label = _label(row)
    name = normalize(row.get("name"))

    if layer in INVALID_AREA_LAYERS:
        return None

    if layer in PRECISE_LAYERS:

        restaurant_name = normalize(values["name"])
        address = normalize(values["address"])

        exact_name = (
            bool(restaurant_name)
            and restaurant_name == name
        )

        exact_address = (
            bool(address)
            and contains(label, address)
        )

        if exact_name or exact_address:
            return "address"

    if (
        values["locality"]
        and layer in AREA_LAYERS
        and contains(label, values["locality"])
    ):
        return "locality"

    if (
        values["locality"]
        and name == normalize(values["locality"])
        and layer in PRECISE_LAYERS
    ):
        return "locality"

    return None


# ============================================================
# DISTANCE CALCULATION
# ============================================================

def _distance_km(a, b):

    lat1 = math.radians(float(a["latitude"]))
    lon1 = math.radians(float(a["longitude"]))

    lat2 = math.radians(float(b["latitude"]))
    lon2 = math.radians(float(b["longitude"]))

    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1)
        * math.cos(lat2)
        * math.sin((lon2 - lon1) / 2) ** 2
    )

    return 12742 * math.asin(
        min(1, math.sqrt(max(0, h)))
    )


# ============================================================
# CANDIDATE SELECTION
# ============================================================

def _choose(rows, values, precision):

    candidates = [
        row
        for row in rows
        if (
            _matches(row, values)
            and _precision(row, values) == precision
        )
    ]

    if not candidates:
        return None

    if precision == "locality":

        exact = [
            row
            for row in candidates
            if normalize(row.get("name"))
            == normalize(values["locality"])
        ]

        if exact:
            candidates = exact

    best_pin = max(
        _postal_evidence(row, values["pincode"])
        for row in candidates
    )

    if best_pin > 0:

        candidates = [
            row
            for row in candidates
            if _postal_evidence(
                row,
                values["pincode"],
            ) == best_pin
        ]

    reference = candidates[0]

    if any(
        _distance_km(reference, other) > 5
        for other in candidates[1:]
    ):
        raise AmbiguousRestaurantLocation(
            "Several locations match. Add or correct "
            "the city, PIN code and street address."
        )

    return candidates[0]


# ============================================================
# RESPONSE FORMAT
# ============================================================

def _result(row, precision):

    return {
        "latitude": float(row["latitude"]),
        "longitude": float(row["longitude"]),
        "display_name": str(
            row.get("display_name")
            or row.get("name")
            or ""
        ),
        "precision": precision,
        "approximate": precision == "locality",
    }


# ============================================================
# SEARCH QUERY BUILDER
# ============================================================

def _build_search_queries(values):

    name = values["name"]
    address = values["address"]
    locality = values["locality"]
    city = values["city"]
    pin = values["pincode"]

    queries = []

    if address:

        queries.append((
            _query(
                address,
                locality,
                city,
                pin,
                "India",
            ),
            "address",
        ))

    if name and locality:

        queries.append((
            _query(
                name,
                locality,
                city,
                pin,
                "India",
            ),
            "address",
        ))

    if locality:

        queries.append((
            _query(
                locality,
                city,
                pin,
                "India",
            ),
            "locality",
        ))

        queries.append((
            _query(
                locality,
                city,
                "India",
            ),
            "locality",
        ))

        state = CITY_STATE_MAP.get(
            normalize(city)
        )

        if state:

            queries.append((
                _query(
                    locality,
                    state,
                    "India",
                ),
                "locality",
            ))

    return queries


# ============================================================
# MAIN LOCATION RESOLVER
# ============================================================

def resolve_restaurant_location(**raw):

    values = clean_location(raw)

    address = values["address"]
    locality = values["locality"]

    if len(locality) < 3 and len(address) < 5:
        raise ValidationError(
            "Enter a locality or the restaurant's street address."
        )

    key = "fk-google-restaurant-location-v1:" + hashlib.sha256(
        json.dumps(
            values,
            sort_keys=True,
            ensure_ascii=False,
        ).encode("utf-8")
    ).hexdigest()

    cached = cache.get(key)

    if cached is not None:
        return cached

    queries = _build_search_queries(values)

    seen = set()
    received = False
    ambiguous = None

    for search_text, precision in queries:

        marker = (
            normalize(search_text),
            precision,
        )

        if marker in seen:
            continue

        seen.add(marker)

        try:

            rows = _request_google_geocode(
                search_text,
                size=DEFAULT_RESULT_SIZE,
                use_focus=False,
            )

        except RestaurantLocationUnavailable:
            # Do not silently turn provider failures into
            # "No matching location" errors.
            raise

        received = True

        candidates = []

        for row in rows:

            matched = _matches(row, values)

            detected_precision = _precision(
                row,
                values,
            )

            logger.info(
                "GOOGLE LOCATION DEBUG: %s",
                {
                    "name": row.get("name"),
                    "display_name": row.get("display_name"),
                    "layer": row.get("layer"),
                    "matches": matched,
                    "detected_precision": detected_precision,
                    "requested_locality": values["locality"],
                    "requested_city": values["city"],
                    "postcode": row.get("postcode"),
                },
            )

            if (
                matched
                and detected_precision == precision
            ):
                candidates.append(row)

        try:

            match = _choose(
                candidates,
                values,
                precision,
            )

        except AmbiguousRestaurantLocation as exc:

            ambiguous = exc
            continue

        if match is not None:

            result = _result(
                match,
                precision,
            )

            cache.set(
                key,
                result,
                CACHE_SECONDS,
            )

            logger.info(
                "GOOGLE LOCATION SUCCESS: %s",
                result,
            )

            return result

    if ambiguous is not None:
        raise ambiguous

    if not received and queries:
        raise RestaurantLocationUnavailable(
            "Location service unavailable. Try again shortly."
        )

    raise ValidationError(
        "No matching restaurant location was found. "
        "Check the locality, city and PIN code."
    )


# ============================================================
# BACKWARD-COMPATIBLE FUNCTIONS
# ============================================================

def geocode_restaurant(
    name="",
    address="",
    locality="",
    city="",
    pincode="",
    **kwargs,
):

    result = resolve_restaurant_location(
        name=name,
        address=address,
        locality=locality,
        city=city,
        pincode=pincode,
    )

    return {
        "latitude": result["latitude"],
        "longitude": result["longitude"],
        "display_name": result["display_name"],
        "precision": result["precision"],
        "approximate": result["approximate"],
    }


def geocode_place(
    name="",
    address="",
    locality="",
    city="",
    pincode="",
    **kwargs,
):

    return geocode_restaurant(
        name=name,
        address=address,
        locality=locality,
        city=city,
        pincode=pincode,
        **kwargs,
    )
