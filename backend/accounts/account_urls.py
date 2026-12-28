from django.urls import path

from .views import (
    DeactivateAccountView,
    RequestAccountDeletionView,
    CancelAccountDeletionView,
)

urlpatterns = [
    path(
        "deactivate/",
        DeactivateAccountView.as_view(),
        name="account-deactivate",
    ),
    path(
        "delete/request/",
        RequestAccountDeletionView.as_view(),
        name="account-delete-request",
    ),
    path(
        "delete/cancel/",
        CancelAccountDeletionView.as_view(),
        name="account-delete-cancel",
    ),
]