

import json
import math
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlparse, parse_qs
from django.contrib.auth.models import User
from django.db.models import Q
from rest_framework import serializers
from rest_framework.permissions import BasePermission

from accounts.serializers import (
    ProfileSerializer,
    UserSerializer,
)

from .models import (
    Connection,
    Conversation,
    DirectMessage,
    FoodListing,
    Invitation,
    Post,
    PostComment,
    PostReport,
    SharedPost,
)


class PostReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = PostReport
        fields = ("reason", "details")
        extra_kwargs = {"details": {"required": False, "allow_blank": True}}


class PostCommentSerializer(serializers.ModelSerializer):
    author = UserSerializer(read_only=True)

    class Meta:
        model = PostComment
        fields = (
            "id",
            "author",
            "text",
            "created_at",
        )
        read_only_fields = (
            "id",
            "author",
            "created_at",
        )

    def validate_text(self, value):
        clean_text = value.strip()

        if not clean_text:
            raise serializers.ValidationError(
                "Comment cannot be empty."
            )

        if len(clean_text) > 1000:
            raise serializers.ValidationError(
                "Comment cannot exceed 1,000 characters."
            )

        return clean_text



class PostSerializer(serializers.ModelSerializer):
    author = UserSerializer(read_only=True)

    reaction_count = serializers.SerializerMethodField()
    reaction_summary = serializers.SerializerMethodField()
    my_reaction = serializers.SerializerMethodField()
    comment_count = serializers.SerializerMethodField()

    comments = PostCommentSerializer(
        many=True,
        read_only=True,
    )

    unique_view_count = serializers.SerializerMethodField()
    community_share_count = serializers.SerializerMethodField()
    saved_by_me = serializers.SerializerMethodField()

    class Meta:
        model = Post

        fields = (
            "id",
            "author",
            "post_type",
            "title",
            "text",
            "image",
            "video",
            "image_blob_key",
            "image_url",
            "image_original_name",
            "image_content_type",
            "video_blob_key",
            "video_url",
            "video_original_name",
            "video_content_type",
            "location_name",
            "latitude",
            "longitude",
            "reaction_count",
            "reaction_summary",
            "my_reaction",
            "comment_count",
            "comments",
            "unique_view_count",
            "share_count",
            "community_share_count",
            "saved_by_me",
            "created_at",
        )

        read_only_fields = (
            "id",
            "author",
            "moderation_status",
            "moderation_score",
            "moderation_reason",
            "reaction_count",
            "reaction_summary",
            "my_reaction",
            "comment_count",
            "comments",
            "unique_view_count",
            "share_count",
            "community_share_count",
            "saved_by_me",
            "created_at",
        )

        extra_kwargs = {
            "post_type": {"required": False},
            "title": {
                "required": False,
                "allow_blank": True,
            },
            "text": {
                "required": False,
                "allow_blank": True,
            },
            "image": {
                "required": False,
                "allow_null": True,
            },
            "video": {
                "required": False,
                "allow_null": True,
            },
            "image_blob_key": {
                "required": False,
                "allow_blank": True,
            },
            "image_url": {
                "required": False,
                "allow_blank": True,
            },
            "image_original_name": {
                "required": False,
                "allow_blank": True,
            },
            "image_content_type": {
                "required": False,
                "allow_blank": True,
            },
            "video_blob_key": {
                "required": False,
                "allow_blank": True,
            },
            "video_url": {
                "required": False,
                "allow_blank": True,
            },
            "video_original_name": {
                "required": False,
                "allow_blank": True,
            },
            "video_content_type": {
                "required": False,
                "allow_blank": True,
            },
            "location_name": {
                "required": False,
                "allow_blank": True,
            },
            "latitude": {
                "required": False,
                "allow_null": True,
            },
            "longitude": {
                "required": False,
                "allow_null": True,
            },
        }

    # --------------------------------------------------
    # REACTIONS
    # --------------------------------------------------

    def get_reaction_count(self, obj):
        return obj.reactions.count()

    def get_reaction_summary(self, obj):
        summary = {
            "like": 0,
            "love": 0,
            "haha": 0,
            "wow": 0,
            "sad": 0,
            "angry": 0,
        }

        for reaction in obj.reactions.all():
            reaction_type = reaction.reaction_type

            if reaction_type in summary:
                summary[reaction_type] += 1

        return summary

    def get_my_reaction(self, obj):
        request = self.context.get("request")

        if not request or not request.user.is_authenticated:
            return None

        reaction = obj.reactions.filter(
            user=request.user
        ).first()

        return reaction.reaction_type if reaction else None

    # --------------------------------------------------
    # COMMENTS / VIEWS / SAVED POSTS
    # --------------------------------------------------

    def get_comment_count(self, obj):
        return obj.comments.count()

    def get_unique_view_count(self, obj):
        return obj.unique_views.count()

    def get_community_share_count(self, obj):
        return obj.community_shares.count()

    def get_saved_by_me(self, obj):
        request = self.context.get("request")

        if not request or not request.user.is_authenticated:
            return False

        return obj.saved_by.filter(
            user=request.user
        ).exists()

    # --------------------------------------------------
    # LEGACY DJANGO IMAGE UPLOAD VALIDATION
    # --------------------------------------------------

    def validate_image(self, uploaded_file):
        if not uploaded_file:
            return uploaded_file

        maximum_size = 5 * 1024 * 1024

        if uploaded_file.size > maximum_size:
            raise serializers.ValidationError(
                "Image must not exceed 5 MB."
            )

        allowed_types = {
            "image/jpeg",
            "image/png",
            "image/webp",
        }

        content_type = getattr(
            uploaded_file,
            "content_type",
            "",
        )

        if content_type not in allowed_types:
            raise serializers.ValidationError(
                "Upload a JPG, PNG, or WebP image."
            )

        return uploaded_file

    # --------------------------------------------------
    # LEGACY DJANGO VIDEO UPLOAD VALIDATION
    # --------------------------------------------------

    def validate_video(self, uploaded_file):
        if not uploaded_file:
            return uploaded_file

        maximum_size = 5 * 1024 * 1024

        if uploaded_file.size >= maximum_size:
            raise serializers.ValidationError(
                "Please upload a video shorter than 50 seconds "
                "and smaller than 5 MB."
            )

        allowed_types = {
            "video/mp4",
            "video/webm",
            "video/quicktime",
        }

        content_type = getattr(
            uploaded_file,
            "content_type",
            "",
        )

        if content_type not in allowed_types:
            raise serializers.ValidationError(
                "Upload an MP4, WebM, or MOV video."
            )

        suffix = Path(uploaded_file.name).suffix.lower()

        if suffix not in {".mp4", ".webm", ".mov"}:
            raise serializers.ValidationError(
                "Upload an MP4, WebM, or MOV video."
            )

        probe = shutil.which("ffprobe")

        if not probe:
            raise serializers.ValidationError(
                "Video validation unavailable: FFprobe is not installed."
            )

        try:
            with TemporaryDirectory(
                prefix="fk-upload-"
            ) as directory:

                path = Path(directory) / ("upload" + suffix)

                with path.open("wb") as target:
                    for chunk in uploaded_file.chunks():
                        target.write(chunk)

                result = subprocess.run(
                    [
                        probe,
                        "-v", "error",
                        "-protocol_whitelist", "file,pipe",
                        "-show_format",
                        "-show_streams",
                        "-of", "json",
                        str(path),
                    ],
                    capture_output=True,
                    check=True,
                    timeout=15,
                )

                info = json.loads(result.stdout)

                duration = float(
                    info["format"]["duration"]
                )

                formats = set(
                    info["format"]["format_name"].split(",")
                )

                if not formats.intersection(
                    {"mov", "mp4", "webm", "matroska"}
                ):
                    raise ValueError("Unsupported container")

                if not any(
                    stream.get("codec_type") == "video"
                    for stream in info["streams"]
                ):
                    raise ValueError("Missing video stream")

                if (
                    not math.isfinite(duration)
                    or duration <= 0
                    or duration >= 50
                ):
                    raise serializers.ValidationError(
                        "Please upload a video shorter than 50 seconds "
                        "and smaller than 5 MB."
                    )

        except serializers.ValidationError:
            raise

        except (
            OSError,
            subprocess.SubprocessError,
            ValueError,
            KeyError,
            TypeError,
        ):
            raise serializers.ValidationError(
                "Video could not be validated. "
                "Upload a valid MP4, WebM, or MOV file."
            )

        finally:
            uploaded_file.seek(0)

        return uploaded_file

    # --------------------------------------------------
    # NETLIFY BLOB VALIDATION
    # --------------------------------------------------

    
def validate_blob_media(self, attrs, media_type):
    key_field = f"{media_type}_blob_key"
    url_field = f"{media_type}_url"
    content_type_field = f"{media_type}_content_type"

    allowed_types = (
        {
            "image/jpeg",
            "image/png",
            "image/webp",
        }
        if media_type == "image"
        else {
            "video/mp4",
            "video/webm",
            "video/quicktime",
        }
    )

    # Preserve existing metadata during PATCH.
    if key_field in attrs:
        key = (attrs.get(key_field) or "").strip()
    else:
        key = (
            getattr(self.instance, key_field, "") or ""
            if self.instance else ""
        ).strip()

    if url_field in attrs:
        url = (attrs.get(url_field) or "").strip()
    else:
        url = (
            getattr(self.instance, url_field, "") or ""
            if self.instance else ""
        ).strip()

    if content_type_field in attrs:
        content_type = (
            attrs.get(content_type_field) or ""
        ).strip().lower()
    else:
        content_type = (
            getattr(self.instance, content_type_field, "") or ""
            if self.instance else ""
        ).strip().lower()

    # Key and URL must be provided together.
    if bool(key) != bool(url):
        raise serializers.ValidationError({
            url_field: (
                "A Blob key and media URL must be provided together."
            )
        })

    if not key and not url:
        return

    # Validate storage key.
    expected_prefix = f"{media_type}s/"

    if (
        not key.startswith(expected_prefix)
        or ".." in key
        or "\\" in key
        or key.startswith("/")
        or len(key) > 500
    ):
        raise serializers.ValidationError({
            key_field: "Invalid media storage key."
        })

    # Validate URL.
    try:
        parsed_url = urlparse(url)
        hostname = (parsed_url.hostname or "").lower()
    except ValueError:
        raise serializers.ValidationError({
            url_field: "Invalid media URL."
        })

    # Only FoodKindl-owned domains are accepted.
    allowed_hosts = {
        "myfoodkindlapps.netlify.app",
        "foodkindl.com",
        "www.foodkindl.com",
    }

    if (
        parsed_url.scheme.lower() != "https"
        or hostname not in allowed_hosts
        or parsed_url.port is not None
        or parsed_url.username
        or parsed_url.password
        or parsed_url.fragment
        or parsed_url.path != "/.netlify/functions/media"
    ):
        raise serializers.ValidationError({
            url_field: (
                "Only FoodKindl Netlify media URLs are allowed."
            )
        })

    # Validate that URL key matches the submitted Blob key.
    query_key = parse_qs(
        parsed_url.query,
        strict_parsing=True,
    ).get("key", [])

    if len(query_key) != 1 or query_key[0] != key:
        raise serializers.ValidationError({
            url_field: (
                "The media URL does not match the Blob key."
            )
        })

    # Validate MIME type.
    if content_type not in allowed_types:
        raise serializers.ValidationError({
            content_type_field: (
                "Unsupported media content type."
            )
        })


    # --------------------------------------------------
    # POST VALIDATION
    # --------------------------------------------------

    def validate(self, attrs):
        instance = self.instance

        def current_value(field, default=None):
            if field in attrs:
                return attrs[field]

            if instance is not None:
                return getattr(instance, field, default)

            return default

        post_type = current_value("post_type", "post")
        title = current_value("title", "") or ""
        text = current_value("text", "") or ""

        image = current_value("image")
        video = current_value("video")

        image_url = current_value("image_url", "") or ""
        video_url = current_value("video_url", "") or ""

        title = title.strip()

        text = (
            text.replace("\r\n", "\n")
            .replace("\r", "\n")
            .strip()
        )

        image_url = image_url.strip()
        video_url = video_url.strip()

        valid_post_types = {
            "post",
            "article",
            "image",
            "video",
        }

        if post_type not in valid_post_types:
            raise serializers.ValidationError({
                "post_type": "Invalid post type."
            })

        # Article validation.
        if post_type == "article":
            if not title:
                raise serializers.ValidationError({
                    "title": "Article title is required."
                })

            if len(title) > 150:
                raise serializers.ValidationError({
                    "title": (
                        "Article title cannot exceed 150 characters."
                    )
                })

            if len(text) > 10000:
                raise serializers.ValidationError({
                    "text": (
                        "Article cannot exceed 10,000 characters."
                    )
                })

        # Text post validation.
        if post_type in {"post", "article"} and not text:
            raise serializers.ValidationError({
                "text": "Content is required."
            })

        # Image post validation.
        if post_type == "image" and not (
            image or image_url
        ):
            raise serializers.ValidationError({
                "image_url": "Please upload an image."
            })

        # Video post validation.
        if post_type == "video" and not (
            video or video_url
        ):
            raise serializers.ValidationError({
                "video_url": "Please upload a video."
            })

        # Do not allow both image and video in one post.
        has_image = bool(image or image_url)
        has_video = bool(video or video_url)

        if has_image and has_video:
            raise serializers.ValidationError(
                "Upload one image or one video per post."
            )

        # Media must match the selected post type.
        if post_type == "image" and has_video:
            raise serializers.ValidationError({
                "video_url": (
                    "An image post cannot contain a video."
                )
            })

        if post_type == "video" and has_image:
            raise serializers.ValidationError({
                "image_url": (
                    "A video post cannot contain an image."
                )
            })

        # Validate both Blob metadata sets.
        self.validate_blob_media(
            attrs,
            "image",
        )

        self.validate_blob_media(
            attrs,
            "video",
        )

        attrs["title"] = title
        attrs["text"] = text

        return attrs



class SharedPostSerializer(serializers.ModelSerializer):
    shared_by = UserSerializer(read_only=True)

    original_post = PostSerializer(
        read_only=True
    )

    class Meta:
        model = SharedPost
        fields = (
            "id",
            "original_post",
            "shared_by",
            "message",
            "created_at",
        )
        read_only_fields = (
            "id",
            "original_post",
            "shared_by",
            "created_at",
        )

    def validate_message(self, value):
        clean_message = value.strip()

        if len(clean_message) > 2000:
            raise serializers.ValidationError(
                "Repost message cannot exceed 2,000 characters."
            )

        return clean_message


class FoodListingSerializer(serializers.ModelSerializer):
    owner = UserSerializer(read_only=True)
    claimed_by = UserSerializer(read_only=True)

    class Meta:
        model = FoodListing
        fields = (
            "id",
            "owner",
            "title",
            "description",
            "quantity",
            "quantity_kg",
            "location",
            "pickup_time",
            "image",
            "image_blob_key",
            "image_url",
            "image_original_name",
            "image_content_type",
            "status",
            "claimed_by",
            "created_at",
        )

        read_only_fields = (
            "id",
            "owner",
            "status",
            "claimed_by",
            "created_at",
        )

        extra_kwargs = {
            "image": {
                "required": False,
                "allow_null": True,
            },
            "image_blob_key": {
                "required": False,
                "allow_blank": True,
            },
            "image_url": {
                "required": False,
                "allow_blank": True,
            },
            "image_original_name": {
                "required": False,
                "allow_blank": True,
            },
            "image_content_type": {
                "required": False,
                "allow_blank": True,
            },
        }

    def validate_quantity_kg(self, value):
        if value <= 0:
            raise serializers.ValidationError(
                "Weight must be greater than zero."
            )

        return value


class InvitationSerializer(serializers.ModelSerializer):
    sender = UserSerializer(read_only=True)
    receiver = UserSerializer(read_only=True)

    receiver_email = serializers.EmailField(
        write_only=True,
        required=True,
    )

    class Meta:
        model = Invitation

        fields = (
            "id",
            "sender",
            "receiver",
            "receiver_email",
            "title",
            "note",
            "cuisine",
            "location",
            "scheduled_for",
            "meet_type",
            "status",
            "created_at",
        )

        read_only_fields = (
            "id",
            "sender",
            "receiver",
            "status",
            "created_at",
        )

    def validate_receiver_email(self, value):
        email = value.strip().lower()
        request = self.context.get("request")

        if (
            request
            and request.user.is_authenticated
            and request.user.email.lower() == email
        ):
            raise serializers.ValidationError(
                "You cannot send an invitation to yourself."
            )

        if not User.objects.filter(
            email__iexact=email,
            is_active=True,
        ).exists():
            raise serializers.ValidationError(
                "No active FoodKindl user was found with this email."
            )

        return email

    def create(self, validated_data):
        receiver_email = validated_data.pop(
            "receiver_email"
        )

        try:
            receiver = User.objects.get(
                email__iexact=receiver_email,
                is_active=True,
            )
        except User.DoesNotExist:
            raise serializers.ValidationError(
                {
                    "receiver_email": (
                        "No active FoodKindl user was found "
                        "with this email."
                    )
                }
            )

        return Invitation.objects.create(
            receiver=receiver,
            **validated_data,
        )


class MemberSerializer(serializers.ModelSerializer):
    """Member directory projection; private details are gated on accepted connections."""
    profile = serializers.SerializerMethodField()
    full_name = serializers.SerializerMethodField()
    connection_status = serializers.SerializerMethodField()
    connection_id = serializers.SerializerMethodField()
    profile_visibility = serializers.SerializerMethodField()
    is_private = serializers.SerializerMethodField()
    can_view_full_profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "first_name", "last_name", "full_name", "profile",
            "connection_status", "connection_id", "profile_visibility",
            "is_private", "can_view_full_profile",
        )
        read_only_fields = fields

    def get_full_name(self, obj):
        name = obj.get_full_name().strip()
        return name if name and "@" not in name else "FoodKindl Member"

    def get_connection(self, obj):
        request = self.context.get("request")
        if not request or not request.user or not request.user.is_authenticated:
            return None
        if request.user.id == obj.id:
            return None
        # MemberListView loads connection state in one query for the whole directory.
        if "directory_connections" in self.context:
            return self.context["directory_connections"].get(obj.id)
        cache = getattr(self, "_connection_cache", None)
        if cache is None:
            cache = self._connection_cache = {}
        if obj.id not in cache:
            cache[obj.id] = Connection.objects.filter(
                Q(sender=request.user, receiver=obj) |
                Q(sender=obj, receiver=request.user)
            ).order_by("-created_at", "-pk").first()
        return cache[obj.id]

    def get_connection_status(self, obj):
        connection = self.get_connection(obj)
        if not connection:
            return "none"
        if connection.status == "accepted":
            return "connected"
        if connection.status == "pending":
            request = self.context.get("request")
            return "request_sent" if request and connection.sender_id == request.user.id else "request_received"
        return connection.status

    def get_connection_id(self, obj):
        connection = self.get_connection(obj)
        return connection.id if connection else None

    def get_profile_visibility(self, obj):
        profile = getattr(obj, "profile", None)
        return "public" if profile and profile.profile_visibility == "public" else "private"

    def get_is_private(self, obj):
        return self.get_profile_visibility(obj) == "private"

    def get_can_view_full_profile(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        if request.user.id == obj.id:
            return True
        if self.get_profile_visibility(obj) == "public":
            return True
        return self.get_connection_status(obj) == "connected"

    def get_profile(self, obj):
        profile = getattr(obj, "profile", None)
        if profile is None:
            return {}
        # The primary image and broad city remain visible. No private
        # contact information is sent in either limited or full responses.
        public_fields = {
            "profile_image_1", "profile_image_1_url", "city",
            "is_verified", "profile_visibility", "account_type",
        }
        full_fields = {
            "locality", "state", "role", "college_workplace", "bio",
            "dietary_preference", "favorite_cuisines", "interests",
            "food_connection_preferences", "profile_image_2",
            "profile_image_2_url", "profile_image_3", "profile_image_3_url",
        }
        # Avoid serializing private fields at all for limited viewers.
        allowed = public_fields | full_fields if self.get_can_view_full_profile(obj) else public_fields
        serializer = ProfileSerializer(profile, context=self.context)
        for key in list(serializer.fields):
            if key not in allowed:
                serializer.fields.pop(key)
        data = {key: value for key, value in serializer.data.items() if key in allowed}
        data["profile_visibility"] = self.get_profile_visibility(obj)
        data["is_verified"] = bool(profile.is_verified)
        return data


class CookTogetherMemberSerializer(serializers.ModelSerializer):
    """Minimal invite-picker data, without emails, phone numbers or raw gender."""
    full_name = serializers.SerializerMethodField()
    eligible_for_women_only = serializers.SerializerMethodField()
    profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "full_name", "eligible_for_women_only", "profile")
        read_only_fields = fields

    def get_full_name(self, obj):
        name = obj.get_full_name().strip()
        return name if name and "@" not in name else "FoodKindl Member"

    def get_eligible_for_women_only(self, obj):
        profile = getattr(obj, "profile", None)
        return bool(profile and str(profile.gender or "").strip().lower() == "female")

    def get_profile(self, obj):
        profile = getattr(obj, "profile", None)
        if not profile:
            return {}
        result = {"account_type": profile.account_type}
        # Location is not included for private profiles in the invite picker.
        if profile.profile_visibility == "public":
            result.update({"locality": profile.locality, "city": profile.city})
        return result


class ConnectionParticipantSerializer(serializers.ModelSerializer):
    """Safe identity summary for request cards, independent of profile visibility."""
    full_name = serializers.SerializerMethodField()
    profile = serializers.SerializerMethodField()
    profile_visibility = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "first_name", "last_name", "full_name", "profile", "profile_visibility")
        read_only_fields = fields

    def get_full_name(self, obj):
        name = obj.get_full_name().strip()
        return name if name and "@" not in name else "FoodKindl Member"

    def get_profile_visibility(self, obj):
        profile = getattr(obj, "profile", None)
        return "public" if profile and profile.profile_visibility == "public" else "private"

    def get_profile(self, obj):
        profile = getattr(obj, "profile", None)
        if profile is None:
            return {}
        photo = getattr(profile, "profile_image_1_url", "") or ""
        if not photo:
            image = getattr(profile, "profile_image_1", None)
            if image:
                try:
                    photo = image.url
                    request = self.context.get("request")
                    if request is not None:
                        photo = request.build_absolute_uri(photo)
                except (ValueError, AttributeError, NotImplementedError):
                    photo = ""
        return {
            "account_type": profile.account_type,
            "profile_visibility": self.get_profile_visibility(obj),
            "city": profile.city or "",
            "is_verified": bool(profile.is_verified),
            "profile_image_1_url": photo,
        }


class ConnectionSerializer(serializers.ModelSerializer):
    sender = ConnectionParticipantSerializer(read_only=True)
    receiver = ConnectionParticipantSerializer(read_only=True)

    receiver_id = serializers.IntegerField(
        write_only=True,
        required=True,
    )

    class Meta:
        model = Connection

        fields = (
            "id",
            "sender",
            "receiver",
            "receiver_id",
            "status",
            "created_at",
            "updated_at",
        )

        read_only_fields = (
            "id",
            "sender",
            "receiver",
            "status",
            "created_at",
            "updated_at",
        )

    def validate_receiver_id(self, value):
        request = self.context.get("request")

        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError(
                "Authentication is required."
            )

        if request.user.id == value:
            raise serializers.ValidationError(
                "You cannot connect with yourself."
            )

        viewer_profile = getattr(request.user, "profile", None)
        blocked_ids = viewer_profile.blocked_users.values_list("pk", flat=True) if viewer_profile is not None else []
        if not User.objects.filter(
            id=value,
            is_active=True,
            is_staff=False,
            is_superuser=False,
            profile__account_type="member",
            profile__member_profile_enabled=True,
        ).exclude(profile__blocked_users=request.user).exclude(pk__in=blocked_ids).exists():
            raise serializers.ValidationError(
                "This FoodKindl member was not found."
            )

        return value

    def validate(self, attrs):
        request = self.context.get("request")
        receiver_id = attrs.get("receiver_id")

        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError(
                {
                    "detail": "Authentication is required."
                }
            )

        existing_connection = (
            Connection.objects
            .filter(
                Q(
                    sender=request.user,
                    receiver_id=receiver_id,
                )
                | Q(
                    sender_id=receiver_id,
                    receiver=request.user,
                )
            )
            .order_by("-created_at")
            .first()
        )

        if existing_connection:
            if existing_connection.status == "accepted":
                raise serializers.ValidationError(
                    {
                        "detail": (
                            "You are already connected "
                            "with this member."
                        )
                    }
                )

            if (
                existing_connection.status == "pending"
                and existing_connection.sender_id
                == receiver_id
            ):
                raise serializers.ValidationError(
                    {
                        "detail": (
                            "This member has already sent "
                            "you a connection request."
                        )
                    }
                )

            if (
                existing_connection.status == "pending"
                and existing_connection.sender_id
                == request.user.id
            ):
                raise serializers.ValidationError(
                    {
                        "detail": (
                            "You have already sent a "
                            "connection request to this member."
                        )
                    }
                )

        return attrs

    def create(self, validated_data):
        request = self.context["request"]

        receiver_id = validated_data.pop(
            "receiver_id"
        )

        receiver = User.objects.get(
            id=receiver_id,
            is_active=True,
        )

        existing_connection = (
            Connection.objects
            .filter(
                sender=request.user,
                receiver=receiver,
            )
            .first()
        )

        if existing_connection:
            existing_connection.status = "pending"

            existing_connection.save(
                update_fields=[
                    "status",
                    "updated_at",
                ]
            )

            return existing_connection

        return Connection.objects.create(
            sender=request.user,
            receiver=receiver,
            status="pending",
        )


class DirectMessageSerializer(serializers.ModelSerializer):
    sender = UserSerializer(
        read_only=True
    )

    class Meta:
        model = DirectMessage

        fields = (
            "id",
            "conversation",
            "sender",
            "text",
            "is_read",
            "created_at",
        )

        read_only_fields = (
            "id",
            "conversation",
            "sender",
            "is_read",
            "created_at",
        )

    def validate_text(self, value):
        clean_text = value.strip()

        if not clean_text:
            raise serializers.ValidationError(
                "Message cannot be empty."
            )

        if len(clean_text) > 3000:
            raise serializers.ValidationError(
                "Message cannot exceed 3,000 characters."
            )

        return clean_text


class ConversationSerializer(serializers.ModelSerializer):
    participants = UserSerializer(
        many=True,
        read_only=True,
    )

    other_user = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    food_listing_id = serializers.IntegerField(
        source="food_listing.id",
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = Conversation
        fields = (
            "id",
            "conversation_type",
            "title",
            "food_listing_id",
            "participants",
            "other_user",
            "last_message",
            "unread_count",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_other_user(self, obj):
        request = self.context.get("request")

        if obj.conversation_type != "direct":
            return None

        if (
            not request
            or not request.user
            or not request.user.is_authenticated
        ):
            return None

        other_user = (
            obj.participants
            .exclude(id=request.user.id)
            .select_related("profile")
            .first()
        )

        if not other_user:
            return None

        return UserSerializer(
            other_user,
            context={"request": request},
        ).data

    def get_last_message(self, obj):
        message = (
            obj.messages
            .select_related(
                "sender",
                "sender__profile",
            )
            .order_by("-created_at")
            .first()
        )

        if not message:
            return None

        return DirectMessageSerializer(
            message,
            context=self.context,
        ).data

    def get_unread_count(self, obj):
        request = self.context.get("request")

        if (
            not request
            or not request.user
            or not request.user.is_authenticated
        ):
            return 0

        return (
            obj.messages
            .filter(is_read=False)
            .exclude(sender=request.user)
            .count()
        )


class IsVerifiedMember(BasePermission):
    message = (
        "Your Government ID must be approved "
        "before you can access this feature."
    )

    def has_permission(
        self,
        request,
        view,
    ):
        if not request.user.is_authenticated:
            return False

        profile = getattr(
            request.user,
            "profile",
            None,
        )

        return bool(
            profile
            and profile.is_verified
            and profile.verification_status
            == "approved"
        )