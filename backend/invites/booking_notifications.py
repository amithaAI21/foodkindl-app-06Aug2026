from django.db import transaction
from django.utils import timezone

from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from dineout.models import DineOutResponse
from .models import BookingConfirmationNotification


RECENT_READ_LIMIT = 50


# ============================================================
# SEND BOOKING CONFIRMATION
# ============================================================

def notify_booking_confirmed(booking):

    if booking.status != "confirmed":
        return

    if booking.dine_out_id:

        host_id = booking.dine_out.host_id

        # Get all accepted members
        recipient_ids = set(
            DineOutResponse.objects.filter(
                dine_out_id=booking.dine_out_id,
                status=DineOutResponse.Status.ACCEPTED,
            ).values_list(
                "guest_id",
                flat=True,
            )
        )

        # Include the host
        recipient_ids.add(host_id)

    else:
        recipient_ids = {booking.user_id}

    # Create one notification per member.
    # Prevent duplicate notifications.
    for recipient_id in recipient_ids:

        if recipient_id is not None:

            BookingConfirmationNotification.objects.get_or_create(
                booking_id=booking.pk,
                recipient_id=recipient_id,
            )


# ============================================================
# SERIALIZE NOTIFICATION
# ============================================================

def serialize_notification(notification):

    booking = notification.booking

    return {
        "id": notification.pk,
        "type": "booking_confirmed",
        "booking_id": booking.pk,
        "dine_out_id": booking.dine_out_id,
        "restaurant_name": booking.restaurant.name,
        "booking_date": booking.booking_date.isoformat(),
        "booking_time": booking.booking_time.strftime("%H:%M"),
        "guest_count": booking.guest_count,
        "booking_status": booking.status,
        "created_at": notification.created_at.isoformat(),
        "is_read": notification.read_at is not None,
    }


# ============================================================
# NOTIFICATION INBOX AND UNREAD COUNT
# ============================================================

def inbox_payload(user):

    queryset = (
        BookingConfirmationNotification.objects
        .filter(recipient=user)
        .select_related("booking__restaurant")
    )

    unread = list(
        queryset.filter(read_at__isnull=True)
    )

    recent_read = list(
        queryset.filter(
            read_at__isnull=False
        )[:RECENT_READ_LIMIT]
    )

    notifications = sorted(
        unread + recent_read,
        key=lambda item: (item.created_at, item.pk),
        reverse=True,
    )

    return {
        "unread_count": len(unread),
        "results": [
            serialize_notification(item)
            for item in notifications
        ],
    }


# ============================================================
# MARK NOTIFICATION AS READ
# ============================================================

class BookingNotificationReadSerializer(serializers.Serializer):

    ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        allow_empty=False,
        max_length=500,
    )

    all = serializers.BooleanField(
        required=False,
        default=False,
    )

    def validate(self, attrs):

        if bool(attrs.get("all")) == bool(attrs.get("ids")):

            raise serializers.ValidationError(
                "Send either all=true or notification ids."
            )

        return attrs


# ============================================================
# BOOKING NOTIFICATIONS API
# ============================================================

class BookingNotificationsView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        return Response(
            inbox_payload(request.user)
        )

    @transaction.atomic
    def post(self, request):

        serializer = BookingNotificationReadSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        payload = serializer.validated_data

        unread = BookingConfirmationNotification.objects.filter(
            recipient=request.user,
            read_at__isnull=True,
        )

        if not payload["all"]:

            unread = unread.filter(
                pk__in=payload["ids"]
            )

        unread.update(
            read_at=timezone.now()
        )

        return Response(
            inbox_payload(request.user)
        )