from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from .models import Menu, LoanOfficerProfile, CustomUser

class MenuItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = Menu
        fields = ['id', 'name', 'url', 'parent', 'order', 'category', 'icon']


class LoanOfficerProfileSerializer(serializers.ModelSerializer):
    """Serializer for LoanOfficerProfile with verification status"""
    user_email = serializers.EmailField(source='user.email', read_only=True)
    user_name = serializers.SerializerMethodField(read_only=True)
    
    class Meta:
        model = LoanOfficerProfile
        fields = [
            'id',
            'user',
            'user_email',
            'user_name',
            'dre_number',
            'dre_expiry',
            'nmls_id',
            'business_address',
            'company_name',
            'referral_code',
            'verification_status',
            'verification_note',
            'verified_at',
        ]
        read_only_fields = ['id', 'referral_code', 'verified_at']
    
    def get_user_name(self, obj):
        """Return the full name of the user"""
        return obj.user.full_name()


class LoanOfficerVerificationSerializer(serializers.ModelSerializer):
    """Serializer specifically for updating verification status"""
    
    class Meta:
        model = LoanOfficerProfile
        fields = ['verification_status', 'verification_note']
    
    def validate_verification_status(self, value):
        """Validate that the status is one of the allowed choices"""
        valid_choices = [choice[0] for choice in LoanOfficerProfile.VERIFICATION_STATUS_CHOICES]
        if value not in valid_choices:
            raise serializers.ValidationError(
                f"Invalid status. Must be one of: {', '.join(valid_choices)}"
            )
        return value


class ClientUserSerializer(serializers.ModelSerializer):
    roles = serializers.SlugRelatedField(many=True, slug_field='name', read_only=True)
    full_name = serializers.SerializerMethodField(read_only=True)
    date_created = serializers.DateTimeField(source='created_at', read_only=True)

    class Meta:
        model = CustomUser
        fields = [
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'full_name',
            'phone',
            'is_active',
            'client_id',
            'roles',
            'date_created',
            'mfa_enabled',
            'password_last_reset',
            'last_login',
            'date_joined',
        ]
        read_only_fields = [
            'id', 'username', 'client_id', 'date_created',
            'mfa_enabled', 'password_last_reset', 'last_login', 'date_joined'
        ]

    def get_full_name(self, obj):
        return obj.full_name()


class SafeTokenRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        try:
            return super().validate(attrs)
        except get_user_model().DoesNotExist:
            raise AuthenticationFailed('User not found', code='user_not_found')
