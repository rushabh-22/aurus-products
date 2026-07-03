from django.contrib.auth import get_user_model
from rest_framework import serializers


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(max_length=255)
    password = serializers.CharField(max_length=255)
    workspace_id = serializers.UUIDField(required=False)


class GoogleLoginSerializer(serializers.Serializer):
    credential = serializers.CharField()
    product_slug = serializers.SlugField(required=False, allow_blank=True, default="provenza")
    workspace_id = serializers.UUIDField(required=False)
    workspace_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    display_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    legal_name = serializers.CharField(max_length=200, required=False, allow_blank=True)
    company_type = serializers.CharField(max_length=100, required=False, allow_blank=True, default="healthcare provider")
    agreement_accepted = serializers.BooleanField(required=False, default=True)
    training_acknowledged = serializers.BooleanField(required=False, default=True)
    purpose_acknowledged = serializers.BooleanField(required=False, default=True)


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(max_length=255)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    workspace_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    workspace_slug = serializers.SlugField(required=False, allow_blank=True)
    product_slug = serializers.SlugField(required=False, allow_blank=True, default="loan")
    role_name = serializers.CharField(required=False, allow_blank=True, default="client_admin")

    def validate_email(self, value):
        if get_user_model().objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("A user with that email already exists.")
        return value


class ContextSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    product_slug = serializers.SlugField()
    access_mode = serializers.ChoiceField(choices=("live", "demo"))
    role_name = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    save_as_default = serializers.BooleanField(required=False, default=False)


class PreferenceSerializer(ContextSerializer):
    save_as_default = serializers.BooleanField(required=False, default=True)


class ProductLandingPreferenceSerializer(serializers.Serializer):
    workspace_id = serializers.UUIDField()
    product_slug = serializers.SlugField()
    access_mode = serializers.ChoiceField(choices=("live", "demo"), required=False, default="live")
    preferred_landing_menu_id = serializers.IntegerField(required=False, allow_null=True)
