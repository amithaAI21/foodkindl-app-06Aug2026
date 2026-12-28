
"""Authenticated preview; it does not write any restaurant data."""
from django.core.exceptions import ValidationError
from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from .restaurant_location import (
    FIELD_LIMITS,
    RestaurantLocationUnavailable,
    resolve_restaurant_location,
)


class IsLocationRestaurantPartner(permissions.BasePermission):

    def has_permission(self, request, view):

        profile = getattr(
            request.user,
            "profile",
            None,
        )

        account_type = getattr(
            profile,
            "account_type",
            None,
        )

        return (
            request.user.is_authenticated
            and account_type == "partner"
        )


class RestaurantLocationPreviewThrottle(UserRateThrottle):

    scope = "restaurant_location_preview"
    rate = "30/min"


class LocationInputSerializer(serializers.Serializer):

    name = serializers.CharField(
        max_length=FIELD_LIMITS["name"],
        required=False,
        allow_blank=True,
    )

    address = serializers.CharField(
        max_length=FIELD_LIMITS["address"],
        required=False,
        allow_blank=True,
    )

    locality = serializers.CharField(
        max_length=FIELD_LIMITS["locality"],
        required=False,
        allow_blank=True,
    )

    city = serializers.CharField(
        max_length=FIELD_LIMITS["city"],
        required=False,
        allow_blank=True,
    )

    pincode = serializers.CharField(
        max_length=FIELD_LIMITS["pincode"],
        required=False,
        allow_blank=True,
    )


class PartnerRestaurantLocationPreviewView(APIView):

    permission_classes = [
        permissions.IsAuthenticated,
        IsLocationRestaurantPartner,
    ]

    throttle_classes = [
        RestaurantLocationPreviewThrottle,
    ]

    def post(self, request):

        serializer = LocationInputSerializer(
            data=request.data
        )

        serializer.is_valid(
            raise_exception=True
        )

        try:

            result = resolve_restaurant_location(
                **serializer.validated_data
            )

            return Response(result)

        except RestaurantLocationUnavailable as exc:

            return Response(
                {"detail": exc.messages[0]},
                status=503,
            )

        except ValidationError as exc:

            return Response(
                {"detail": exc.messages[0]},
                status=400,
            )
