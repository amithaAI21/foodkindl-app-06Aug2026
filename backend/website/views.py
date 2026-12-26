from rest_framework.decorators import (
    api_view,
    permission_classes,
    authentication_classes,
)

from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from django.db.models import Q

from .models import (
    HomepageVideo,
    LearnShareContent,
)

from .serializers import (
    HomepageVideoSerializer,
    LearnShareContentSerializer,
)


# ============================================================
# HOMEPAGE VIDEO - FOOD WALK
# ============================================================

@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def homepage_video(request):

    video = (
        HomepageVideo.objects
        .filter(is_active=True)
        .exclude(video_url="")
        .order_by("-updated_at", "-pk")
        .first()
    )

    return Response(
        {
            "video": (
                HomepageVideoSerializer(video).data
                if video else None
            )
        },
        headers={
            "Cache-Control": "no-store"
        },
    )


# ============================================================
# LEARN & SHARE - PUBLIC CONTENT
# ============================================================

@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def learn_share_content(request):

    content = (
        LearnShareContent.objects
        .filter(is_active=True)
        .filter(
            (
                Q(content_type="video")
                & ~Q(video_url="")
            )
            |
            (
                Q(content_type="image")
                & ~Q(image_url="")
            )
        )
        .order_by("display_order")[:3]
    )

    serializer = LearnShareContentSerializer(
        content,
        many=True,
    )

    return Response(
        {
            "content": serializer.data
        },
        headers={
            "Cache-Control": "no-store"
        },
    )
    
from django.conf import settings
from django.core.mail import EmailMessage

from rest_framework import serializers
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
    throttle_classes,
)
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

import logging


logger = logging.getLogger(__name__)


# ============================================================
# CONTACT FORM RATE LIMIT
# ============================================================

class ContactRateThrottle(AnonRateThrottle):
    rate = "5/min"
    scope = "website_contact"


# ============================================================
# CONTACT FORM VALIDATION
# ============================================================

class ContactSerializer(serializers.Serializer):

    name = serializers.CharField(
        max_length=150,
        min_length=2,
    )

    email = serializers.EmailField()

    phone = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=20,
    )

    subject = serializers.ChoiceField(
        choices=[
            "general",
            "account_support",
            "safety",
            "report",
            "partnership",
            "creator",
            "careers",
            "media",
        ]
    )

    message = serializers.CharField(
        max_length=2000,
        allow_blank=False,
    )


# ============================================================
# PUBLIC CONTACT API
# ============================================================

@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([ContactRateThrottle])
def contact_view(request):

    serializer = ContactSerializer(
        data=request.data
    )

    if not serializer.is_valid():

        return Response(
            serializer.errors,
            status=400,
        )

    data = serializer.validated_data

    name = data["name"]
    email = data["email"]
    subject = data["subject"]
    message = data["message"]

    enquiry_type = subject.replace(
        "_", " "
    ).title()

    email_subject = (
        f"FoodKindl | {enquiry_type}"
    )

    email_body = (
        "New FoodKindl Contact Enquiry\n\n"
        f"Name: {name}\n"
        f"Email: {email}\n"
        f"Enquiry Type: {enquiry_type}\n\n"
        "Message:\n"
        f"{message}\n"
    )

    try:

        mail = EmailMessage(
            subject=email_subject,
            body=email_body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[
                "foodkindl74@gmail.com"
            ],
            reply_to=[email],
        )

        sent = mail.send(fail_silently=False)

        if sent != 1:
            raise RuntimeError("Email was not sent.")

        return Response(
            {
                "success": True,
                "message": "Message sent successfully.",
            },
            status=200,
        )

    except Exception:

        logger.error(
            "FoodKindl contact email delivery failed."
        )

        return Response(
            {
                "success": False,
                "detail": (
                    "Unable to send your message. "
                    "Please email foodkindl74@gmail.com directly."
                ),
            },
            status=503,
        )