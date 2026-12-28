import logging
import math

import requests
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import transaction
from django.db.models import Count, Exists, F, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from invites.models import Restaurant as FoodKindlRestaurant
from testimonials.services import record_feature_experience

from .google_places import (
    PlacesUnavailable,
    is_food_place,
    search_google_places,
    search_locations,
)
from .models import DineOut, DineOutResponse
from .serializers import (
    DineOutMemberSerializer,
    DineOutResponseSerializer,
    DineOutSerializer,
    eligible_members_for,
    is_foodkindl_member,
)


logger = logging.getLogger(__name__)

User = get_user_model()





NOMINATIM_URL = (

    "https://nominatim.openstreetmap.org"

)



HTTP_HEADERS = {

    "User-Agent": (

        "FoodKindl/1.0 "

        "(contact@foodkindl.org)"

    ),

}



def distance_km(

    latitude_one,

    longitude_one,

    latitude_two,

    longitude_two,

):

    earth_radius = 6371



    phi_one = math.radians(

        latitude_one

    )



    phi_two = math.radians(

        latitude_two

    )



    delta_phi = math.radians(

        latitude_two - latitude_one

    )



    delta_longitude = math.radians(

        longitude_two - longitude_one

    )



    value = (

        math.sin(delta_phi / 2) ** 2

        + math.cos(phi_one)

        * math.cos(phi_two)

        * math.sin(

            delta_longitude / 2

        ) ** 2

    )



    return (

        earth_radius

        * 2

        * math.atan2(

            math.sqrt(value),

            math.sqrt(1 - value),

        )

    )





class PlacesSearchThrottle(UserRateThrottle):
    scope = "foodkindl_google_places"
    rate = "30/min"


class LocationAutocompleteView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [PlacesSearchThrottle]

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        if len(query) < 3:
            return Response({"results": []})
        if len(query) > 200:
            return Response({"detail": "Location query is too long."}, status=400)
        try:
            limit = max(1, min(8, int(request.query_params.get("limit", 8))))
            return Response({"results": search_locations(query, limit)})
        except (TypeError, ValueError):
            return Response({"detail": "Invalid search limit."}, status=400)
        except PlacesUnavailable as error:
            return Response({"detail": str(error), "results": []}, status=503)


class RestaurantRecommendationView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [PlacesSearchThrottle]

    def get(self, request):
        try:
            latitude = float(request.query_params["latitude"])
            longitude = float(request.query_params["longitude"])
            radius = int(request.query_params.get("radius", 3000))
            limit = int(request.query_params.get("limit", 50))
        except (KeyError, TypeError, ValueError):
            return Response({"detail": "Valid latitude, longitude, radius and limit are required."},
                            status=status.HTTP_400_BAD_REQUEST)
        if not (math.isfinite(latitude) and math.isfinite(longitude)
                and -90 <= latitude <= 90 and -180 <= longitude <= 180):
            return Response({"detail": "Invalid coordinates."}, status=status.HTTP_400_BAD_REQUEST)

        radius = max(500, min(radius, 10000))
        limit = max(1, min(limit, 50))
        source = request.query_params.get("source", "all").strip().lower()
        if source not in {"all", "partner", "other"}:
            return Response({"detail": "Invalid restaurant source."}, status=status.HTTP_400_BAD_REQUEST)
        place_type = request.query_params.get("place_type", "all").strip().lower()
        if place_type not in {"all", "restaurant", "cafe"}:
            return Response({"detail": "Invalid place_type."}, status=status.HTTP_400_BAD_REQUEST)
        cuisine = request.query_params.get("cuisine", "").strip().lower()
        diet = request.query_params.get("diet", "all").strip().lower()
        if diet not in {"all", "veg", "vegetarian", "nonveg", "non_veg", "non-veg"}:
            return Response({"detail": "Invalid diet."}, status=status.HTTP_400_BAD_REQUEST)

        # FoodKindl listings are queried live, not from the external-places cache.
        partner_results = []
        partner_rows = FoodKindlRestaurant.objects.filter(
            is_active=True,
            is_foodkindl_partner=True,
            latitude__isnull=False,
            longitude__isnull=False,
        )
        for restaurant in partner_rows:
            lat, lon = float(restaurant.latitude), float(restaurant.longitude)
            if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            km = distance_km(latitude, longitude, lat, lon)
            if km * 1000 > radius:
                continue
            amenity = restaurant.restaurant_type or "restaurant"
            if not is_food_place(restaurant.name, ["restaurant" if amenity == "hotel" else "fast_food_restaurant" if amenity == "fast_food" else amenity]):
                continue
            if amenity == "hotel":
                amenity = "restaurant"
            if place_type != "all" and amenity != place_type:
                continue
            cuisine_label = restaurant.get_cuisine_display() if restaurant.cuisine else ""
            if cuisine and cuisine != "all cuisines" and cuisine.replace("_", " ") not in cuisine_label.lower():
                continue
            if diet in {"veg", "vegetarian"} and not restaurant.serves_vegetarian:
                continue
            if diet in {"nonveg", "non_veg", "non-veg"} and not restaurant.serves_non_vegetarian:
                continue
            partner_results.append({
                "id": f"foodkindl-{restaurant.pk}",
                "name": restaurant.name,
                "latitude": lat,
                "longitude": lon,
                "distance_km": round(km, 2),
                "amenity": amenity,
                "category": amenity,
                "cuisine": cuisine_label,
                "address": restaurant.address or ", ".join(filter(None, [restaurant.locality, restaurant.city])),
                "phone": restaurant.phone_number,
                "website": restaurant.website,
                "opening_hours": (
                    f"{restaurant.opening_time.strftime('%H:%M')}-{restaurant.closing_time.strftime('%H:%M')}"
                    if restaurant.opening_time and restaurant.closing_time else ""
                ),
                "diet_vegetarian": "yes" if restaurant.serves_vegetarian else "no",
                "diet_non_vegetarian": "yes" if restaurant.serves_non_vegetarian else "no",
                "wheelchair": "yes" if restaurant.wheelchair_accessible else "no",
                "internet_access": "yes" if restaurant.has_wifi else "no",
                "payment_methods": ["cards"] if restaurant.accepts_cards else [],
                "source": "foodkindl",
                "is_foodkindl_partner": True,
                "accepts_foodkindl_booking": restaurant.accepts_foodkindl_booking,
                "image_url": restaurant.image_url,
                "menu_items": getattr(restaurant, "menu_items", []) or [],
            })
        partner_results.sort(key=lambda place: place["distance_km"])

        # Partner-only queries must not depend on Overpass availability or latency.
        if source == "partner":
            results = partner_results[:limit]
            return Response({
                "count": len(results), "results": results,
                "requested_radius_metres": radius,
                "searched_radius_metres": radius,
                "mapped_places_in_area": 0,
                "partner_restaurants_found": len(partner_results),
                "external_search_unavailable": False,
            })

        # Google listing content is not persisted in the old OSM cache.
        effective_radius = radius
        overpass_unavailable = False  # Backwards-compatible response field below.
        try:
            places = search_google_places(latitude, longitude, radius_metres=radius)
        except PlacesUnavailable as error:
            logger.warning("Google Places restaurant search unavailable")
            if source == "other":
                return Response({"detail": str(error), "results": []}, status=503)
            overpass_unavailable = True
            places = []

        external_results = []
        for place in places:
            tags = place["tags"]
            category = place["category"]
            if place_type != "all" and category != place_type:
                continue
            if cuisine and cuisine != "all cuisines" and cuisine.replace("_", " ") not in place["cuisine"].lower():
                continue
            veg = str(tags.get("diet:vegetarian", "")).lower()
            vegan = str(tags.get("diet:vegan", "")).lower()
            meat = str(tags.get("diet:meat", "")).lower()
            fish = str(tags.get("diet:fish", "")).lower()
            nonveg = str(tags.get("diet:non-vegetarian", "")).lower()
            if diet in {"veg", "vegetarian"} and not (veg == "yes" or vegan == "yes"):
                continue
            if diet in {"nonveg", "non_veg", "non-veg"} and not (
                    veg == "no" or meat == "yes" or fish == "yes" or nonveg == "yes"):
                continue
            km = distance_km(latitude, longitude, place["latitude"], place["longitude"])
            if km * 1000 > effective_radius:
                continue
            external_results.append({
                "id": place["id"], "name": place["name"],
                "latitude": place["latitude"], "longitude": place["longitude"],
                "distance_km": round(km, 2), "amenity": tags.get("amenity"),
                "category": category,
                "cuisine": place["cuisine"], "address": place["address"],
                "phone": place["phone"], "website": place["website"],
                "opening_hours": place["opening_hours"],
                "diet_vegetarian": place["diet_vegetarian"],
                "diet_vegan": place["diet_vegan"],
                "diet_meat": place["diet_meat"], "diet_fish": place["diet_fish"],
                "diet_non_vegetarian": place["diet_non_vegetarian"],
                "wheelchair": tags.get("wheelchair"),
                "internet_access": tags.get("internet_access"),
                "payment_methods": [key.removeprefix("payment:").replace("_", " ")
                                    for key, value in tags.items()
                                    if key.startswith("payment:") and str(value).lower() == "yes"],
                "source": "google", "is_foodkindl_partner": False,
                "menu_items": [],
                "google_place_id": place.get("google_place_id"),
                "rating": place.get("rating"), "review_count": place.get("review_count"),
                "attributions": place.get("attributions", []),
            })
        external_results.sort(key=lambda place: place["distance_km"])

        # Prefer the partner record when OSM contains the same physical venue.
        results = list(partner_results) if source == "all" else []
        for place in external_results:
            duplicate = any(
                place["name"].strip().casefold() == partner["name"].strip().casefold()
                and distance_km(place["latitude"], place["longitude"],
                                partner["latitude"], partner["longitude"]) < 0.12
                for partner in partner_results
            )
            if not duplicate:
                results.append(place)
        results = results[:limit]
        return Response({
            "count": len(results), "results": results,
            "requested_radius_metres": radius,
            "mapped_places_in_area": len(places),
            "searched_radius_metres": effective_radius,
            "partner_restaurants_found": len(partner_results),
            "external_search_unavailable": overpass_unavailable,
            "warning": (
                "Google Places is temporarily unavailable. Showing available FoodKindl Partner restaurants only."
                if overpass_unavailable else ""
            ),
        })


class DineOutViewSet(viewsets.ModelViewSet):
    serializer_class = DineOutSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        queryset = (
            DineOut.objects.select_related("host")
            .prefetch_related("invited_members", "responses", "responses__guest")
        )

        # A guest can see an invitation but cannot edit or delete it.
        if self.action in {"update", "partial_update", "destroy"}:
            return queryset.filter(host=user)

        if not is_foodkindl_member(user):
            return queryset.filter(host=user)

        visible_to_member = (
            DineOut.objects.filter(
                status=DineOut.Status.PUBLISHED,
                host_id__in=eligible_members_for(user).order_by().values("pk"),
            )
            .filter(
                Q(visibility=DineOut.Visibility.PUBLIC)
                | Q(
                    visibility=DineOut.Visibility.INVITED_ONLY,
                    invited_members=user,
                )
            )
        )

        profile = user.profile
        if not profile.is_verified:
            visible_to_member = visible_to_member.filter(verified_only=False)
        if str(getattr(profile, "gender", "") or "").strip().lower() != "female":
            visible_to_member = visible_to_member.filter(women_only=False)

        return queryset.filter(
            Q(host=user)
            | Q(pk__in=visible_to_member.order_by().values("pk"))
        ).distinct()

    def perform_create(self, serializer):
        if not is_foodkindl_member(self.request.user):
            raise PermissionDenied("Only FoodKindl members can create Dine Out invitations.")

        dine_out = serializer.save(host=self.request.user)
        if dine_out.status == DineOut.Status.PUBLISHED:
            record_feature_experience(self.request.user, "dine_out")

    @action(detail=False, methods=["get"], url_path="invitations")
    def invitations(self, request):
        """
        Pending, upcoming invitations for this member:
        public events + private events explicitly shared with them.
        """
        already_responded = DineOutResponse.objects.filter(
            dine_out_id=OuterRef("pk"),
            guest=request.user,
            status__in=[
                DineOutResponse.Status.ACCEPTED,
                DineOutResponse.Status.DECLINED,
            ],
        )

        queryset = (
            self.get_queryset()
            .filter(
                status=DineOut.Status.PUBLISHED,
                starts_at__gt=timezone.now(),
            )
            .exclude(host=request.user)
            .annotate(
                has_responded=Exists(already_responded),
                accepted_count=Count(
                    "responses",
                    filter=Q(responses__status=DineOutResponse.Status.ACCEPTED),
                    distinct=True,
                ),
            )
            .filter(
                has_responded=False,
                accepted_count__lt=F("maximum_guests"),
            )
            .order_by("-created_at", "-pk")
        )

        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def _locked_visible_event(self, pk):
        # Lock only the event row; PostgreSQL cannot lock a DISTINCT query.
        # Check visibility before and after the lock without exposing private events.
        get_object_or_404(self.get_queryset(), pk=pk)
        dine_out = get_object_or_404(
            DineOut.objects.select_for_update(),
            pk=pk,
        )
        if not self.get_queryset().filter(pk=pk).exists():
            raise NotFound()
        return dine_out

    @action(detail=True, methods=["post"], url_path="accept")
    def accept(self, request, pk=None):
        # Existing notification screen sends /accept/ for both types.
        return self._attend(request, pk)

    @action(detail=True, methods=["post"], url_path="join")
    def join(self, request, pk=None):
        # Public Dine Out details page continues to use /join/.
        return self._attend(request, pk, public_only=True)

    @transaction.atomic
    def _attend(self, request, pk, public_only=False):
        dine_out = self._locked_visible_event(pk)

        if (
            dine_out.status != DineOut.Status.PUBLISHED
            or dine_out.host_id == request.user.id
        ):
            return Response(
                {"detail": "This Dine Out cannot be accepted."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if public_only and dine_out.visibility != DineOut.Visibility.PUBLIC:
            return Response(
                {"detail": "Only selected guests can accept a private Dine Out."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if (
            dine_out.visibility == DineOut.Visibility.INVITED_ONLY
            and not dine_out.invited_members.filter(pk=request.user.pk).exists()
        ):
            return Response(
                {"detail": "You are not a selected guest for this Dine Out."},
                status=status.HTTP_403_FORBIDDEN,
            )

        existing_response = DineOutResponse.objects.filter(
            dine_out=dine_out,
            guest=request.user,
        ).first()

        if (
            existing_response is not None
            and existing_response.status == DineOutResponse.Status.ACCEPTED
        ):
            return Response(
                DineOutResponseSerializer(
                    existing_response, context={"request": request}
                ).data,
                status=status.HTTP_200_OK,
            )

        if dine_out.starts_at <= timezone.now():
            return Response(
                {"detail": "This Dine Out has already started."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        accepted_count = DineOutResponse.objects.filter(
            dine_out=dine_out,
            status=DineOutResponse.Status.ACCEPTED,
        ).count()

        if accepted_count >= dine_out.maximum_guests:
            return Response(
                {"detail": "This Dine Out is already full."},
                status=status.HTTP_409_CONFLICT,
            )

        invitation_response, _ = DineOutResponse.objects.update_or_create(
            dine_out=dine_out,
            guest=request.user,
            defaults={"status": DineOutResponse.Status.ACCEPTED},
        )

        record_feature_experience(request.user, "dine_out")
        return Response(
            DineOutResponseSerializer(
                invitation_response, context={"request": request}
            ).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="decline")
    @transaction.atomic
    def decline(self, request, pk=None):
        dine_out = self._locked_visible_event(pk)

        if dine_out.status != DineOut.Status.PUBLISHED:
            return Response(
                {"detail": "This Dine Out is not available."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if dine_out.host_id == request.user.id:
            return Response(
                {"detail": "The host cannot decline their own Dine Out."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            dine_out.visibility == DineOut.Visibility.INVITED_ONLY
            and not dine_out.invited_members.filter(pk=request.user.pk).exists()
        ):
            return Response(
                {"detail": "You are not a selected guest for this Dine Out."},
                status=status.HTTP_403_FORBIDDEN,
            )

        invitation_response, _ = DineOutResponse.objects.update_or_create(
            dine_out=dine_out,
            guest=request.user,
            defaults={"status": DineOutResponse.Status.DECLINED},
        )

        return Response(
            DineOutResponseSerializer(
                invitation_response, context={"request": request}
            ).data,
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=["get"], url_path="mine")
    def mine(self, request):
        queryset = (
            self.get_queryset()
            .filter(
                Q(host=request.user)
                | Q(invited_members=request.user)
                | Q(
                    responses__guest=request.user,
                    responses__status=DineOutResponse.Status.ACCEPTED,
                )
            )
            .distinct()
        )

        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=["post"], url_path="cancel-booking")
    @transaction.atomic
    def cancel_booking(self, request, pk=None):
        dine_out = get_object_or_404(
            DineOut.objects.select_for_update(),
            pk=pk,
        )

        if dine_out.host_id != request.user.id:
            return Response(
                {"detail": "Only the Dine Out host can cancel this booking."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if dine_out.booking_status == DineOut.BookingStatus.CANCELLED:
            return Response(self.get_serializer(dine_out).data)

        if dine_out.booking_status != DineOut.BookingStatus.BOOKED:
            return Response(
                {"detail": "Only a confirmed booking can be cancelled."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        dine_out.booking_status = DineOut.BookingStatus.CANCELLED
        dine_out.save(update_fields=["booking_status", "updated_at"])
        return Response(self.get_serializer(dine_out).data)


class DineOutMemberListView(ListAPIView):
    serializer_class = DineOutMemberSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return eligible_members_for(self.request.user).order_by("first_name", "username")


def notify_dineout_group_booking_confirmed(booking):
    """Compatibility wrapper for the existing booking notification service."""
    from invites.booking_notifications import notify_booking_confirmed

    return notify_booking_confirmed(booking)
