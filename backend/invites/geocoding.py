
"""Resolve FoodKindl partner coordinates using Google Geocoding API only.

Reject unrelated city, locality, state and PIN-code matches.
No ORS, HEIGIT or Pelias dependencies.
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
# GOOGLE GEOCODING CONFIGURATION
# ============================================================

GOOGLE_GEOCODE_URL = (
    "https://maps.googleapis.com/maps/api/geocode/json"
)

DEFAULT_COUNTRY = "IN"
DEFAULT_TIMEOUT = 12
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

# ============================================================
# GOOGLE RESULT TYPES
# ============================================================

AREA_LAYERS = {
    "neighborhood",
    "neighbourhood",
    "sublocality",
    "sublocality_level_1",
    "sublocality_level_2",
    "locality",
    "postal_town",
}

PRECISE_LAYERS = {
    "street_address",
    "premise",
    "subpremise",
    "establishment",
    "point_of_interest",
    "route",
}

INVALID_AREA_LAYERS = {
    "region",
    "country",
    "macroregion",
    "macrocounty",
    "county",
    "administrative_area_level_1",
    "administrative_area_level_2",
    "administrative_area_level_3",
}

# ============================================================
# CITY NORMALIZATION
# ============================================================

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
    """The Google location provider could not be reached."""

class AmbiguousRestaurantLocation(ValidationError):
    """Multiple geographically distinct candidates remain."""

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

    # City aliases.
    text = re.sub(
        r"\bbangalore\b",
        "bengaluru",
        text,
    )

    # Locality spelling aliases.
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

    pin = cleaned["pincode"]

    if pin and not re.fullmatch(r"\d{6}", pin):
        raise ValidationError(
            "Enter a valid 6-digit Indian PIN code."
        )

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

def _component_map(components):
    result = {}

    for component in components or []:

        if not isinstance(component, dict):
            continue

        for component_type in component.get("types", []):

            result[component_type] = {
                "long": component.get("long_name", ""),
                "short": component.get("short_name", ""),
            }

    return result

def _component_value(components, *types):

    for component_type in types:

        component = components.get(component_type)

        if component:

            return (
                component.get("long")
                or component.get("short")
                or ""
            )

    return ""

def _google_layer(types):
    types = set(types or [])

    for layer in (
        "street_address",
        "subpremise",
        "premise",
        "establishment",
        "point_of_interest",
        "route",
    ):

        if layer in types:
            return layer

    for layer in (
        "neighborhood",
        "sublocality_level_1",
        "sublocality_level_2",
        "sublocality",
        "postal_town",
        "locality",
    ):

        if layer in types:
            return layer

    for layer in (
        "administrative_area_level_3",
        "administrative_area_level_2",
        "administrative_area_level_1",
        "country",
    ):

        if layer in types:
            return layer

    return "unknown"

# ============================================================
# GOOGLE GEOCODING REQUEST
# ============================================================

def _request_google_geocode(
    query,
    size=DEFAULT_RESULT_SIZE,
    use_focus=False,
):
    """
    Search using Google Geocoding API.

    Converts Google's results into the normalized dictionaries
    expected by the FoodKindl location validation functions.
    """

    query = str(query or "").strip()

    if not query:
        return []

    api_key = getattr(
        settings,
        "GOOGLE_MAPS_API_KEY",
        "",
    )

    if not api_key:
        raise RestaurantLocationUnavailable(
            "Google Maps API key is missing. "
            "Configure GOOGLE_MAPS_API_KEY in Django settings."
        )

    params = {
        "address": query,
        "key": api_key,
        "components": f"country:{DEFAULT_COUNTRY}",
        "region": DEFAULT_COUNTRY,
        "language": "en",
    }

    headers = {
        "Accept": "application/json",
        "User-Agent": getattr(
            settings,
            "FOODKINDL_HTTP_USER_AGENT",
            "FoodKindl/1.0",
        ),
    }

    try:

        response = requests.get(
            GOOGLE_GEOCODE_URL,
            params=params,
            headers=headers,
            timeout=DEFAULT_TIMEOUT,
        )

        response.raise_for_status()

        data = response.json()

    except requests.RequestException as exc:

        logger.exception(
            "Google Geocoding request failed."
        )

        raise RestaurantLocationUnavailable(
            "Google location service unavailable. "
            "Try again shortly."
        ) from exc

    except (ValueError, TypeError) as exc:

        logger.exception(
            "Invalid Google Geocoding response."
        )

        raise RestaurantLocationUnavailable(
            "Invalid response from Google location service."
        ) from exc

    if not isinstance(data, dict):
        raise RestaurantLocationUnavailable(
            "Invalid Google Geocoding response."
        )

    status = data.get("status")

    if status == "ZERO_RESULTS":
        return []

    if status != "OK":

        logger.error(
            "Google Geocoding error. Status=%s, message=%s",
            status,
            data.get("error_message", ""),
        )

        raise RestaurantLocationUnavailable(
            f"Google Geocoding error: {status}. "
            "Check API key, billing, API restrictions and quota."
        )

    google_results = data.get("results", [])

    if not isinstance(google_results, list):
        return []

    results = []

    for item in google_results[:max(1, min(int(size), 20))]:

        if not isinstance(item, dict):
            continue

        geometry = item.get("geometry") or {}
        location = geometry.get("location") or {}

        latitude = location.get("lat")
        longitude = location.get("lng")

        if not valid_coordinates(latitude, longitude):
            continue

        components = _component_map(
            item.get("address_components", [])
        )

        types = item.get("types", [])

        locality = _component_value(
            components,
            "neighborhood",
            "neighbourhood",
            "sublocality_level_1",
            "sublocality_level_2",
            "sublocality",
            "locality",
        )

        city = _component_value(
            components,
            "locality",
            "postal_town",
            "administrative_area_level_2",
        )

        state = _component_value(
            components,
            "administrative_area_level_1",
        )

        country = _component_value(
            components,
            "country",
        )

        postcode = _component_value(
            components,
            "postal_code",
        )

        results.append({
            "id": str(item.get("place_id") or ""),
            "name": str(item.get("name") or ""),
            "display_name": str(
                item.get("formatted_address") or ""
            ),
            "locality": str(locality),
            "city": str(city),
            "state": str(state),
            "country": str(country),
            "postcode": str(postcode),
            "latitude": float(latitude),
            "longitude": float(longitude),
            "layer": _google_layer(types),
            "types": types,
            "confidence": 1.0,
        })

    return results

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

    rural_names = {
        f"{alias} rural"
        for alias in aliases
    }

    if (
        any(part in rural_names for part in parts)
        and not any(part in aliases for part in parts)
    ):
        return False

    if reported in aliases:
        return True

    if any(part in aliases for part in parts):
        return True

    return False

# ============================================================
# LOCALITY VALIDATION
# ============================================================

def _locality_matches(row, locality):

    requested = normalize(locality)

    if not requested:
        return True

    candidates = [
        row.get("locality", ""),
        row.get("name", ""),
        row.get("display_name", ""),
    ]

    for candidate in candidates:

        normalized = normalize(candidate)

        if (
            normalized == requested
            or contains(normalized, requested)
        ):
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

    layer = normalize(row.get("layer"))

    if layer in INVALID_AREA_LAYERS:
        return False

    locality = values["locality"]
    city = values["city"]
    pin = values["pincode"]

    if _postal_evidence(row, pin) < 0:
        return False

    if locality and not _locality_matches(row, locality):
        return False

    if city and not _city_matches(row, city, pin):
        return False

    return True

# ============================================================
# RESULT PRECISION
# ============================================================

def _precision(row, values):

    # IMPORTANT: Do not use normalize() for layer names.
    # normalize() replaces underscores with spaces.
    layer = str(row.get("layer") or "").strip().casefold()

    label = _label(row)

    name = normalize(row.get("name"))
    restaurant_name = normalize(values["name"])
    address = normalize(values["address"])

    if layer in INVALID_AREA_LAYERS:
        return None

    # Exact restaurant name or address.
    if layer in PRECISE_LAYERS:

        exact_name = (
            bool(restaurant_name)
            and name == restaurant_name
        )

        exact_address = (
            bool(address)
            and contains(label, address)
        )

        if exact_name or exact_address:
            return "address"

    # Approximate locality result.
    if (
        values["locality"]
        and layer in AREA_LAYERS
        and _locality_matches(row, values["locality"])
    ):

        pin = values["pincode"]

        if pin and _postal_evidence(row, pin) < 0:
            return None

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

    return reference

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

    # 1. Complete street address.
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

    # 2. Restaurant name + locality.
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

    # 3. Locality + city + PIN.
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

        # 4. Locality + city.
        queries.append((
            _query(
                locality,
                city,
                "India",
            ),
            "locality",
        ))

        # 5. Locality + state.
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
    """
    Resolve FoodKindl restaurant coordinates using Google only.

    Priority:
    1. Exact street address.
    2. Restaurant name + locality.
    3. Locality + city + PIN.
    4. Locality + city.
    5. Locality + state.

    Reject unrelated city and state-level results.
    """

    values = clean_location(raw)

    address = values["address"]
    locality = values["locality"]

    if len(locality) < 3 and len(address) < 5:

        raise ValidationError(
            "Enter a locality or the restaurant's street address."
        )

    # New cache namespace prevents old Pelias results
    # from being reused.
    key = (
        "fk-restaurant-location-google-v1:"
        + hashlib.sha256(
            json.dumps(
                values,
                sort_keys=True,
                ensure_ascii=False,
            ).encode("utf-8")
        ).hexdigest()
    )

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

            received = True

        except RestaurantLocationUnavailable:

            logger.exception(
                "Google lookup failed for query: %s",
                search_text,
            )

            continue

        if not isinstance(rows, list):
            continue

        candidates = []

        for row in rows:

            matched = _matches(row, values)

            detected_precision = _precision(
                row,
                values,
            )

            logger.info(
                "LOCATION DEBUG: %s",
                {
                    "name": row.get("name"),
                    "display_name": row.get("display_name"),
                    "layer": row.get("layer"),
                   "matches_all_constraints": matched,
                    "actual_locality": row.get("locality"),
                    "actual_city": row.get("city"),
                    "actual_state": row.get("state"),
                    "actual_postcode": row.get("postcode"),
                    "postal_evidence": _postal_evidence(
                        row,
                        values["pincode"],
                    ),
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
                "LOCATION SUCCESS: %s",
                result,
            )

            return result

    if ambiguous is not None:
        raise ambiguous

    if not received and queries:

        raise RestaurantLocationUnavailable(
            "Google location service unavailable. "
            "Check your API key, billing, API restrictions "
            "and network connection."
        )

    raise ValidationError(
        "No matching restaurant location was found. "
        "Check the locality, city and PIN code."
    )
    
def geocode_restaurant(restaurant):
    """
    Google-only geocoding for a Restaurant model instance.
    Returns latitude and longitude for admin CSV imports.
    """

    result = resolve_restaurant_location(
        name=getattr(restaurant, "name", ""),
        address=getattr(restaurant, "address", ""),
        locality=getattr(restaurant, "locality", ""),
        city=getattr(restaurant, "city", ""),
        pincode=getattr(restaurant, "pincode", ""),
    )

    if not result:
        return None

    # Support dictionary results.
    if isinstance(result, dict):
        latitude = result.get("latitude")
        longitude = result.get("longitude")

        if latitude is None or longitude is None:
            return None

        return {
            "latitude": latitude,
            "longitude": longitude,
        }

    return None


def geocode_place(
    name="",
    address="",
    locality="",
    city="",
    pincode="",
    **kwargs,
):
    """
    Backward-compatible Google-only geocoding helper.
    """

    return resolve_restaurant_location(
        name=name,
        address=address,
        locality=locality,
        city=city,
        pincode=pincode,
    )