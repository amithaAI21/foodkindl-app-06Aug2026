from decimal import (
    Decimal,
    InvalidOperation,
)

from django.shortcuts import (
    get_object_or_404,
)

from rest_framework import (
    permissions,
    status,
)

from rest_framework.parsers import (
    FormParser,
    JSONParser,
    MultiPartParser,
)

from rest_framework.response import (
    Response,
)

from rest_framework.views import (
    APIView,
)

from accounts.models import (
    Profile,
)

from .models import (
    Restaurant,
    RestaurantImage,
    RestaurantMenuItem,
)

from .netlify_blob import (
    upload_image_to_netlify,
)

from .partner_serializers import (
    PartnerMenuItemSerializer,
    PartnerRestaurantImageSerializer,
    PartnerRestaurantSerializer,
)


# ============================================================
# IMAGE SETTINGS
# ============================================================

ALLOWED_IMAGE_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
}


MAX_IMAGE_SIZE = (
    8 * 1024 * 1024
)


# ============================================================
# PARTNER CHECK
# ============================================================

def get_partner_profile(
    user,
):

    profile, _ = (
        Profile.objects
        .get_or_create(
            user=user
        )
    )


    return profile


def ensure_partner(
    user,
):

    if (
        not user
        or
        not user.is_authenticated
    ):

        return False


    profile = (
        get_partner_profile(
            user
        )
    )


    return (
        profile.account_type
        ==
        "partner"
    )


def partner_required_response():

    return Response(
        {
            "detail":
                "Partner account required."
        },
        status=
            status.HTTP_403_FORBIDDEN,
    )


# ============================================================
# GET OWNED RESTAURANT
# ============================================================

def get_owned_restaurant(
    user,
    restaurant_id,
):

    return get_object_or_404(

        Restaurant.objects
        .prefetch_related(
            "images",
            "menu_items",
        ),

        id=
            restaurant_id,

        owner=
            user,
    )


# ============================================================
# IMAGE VALIDATION
# ============================================================

def validate_uploaded_image(
    uploaded_file,
):

    if not uploaded_file:

        return (
            False,
            "Please select an image."
        )


    content_type = (
        getattr(
            uploaded_file,
            "content_type",
            "",
        )
        or
        ""
    ).lower()


    if (
        content_type
        not in
        ALLOWED_IMAGE_TYPES
    ):

        return (
            False,
            (
                "Only JPG, PNG and WebP "
                "images are allowed."
            )
        )


    if (
        uploaded_file.size
        >
        MAX_IMAGE_SIZE
    ):

        return (
            False,
            "Image must be smaller than 8 MB."
        )


    return (
        True,
        ""
    )


# ============================================================
# UPLOAD TO NETLIFY
# ============================================================

def upload_to_netlify(
    uploaded_file,
    category,
):

    result = (
        upload_image_to_netlify(

            uploaded_file=
                uploaded_file,

            category=
                category,
        )
    )


    if not isinstance(
        result,
        dict,
    ):

        raise ValueError(
            "Invalid response from image storage."
        )


    image_url = (
        result.get(
            "url",
            "",
        )
        or
        ""
    )


    if not image_url:

        raise ValueError(
            (
                "Image storage did not "
                "return an image URL."
            )
        )


    return {
        "key":
            (
                result.get(
                    "key",
                    "",
                )
                or
                ""
            ),

        "url":
            image_url,
    }


# ============================================================
# PARTNER RESTAURANT LIST + CREATE
# ============================================================

class PartnerRestaurantListCreateView(
    APIView
):

    permission_classes = [
        permissions.IsAuthenticated,
    ]


    parser_classes = [
        JSONParser,
        MultiPartParser,
        FormParser,
    ]


    # --------------------------------------------------------
    # GET
    # --------------------------------------------------------

    def get(
        self,
        request,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        restaurants = (

            Restaurant.objects

            .filter(
                owner=
                    request.user
            )

            .prefetch_related(
                "images",
                "menu_items",
            )

            .order_by(
                "-created_at"
            )
        )


        serializer = (
            PartnerRestaurantSerializer(
                restaurants,
                many=True,
                context={
                    "request":
                        request,
                },
            )
        )


        return Response(
            serializer.data,
            status=
                status.HTTP_200_OK,
        )


    # --------------------------------------------------------
    # CREATE
    # --------------------------------------------------------

    def post(
        self,
        request,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        serializer = (
            PartnerRestaurantSerializer(
                data=
                    request.data,

                context={
                    "request":
                        request,
                },
            )
        )


        serializer.is_valid(
            raise_exception=True
        )


        restaurant = (
            serializer.save(

                owner=
                    request.user,

                is_active=
                    True,
            )
        )


        output = (
            PartnerRestaurantSerializer(
                restaurant,
                context={
                    "request":
                        request,
                },
            )
        )


        return Response(
            output.data,
            status=
                status.HTTP_201_CREATED,
        )


# ============================================================
# RESTAURANT DETAIL
# ============================================================

class PartnerRestaurantDetailView(
    APIView
):

    permission_classes = [
        permissions.IsAuthenticated,
    ]


    parser_classes = [
        JSONParser,
        MultiPartParser,
        FormParser,
    ]


    def get(
        self,
        request,
        restaurant_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        restaurant = (
            get_owned_restaurant(
                request.user,
                restaurant_id,
            )
        )


        serializer = (
            PartnerRestaurantSerializer(
                restaurant,
                context={
                    "request":
                        request,
                },
            )
        )


        return Response(
            serializer.data
        )


    # --------------------------------------------------------
    # UPDATE
    # --------------------------------------------------------

    def patch(
        self,
        request,
        restaurant_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        restaurant = (
            get_owned_restaurant(
                request.user,
                restaurant_id,
            )
        )


        serializer = (
            PartnerRestaurantSerializer(

                restaurant,

                data=
                    request.data,

                partial=True,

                context={
                    "request":
                        request,
                },
            )
        )


        serializer.is_valid(
            raise_exception=True
        )


        restaurant = (
            serializer.save()
        )


        output = (
            PartnerRestaurantSerializer(
                restaurant,
                context={
                    "request":
                        request,
                },
            )
        )


        return Response(
            output.data
        )
        
        # --------------------------------------------------------
    # DELETE / DEACTIVATE RESTAURANT
    # --------------------------------------------------------

    def delete(self, request, restaurant_id):

        if not ensure_partner(request.user):
            return partner_required_response()

        restaurant = get_owned_restaurant(
            request.user,
            restaurant_id,
        )

        if not restaurant.is_active:
            return Response(
                {"detail": "Restaurant is already deactivated."},
                status=status.HTTP_200_OK,
            )

        restaurant.is_active = False
        restaurant.save(update_fields=["is_active", "updated_at"])

        return Response(
            {
                "detail": "Restaurant deactivated successfully.",
                "restaurant_id": restaurant.id,
                "is_active": False,
            },
            status=status.HTTP_200_OK,
        )


# ============================================================
# MAIN RESTAURANT PHOTO
# ============================================================

class PartnerRestaurantMainPhotoView(
    APIView
):

    permission_classes = [
        permissions.IsAuthenticated,
    ]


    parser_classes = [
        MultiPartParser,
        FormParser,
    ]


    def post(
        self,
        request,
        restaurant_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        restaurant = (
            get_owned_restaurant(
                request.user,
                restaurant_id,
            )
        )


        uploaded_file = (
            request.FILES.get(
                "image"
            )
        )


        valid, error_message = (
            validate_uploaded_image(
                uploaded_file
            )
        )


        if not valid:

            return Response(
                {
                    "detail":
                        error_message
                },
                status=
                    status.HTTP_400_BAD_REQUEST,
            )


        try:

            upload_result = (
                upload_to_netlify(

                    uploaded_file=
                        uploaded_file,

                    category=
                        "restaurants/main",
                )
            )


        except Exception as exc:

            print(
                "MAIN PHOTO UPLOAD ERROR:",
                repr(exc),
            )


            return Response(
                {
                    "detail":
                        (
                            "Photo upload failed. "
                            f"{str(exc)}"
                        )
                },
                status=
                    status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


        restaurant.image_blob_key = (
            upload_result[
                "key"
            ]
        )


        restaurant.image_url = (
            upload_result[
                "url"
            ]
        )


        restaurant.image_original_name = (
            uploaded_file.name
        )


        restaurant.image_content_type = (
            getattr(
                uploaded_file,
                "content_type",
                "",
            )
            or
            ""
        )


        restaurant.save(
            update_fields=[
                "image_blob_key",
                "image_url",
                "image_original_name",
                "image_content_type",
                "updated_at",
            ]
        )


        output = (
            PartnerRestaurantSerializer(
                restaurant,
                context={
                    "request":
                        request,
                },
            )
        )


        return Response(
            output.data,
            status=
                status.HTTP_200_OK,
        )


# ============================================================
# ADD MULTIPLE GALLERY PHOTOS
# ============================================================

class PartnerRestaurantPhotosView(
    APIView
):

    permission_classes = [
        permissions.IsAuthenticated,
    ]

    parser_classes = [
        MultiPartParser,
        FormParser,
    ]

    # ========================================================
    # GET EXISTING GALLERY PHOTOS
    # ========================================================

    def get(
        self,
        request,
        restaurant_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )

        restaurant = (
            get_owned_restaurant(
                request.user,
                restaurant_id,
            )
        )

        images = (
            RestaurantImage.objects
            .filter(
                restaurant=restaurant,
                is_active=True,
            )
            .order_by(
                "sort_order",
                "id",
            )
        )

        serializer = (
            PartnerRestaurantImageSerializer(
                images,
                many=True,
                context={
                    "request":
                        request,
                },
            )
        )

        return Response(
            serializer.data,
            status=
                status.HTTP_200_OK,
        )

    # ========================================================
    # POST / UPLOAD GALLERY PHOTOS
    # ========================================================

    def post(
        self,
        request,
        restaurant_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )

        restaurant = (
            get_owned_restaurant(
                request.user,
                restaurant_id,
            )
        )

        # ----------------------------------------------------
        # MULTIPLE PHOTOS
        # Frontend can send:
        #
        # images = [file1, file2, ...]
        # ----------------------------------------------------

        uploaded_files = (
            request.FILES.getlist(
                "images"
            )
        )

        # ----------------------------------------------------
        # ALSO SUPPORT SINGLE "image"
        # ----------------------------------------------------

        if not uploaded_files:

            single_file = (
                request.FILES.get(
                    "image"
                )
            )

            if single_file:

                uploaded_files = [
                    single_file
                ]

        # ----------------------------------------------------
        # ALSO SUPPORT SINGLE "file"
        # ----------------------------------------------------

        if not uploaded_files:

            single_file = (
                request.FILES.get(
                    "file"
                )
            )

            if single_file:

                uploaded_files = [
                    single_file
                ]

        # ----------------------------------------------------
        # NOTHING RECEIVED
        # ----------------------------------------------------

        if not uploaded_files:

            return Response(
                {
                    "detail":
                        (
                            "Please select at least "
                            "one image."
                        )
                },
                status=
                    status.HTTP_400_BAD_REQUEST,
            )

        created_images = []

        current_count = (
            RestaurantImage.objects
            .filter(
                restaurant=restaurant
            )
            .count()
        )

        # ====================================================
        # UPLOAD EACH IMAGE
        # ====================================================

        for index, uploaded_file in enumerate(
            uploaded_files
        ):

            # ------------------------------------------------
            # VALIDATE FILE
            # ------------------------------------------------

            valid, error_message = (
                validate_uploaded_image(
                    uploaded_file
                )
            )

            if not valid:

                return Response(
                    {
                        "detail":
                            (
                                f"{uploaded_file.name}: "
                                f"{error_message}"
                            )
                    },
                    status=
                        status.HTTP_400_BAD_REQUEST,
                )

            # ------------------------------------------------
            # UPLOAD TO NETLIFY
            # ------------------------------------------------

            try:

                upload_result = (
                    upload_to_netlify(

                        uploaded_file=
                            uploaded_file,

                        category=
                            "restaurants/gallery",
                    )
                )

            except Exception as exc:

                print(
                    "GALLERY PHOTO ERROR:",
                    repr(exc),
                )

                return Response(
                    {
                        "detail":
                            (
                                "Gallery upload failed. "
                                f"{str(exc)}"
                            )
                    },
                    status=
                        status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            # ------------------------------------------------
            # SAVE DATABASE RECORD
            # ------------------------------------------------

            image = (
                RestaurantImage.objects
                .create(

                    restaurant=
                        restaurant,

                    image_blob_key=
                        upload_result[
                            "key"
                        ],

                    image_url=
                        upload_result[
                            "url"
                        ],

                    image_original_name=
                        uploaded_file.name,

                    image_content_type=
                        (
                            getattr(
                                uploaded_file,
                                "content_type",
                                "",
                            )
                            or
                            ""
                        ),

                    caption=
                        "",

                    sort_order=
                        current_count
                        +
                        index,

                    is_active=
                        True,
                )
            )

            created_images.append(
                image
            )

        # ====================================================
        # RESPONSE
        # ====================================================

        serializer = (
            PartnerRestaurantImageSerializer(

                created_images,

                many=True,

                context={
                    "request":
                        request,
                },
            )
        )

        return Response(
            serializer.data,
            status=
                status.HTTP_201_CREATED,
        )
# ============================================================
# DELETE GALLERY PHOTO
# ============================================================

class PartnerRestaurantPhotoDeleteView(
    APIView
):

    permission_classes = [
        permissions.IsAuthenticated,
    ]


        # --------------------------------------------------------
    # UPDATE GALLERY PHOTO DETAILS
    # --------------------------------------------------------

    def patch(self, request, restaurant_id, image_id):

        if not ensure_partner(request.user):
            return partner_required_response()

        image = get_object_or_404(
            RestaurantImage,
            id=image_id,
            restaurant_id=restaurant_id,
            restaurant__owner=request.user,
            is_active=True,
        )

        serializer = PartnerRestaurantImageSerializer(
            image,
            data=request.data,
            partial=True,
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data, status=status.HTTP_200_OK)
    
    def delete(
        self,
        request,
        restaurant_id,
        image_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        image = get_object_or_404(

            RestaurantImage,

            id=
                image_id,

            restaurant_id=
                restaurant_id,

            restaurant__owner=
                request.user,
        )


        image.delete()


        return Response(
            status=
                status.HTTP_204_NO_CONTENT
        )


# ============================================================
# MENU LIST + CREATE
# ============================================================

class PartnerMenuListCreateView(APIView):

    parser_classes = [
        JSONParser,
        MultiPartParser,
        FormParser,
    ]

    # Public GET; authenticated access for other methods
    def get_permissions(self):
        if self.request.method == "GET":
            return [permissions.AllowAny()]

        return [permissions.IsAuthenticated()]

    # --------------------------------------------------------
    # GET MENU - PUBLIC ACCESS
    # --------------------------------------------------------

    def get(self, request, restaurant_id):

        restaurant = get_object_or_404(
            Restaurant.objects.filter(
                is_active=True,
                is_foodkindl_partner=True,
            ),
            id=restaurant_id,
)
        items = (
            restaurant.menu_items
            .filter(is_available=True)
            .order_by(
                "sort_order",
                "category",
                "name",
            )
        )

        serializer = PartnerMenuItemSerializer(
            items,
            many=True,
        )

        return Response(serializer.data)

    # --------------------------------------------------------
    # CREATE MENU ITEM - PARTNER ONLY
    # --------------------------------------------------------

    def post(self, request, restaurant_id):

        if not ensure_partner(request.user):
            return partner_required_response()

        restaurant = get_owned_restaurant(
            request.user,
            restaurant_id,
        )

        name = str(
            request.data.get("name", "")
        ).strip()

        if not name:
            return Response(
                {"name": ["Dish name is required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_price = request.data.get("price")

        if raw_price in ("", None):
            return Response(
                {"price": ["Price is required."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            price = Decimal(str(raw_price))
        except (
            InvalidOperation,
            ValueError,
            TypeError,
        ):
            return Response(
                {"price": ["Enter a valid price."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = {
            "name": name,
            "description": request.data.get("description", ""),
            "category": request.data.get("category", "main_course"),
            "food_type": request.data.get("food_type", "vegetarian"),
            "price": str(price),
            "is_popular": request.data.get("is_popular", False),
            "is_available": request.data.get("is_available", True),
            "sort_order": request.data.get("sort_order", 0) or 0,
        }

        serializer = PartnerMenuItemSerializer(data=data)
        serializer.is_valid(raise_exception=True)

        item = serializer.save(restaurant=restaurant)

        output = PartnerMenuItemSerializer(item)

        return Response(
            output.data,
            status=status.HTTP_201_CREATED,
        )
# ============================================================
# MENU ITEM UPDATE / DELETE
# ============================================================

class PartnerMenuDetailView(
    APIView
):

    permission_classes = [
        permissions.IsAuthenticated,
    ]


    parser_classes = [
        JSONParser,
        FormParser,
    ]


        # --------------------------------------------------------
    # GET SINGLE MENU ITEM
    # --------------------------------------------------------

    def get(self, request, restaurant_id, menu_id):

        if not ensure_partner(request.user):
            return partner_required_response()

        item = self.get_item(
            request,
            restaurant_id,
            menu_id,
        )

        serializer = PartnerMenuItemSerializer(item)

        return Response(
            serializer.data,
            status=status.HTTP_200_OK,
        )

    def get_item(
        self,
        request,
        restaurant_id,
        menu_id,
    ):

        return get_object_or_404(

            RestaurantMenuItem,

            id=
                menu_id,

            restaurant_id=
                restaurant_id,

            restaurant__owner=
                request.user,
        )


    # --------------------------------------------------------
    # PATCH MENU
    # --------------------------------------------------------

    def patch(
        self,
        request,
        restaurant_id,
        menu_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        item = (
            self.get_item(
                request,
                restaurant_id,
                menu_id,
            )
        )


        serializer = (
            PartnerMenuItemSerializer(

                item,

                data=
                    request.data,

                partial=True,
            )
        )


        serializer.is_valid(
            raise_exception=True
        )


        serializer.save()


        return Response(
            serializer.data
        )


    # --------------------------------------------------------
    # DELETE MENU
    # --------------------------------------------------------

    def delete(
        self,
        request,
        restaurant_id,
        menu_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        item = (
            self.get_item(
                request,
                restaurant_id,
                menu_id,
            )
        )


        item.delete()


        return Response(
            status=
                status.HTTP_204_NO_CONTENT
        )


# ============================================================
# MENU ITEM PHOTO
# ============================================================

class PartnerMenuPhotoView(
    APIView
):

    permission_classes = [
        permissions.IsAuthenticated,
    ]


    parser_classes = [
        MultiPartParser,
        FormParser,
    ]


    def post(
        self,
        request,
        restaurant_id,
        menu_id,
    ):

        if not ensure_partner(
            request.user
        ):

            return (
                partner_required_response()
            )


        item = get_object_or_404(

            RestaurantMenuItem,

            id=
                menu_id,

            restaurant_id=
                restaurant_id,

            restaurant__owner=
                request.user,
        )


        uploaded_file = (
            request.FILES.get(
                "image"
            )
        )


        valid, error_message = (
            validate_uploaded_image(
                uploaded_file
            )
        )


        if not valid:

            return Response(
                {
                    "detail":
                        error_message
                },
                status=
                    status.HTTP_400_BAD_REQUEST,
            )


        try:

            upload_result = (
                upload_to_netlify(

                    uploaded_file=
                        uploaded_file,

                    category=
                        "restaurants/menu",
                )
            )


        except Exception as exc:

            print(
                "MENU PHOTO ERROR:",
                repr(exc),
            )


            return Response(
                {
                    "detail":
                        (
                            "Dish photo upload failed. "
                            f"{str(exc)}"
                        )
                },
                status=
                    status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


        item.image_blob_key = (
            upload_result[
                "key"
            ]
        )


        item.image_url = (
            upload_result[
                "url"
            ]
        )


        item.image_original_name = (
            uploaded_file.name
        )


        item.image_content_type = (
            getattr(
                uploaded_file,
                "content_type",
                "",
            )
            or
            ""
        )


        item.save(
            update_fields=[
                "image_blob_key",
                "image_url",
                "image_original_name",
                "image_content_type",
                "updated_at",
            ]
        )


        return Response(
            PartnerMenuItemSerializer(
                item
            ).data,
            status=
                status.HTTP_200_OK,
        )
        
        
# ============================================================
# MEMBER VIEW — FOODKINDL PARTNER MENUS
# ============================================================
from django.db.models import Prefetch


class PublicPartnerMenusView(APIView):
    """
    Read-only API for members to view FoodKindl partner
    restaurants, location details and available menu items.
    """

    permission_classes = [
        permissions.AllowAny,
    ]

    def get(self, request):

        menu_items = (
            RestaurantMenuItem.objects
            .filter(is_available=True)
            .order_by(
                "sort_order",
                "category",
                "name",
            )
        )

        restaurants = (
            Restaurant.objects
            .filter(
                is_active=True,
                is_foodkindl_partner=True,
                menu_items__is_available=True,
            )
            .prefetch_related(
                Prefetch(
                    "menu_items",
                    queryset=menu_items,
                    to_attr="available_menu_items",
                ),
                Prefetch(
                    "images",
                    queryset=RestaurantImage.objects.filter(
                        is_active=True
                    ).order_by("sort_order", "id"),
                    to_attr="public_images",
                ),
            )
            .distinct()
            .order_by("name")
        )

        results = []

        for restaurant in restaurants:

            items = []

            for item in restaurant.available_menu_items:

                items.append({
                    "id": item.id,
                    "name": item.name,
                    "description": item.description,
                    "category": item.category,
                    "food_type": item.food_type,
                    "price": str(item.price),
                    "image_url": item.image_url,
                    "is_popular": item.is_popular,
                    "is_available": item.is_available,
                })

            if not items:
                continue

            images = [
                {
                    "id": image.id,
                    "image_url": image.image_url,
                    "caption": image.caption,
                }
                for image in restaurant.public_images
            ]

            results.append({

                # RESTAURANT INFORMATION

                "id": restaurant.id,
                "name": restaurant.name,
                "restaurant_type": restaurant.restaurant_type,
                "description": restaurant.description,
                "cuisine": restaurant.cuisine,

                # LOCATION INFORMATION

                "address": restaurant.address,
                "city": restaurant.city,
                "locality": restaurant.locality,
                "pincode": restaurant.pincode,

                # MAP COORDINATES

                "latitude": restaurant.latitude,
                "longitude": restaurant.longitude,

                # CONTACT INFORMATION

                "phone": restaurant.phone_number,
                "phone_number": restaurant.phone_number,
                "website": restaurant.website,

                # RESTAURANT PHOTOS

                "image_url": restaurant.image_url,
                "photo_url": restaurant.image_url,
                "images": images,

                # OPENING HOURS

                "opening_time": restaurant.opening_time,
                "closing_time": restaurant.closing_time,

                # PRICE AND RATING

                "rating": restaurant.rating,
                "price_range": restaurant.price_range,
                "average_cost_for_two":
                    restaurant.average_cost_for_two,

                # FOOD PREFERENCES

                "serves_vegetarian":
                    restaurant.serves_vegetarian,

                "serves_non_vegetarian":
                    restaurant.serves_non_vegetarian,

                # FACILITIES

                "has_parking": restaurant.has_parking,
                "has_wifi": restaurant.has_wifi,
                "accepts_cards": restaurant.accepts_cards,
                "family_friendly": restaurant.family_friendly,
                "outdoor_seating": restaurant.outdoor_seating,
                "wheelchair_accessible":
                    restaurant.wheelchair_accessible,

                # FOODKINDL PARTNER AND BOOKING

                "is_foodkindl_partner":
                    restaurant.is_foodkindl_partner,

                "accepts_foodkindl_booking":
                    restaurant.accepts_foodkindl_booking,

                "allows_walk_ins":
                    restaurant.allows_walk_ins,

                "is_active": restaurant.is_active,

                # RESTAURANT MENU

                "menu_items": items,
            })

        return Response({
            "count": len(results),
            "results": results,
        })


from django.db.models import Q
from rest_framework import generics, permissions

from .models import Restaurant
from .restaurant_serializers import RestaurantPartnerSerializer


class DiscoverPartnerRestaurantsView(generics.ListAPIView):
    serializer_class = RestaurantPartnerSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        queryset = (
            Restaurant.objects.filter(
                is_foodkindl_partner=True,
                is_active=True,
            )
            .prefetch_related("images")
            .order_by("-created_at")
        )

        search = self.request.query_params.get("search", "").strip()
        locality = self.request.query_params.get("locality", "").strip()
        city = self.request.query_params.get("city", "").strip()
        pincode = self.request.query_params.get("pincode", "").strip()

        # Exact PIN-code filtering
        if pincode:
            queryset = queryset.filter(pincode=pincode)

        # Locality filtering
        if locality:
            queryset = queryset.filter(
                locality__icontains=locality
            )

        # City filtering
        if city:
            queryset = queryset.filter(
                city__icontains=city
            )

        # Restaurant name search
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(locality__icontains=search)
                | Q(city__icontains=search)
                | Q(pincode__icontains=search)
            )

        return queryset.distinct()
