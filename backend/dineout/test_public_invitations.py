"""Run from backend/: python manage.py test dineout.test_public_invitations"""
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIRequestFactory, force_authenticate

from .models import DineOut, DineOutResponse
from .views import DineOutViewSet


class PublicDineOutInvitationTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.host = self.member("dine-host")
        self.guest = self.member("dine-guest")
        self.other = self.member("dine-other")
        self.blocked = self.member("dine-blocked")
        self.disabled = self.member("dine-disabled", enabled=False)
        self.host.profile.blocked_users.add(self.blocked)

    def member(self, name, enabled=True):
        user = get_user_model().objects.create_user(
            username=name, email=name + "@example.com"
        )
        profile_model = user._meta.get_field("profile").related_model
        profile, _ = profile_model.objects.get_or_create(user=user)
        profile.account_type = "member"
        profile.member_profile_enabled = enabled
        profile.save(update_fields=["account_type", "member_profile_enabled"])
        # Refresh any cached profile relation populated by a post-save signal.
        user.refresh_from_db()
        return user

    def event(self, visibility=DineOut.Visibility.PUBLIC, **overrides):
        data = {
            "host": self.host,
            "title": "Pizza and conversations",
            "restaurant_name": "Test Cafe",
            "latitude": "13.0000000",
            "longitude": "77.0000000",
            "starts_at": timezone.now() + timedelta(days=1),
            "maximum_guests": 2,
            "visibility": visibility,
            "status": DineOut.Status.PUBLISHED,
        }
        data.update(overrides)
        event = DineOut.objects.create(**data)
        if visibility == DineOut.Visibility.INVITED_ONLY:
            event.invited_members.add(self.guest)
            DineOutResponse.objects.create(dine_out=event, guest=self.guest)
        return event

    def request(self, member, action, event=None, method="get"):
        prefix = "/api/dineout/dine-outs/"
        path = prefix + (str(event.pk) + "/" if event else "") + action + "/"
        req = getattr(self.factory, method)(path, {}, format="json")
        force_authenticate(req, user=member)
        view = DineOutViewSet.as_view({method: action})
        return view(req, **({"pk": event.pk} if event else {}))

    def inbox(self, member):
        response = self.request(member, "invitations")
        self.assertEqual(response.status_code, 200)
        data = response.data
        rows = data["results"] if isinstance(data, dict) else data
        return {row["id"]: row for row in rows}

    def test_public_and_private_visibility(self):
        public = self.event()
        private = self.event(DineOut.Visibility.INVITED_ONLY)
        self.assertEqual(set(self.inbox(self.guest)), {public.pk, private.pk})
        self.assertEqual(set(self.inbox(self.other)), {public.pk})
        self.assertEqual(self.inbox(self.guest)[public.pk]["my_response_status"], "pending")
        self.assertEqual(self.inbox(self.host), {})
        self.assertEqual(self.inbox(self.blocked), {})
        self.assertEqual(self.inbox(self.disabled), {})
        self.assertFalse(public.responses.exists())

    @patch("dineout.views.record_feature_experience")
    def test_accept_and_decline_public(self, record_experience):
        public = self.event()
        response = self.request(self.guest, "accept", public, "post")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(public.responses.get(guest=self.guest).status, "accepted")
        self.assertNotIn(public.pk, self.inbox(self.guest))
        self.assertIn(public.pk, self.inbox(self.other))
        response = self.request(self.other, "decline", public, "post")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(public.responses.get(guest=self.other).status, "declined")
        self.assertNotIn(public.pk, self.inbox(self.other))

    @patch("dineout.views.record_feature_experience")
    def test_full_and_expired_events(self, record_experience):
        public = self.event(maximum_guests=1)
        expired = self.event(starts_at=timezone.now() - timedelta(days=1))
        cancelled = self.event(status=DineOut.Status.CANCELLED)
        self.assertEqual(set(self.inbox(self.other)), {public.pk})
        self.assertEqual(self.request(self.guest, "accept", public, "post").status_code, 200)
        self.assertNotIn(public.pk, self.inbox(self.other))
        self.assertEqual(self.request(self.other, "accept", public, "post").status_code, 409)
        self.assertEqual(self.request(self.other, "join", expired, "post").status_code, 400)
        self.assertNotIn(cancelled.pk, self.inbox(self.other))

    @patch("dineout.views.record_feature_experience")
    def test_private_access_is_not_bypassed(self, record_experience):
        private = self.event(DineOut.Visibility.INVITED_ONLY)
        self.assertEqual(self.request(self.other, "accept", private, "post").status_code, 404)
        self.assertEqual(self.request(self.guest, "accept", private, "post").status_code, 200)
        self.assertEqual(private.responses.get(guest=self.guest).status, "accepted")
