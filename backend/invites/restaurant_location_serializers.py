"""Mix into either existing Restaurant ModelSerializer; unrelated APIs are unchanged."""
from django.core.exceptions import ValidationError
from rest_framework import serializers

from .restaurant_location import LOCATION_FIELDS, resolve_restaurant_location


class RestaurantLocationSaveMixin:
    def get_fields(self):
        fields = super().get_fields()
        for key in ("latitude", "longitude"):
            if key in fields:
                fields[key].read_only = True
                fields[key].required = False
        return fields

    def validate(self, attrs):
        attrs = super().validate(attrs)
        # Full restaurant details sends the location fields. A settings-only
        # PATCH does not, and can still be saved without an external request.
        self._resolved_location = None
        if self.instance is None or any(field in attrs for field in LOCATION_FIELDS):
            values = {
                field: attrs.get(field, getattr(self.instance, field, ""))
                for field in LOCATION_FIELDS
            }
            try:
                self._resolved_location = resolve_restaurant_location(**values)
            except ValidationError as exc:
                raise serializers.ValidationError({"location": exc.messages})
        return attrs

    def create(self, validated_data):
        location = getattr(self, "_resolved_location", None)
        if location is None:
            return super().create(validated_data)
        # The existing serializers contain only writable scalar Restaurant fields.
        # Related images and menu items are read-only.
        validated_data = dict(validated_data)
        validated_data.update(latitude=location["latitude"], longitude=location["longitude"])
        instance = self.Meta.model(**validated_data)
        instance.save(location_resolved=True)
        return instance

    def update(self, instance, validated_data):
        location = getattr(self, "_resolved_location", None)
        if location is None:
            return super().update(instance, validated_data)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.latitude = location["latitude"]
        instance.longitude = location["longitude"]
        instance.save(location_resolved=True)
        return instance
