"""Read-only, public restaurant discovery for Food Walk.

Place alongside the existing partner_views.py. The member-only public-menus
endpoint remains unchanged. This view never exposes partner owner data.
"""
import math

from django.db.models import Prefetch, Q
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .models import Restaurant, RestaurantMenuItem


class FoodWalkPartnerThrottle(SimpleRateThrottle):
    rate = "60/min"
    scope = "foodwalk_public_partners"

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


def numeric(value):
    try:
        value = float(value)
        return value if math.isfinite(value) else None
    except (ValueError, TypeError, OverflowError):
        return None


def valid_coordinates(lat, lon):
    return (
        lat is not None and lon is not None and
        -90 <= lat <= 90 and -180 <= lon <= 180 and
        not (lat == 0 and lon == 0)
    )


def distance_km(a_lat, a_lon, b_lat, b_lon):
    x, y = math.radians(b_lat - a_lat), math.radians(b_lon - a_lon)
    h = (
        math.sin(x / 2) ** 2 +
        math.cos(math.radians(a_lat)) * math.cos(math.radians(b_lat)) *
        math.sin(y / 2) ** 2
    )
    return 6371.0088 * 2 * math.asin(math.sqrt(min(1.0, max(0.0, h))))


def public_menu_item(item):
    cost = numeric(item.price)
    return {
        "id": item.id,
        "name": item.name,
        "description": item.description,
        "category": item.category,
        "food_type": item.food_type,
        "price": cost if cost is not None and cost >= 0 else None,
        "image_url": item.image_url,
        "is_popular": bool(item.is_popular),
        "is_available": True,
    }


def public_restaurant(restaurant, distance=None):
    avg = numeric(
        getattr(restaurant, "average_cost_for_two", None)
    )

    rating = numeric(
        getattr(restaurant, "rating", None)
    )

    place_id = (
        getattr(restaurant, "google_place_id", None)
        or getattr(restaurant, "place_id", None)
        or ""
    )

    return {
        "id": restaurant.id,
        "name": restaurant.name,
        "restaurant_type": restaurant.restaurant_type,
        "description": restaurant.description,
        "cuisine": restaurant.cuisine,

        "address": getattr(restaurant, "address", "") or "",
        "locality": restaurant.locality,
        "city": restaurant.city,

        "latitude": numeric(restaurant.latitude),
        "longitude": numeric(restaurant.longitude),

        # Restaurant opening and closing times
        "opening_time": (
            restaurant.opening_time.strftime("%H:%M:%S")
            if restaurant.opening_time
            else None
        ),

        "closing_time": (
            restaurant.closing_time.strftime("%H:%M:%S")
            if restaurant.closing_time
            else None
        ),

        "place_id": str(place_id).strip(),

        "rating": (
            rating
            if rating is not None and 0 < rating <= 5
            else None
        ),

        "average_cost_for_two": (
            avg
            if avg is not None and avg > 0
            else None
        ),

        "image_url": restaurant.image_url,

        "km": (
            round(distance, 3)
            if distance is not None
            else None
        ),

        "is_foodkindl_partner": True,

        "menu_items": [
            public_menu_item(item)
            for item in restaurant.foodwalk_items
        ],
    }


class PublicFoodWalkPartnerMenusView(APIView):
    # Intentionally independent of authenticated Community / partner management.
    # It contains only active, published partner listings and available menu items.
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [FoodWalkPartnerThrottle]

    def get(self, request):
        menu = RestaurantMenuItem.objects.filter(is_available=True).order_by(
            "sort_order", "category", "name"
        )
        queryset = (
            Restaurant.objects.filter(
                is_active=True,
                is_foodkindl_partner=True,
                latitude__isnull=False,
                longitude__isnull=False,
                menu_items__is_available=True,
            )
            .distinct()
            .prefetch_related(Prefetch("menu_items", queryset=menu, to_attr="foodwalk_items"))
            .order_by("id")
        )

        # Restore saved public partner stops by IDs without returning other records.
        ids_raw = request.query_params.get("ids")
        if ids_raw is not None:
            try:
                ids = [int(value.strip()) for value in ids_raw.split(",") if value.strip()]
                if not ids or len(ids) > 20 or any(value <= 0 for value in ids):
                    raise ValueError
            except (ValueError, TypeError, OverflowError):
                return Response({"detail": "Provide 1–20 valid restaurant IDs."},
                                status=status.HTTP_400_BAD_REQUEST)
            objects = {
                row.id: row for row in queryset.filter(id__in=ids)
                if valid_coordinates(numeric(row.latitude), numeric(row.longitude))
            }
            results = [public_restaurant(objects[pk]) for pk in dict.fromkeys(ids) if pk in objects]
            return Response({"count": len(results), "results": results, "partial": False})

        lat = numeric(request.query_params.get("lat"))
        lon = numeric(request.query_params.get("lng"))
        radius = numeric(request.query_params.get("radius", 3))
        if not valid_coordinates(lat, lon) or radius is None or not 0.1 <= radius <= 10:
            return Response({"detail": "Valid lat, lng and radius (0.1–10 km) are required."},
                            status=status.HTTP_400_BAD_REQUEST)

        # Bounding box limits the DB query; exact haversine check follows.
        dlat = radius / 110.574
        dlon = min(180.0, radius / max(0.001, 111.320 * abs(math.cos(math.radians(lat)))))
        queryset = queryset.filter(latitude__gte=max(-90, lat-dlat), latitude__lte=min(90, lat+dlat))
        west, east = lon - dlon, lon + dlon
        if west < -180:
            queryset = queryset.filter(Q(longitude__gte=west + 360) | Q(longitude__lte=east))
        elif east > 180:
            queryset = queryset.filter(Q(longitude__gte=west) | Q(longitude__lte=east - 360))
        else:
            queryset = queryset.filter(longitude__gte=west, longitude__lte=east)

        # Bound anonymous request cost while keeping nearest returned results.
        scan = list(queryset[:2001])
        partial = len(scan) > 2000
        matches = []
        for restaurant in scan[:2000]:
            rlat, rlon = numeric(restaurant.latitude), numeric(restaurant.longitude)
            if not valid_coordinates(rlat, rlon) or not restaurant.foodwalk_items:
                continue
            km = distance_km(lat, lon, rlat, rlon)
            if km <= radius:
                matches.append((km, restaurant))

        matches.sort(key=lambda pair: (pair[0], pair[1].id))
        partial = partial or len(matches) > 100
        results = [public_restaurant(restaurant, km) for km, restaurant in matches[:100]]
        return Response({"count": len(results), "results": results, "partial": partial})
