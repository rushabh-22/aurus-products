from rest_framework import serializers

from .models import Workspace, WorkspaceInvite, WorkspaceMembership


class WorkspaceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Workspace
        fields = [
            "id",
            "name",
            "slug",
            "status",
            "logo_url",
            "metadata",
            "created_at",
            "updated_at",
        ]


class WorkspaceMembershipSerializer(serializers.ModelSerializer):
    workspace = WorkspaceSerializer(read_only=True)

    class Meta:
        model = WorkspaceMembership
        fields = [
            "id",
            "workspace",
            "membership_type",
            "is_active",
            "created_at",
            "updated_at",
        ]


class WorkspaceMemberAssignmentInputSerializer(serializers.Serializer):
    product_slug = serializers.SlugField()
    roles = serializers.ListField(
        child=serializers.CharField(max_length=80),
        allow_empty=False,
    )


class WorkspaceMemberCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=15, required=False, allow_blank=True)
    nmls_id = serializers.CharField(max_length=15, required=False, allow_blank=True)
    business_address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    dre_number = serializers.CharField(max_length=15, required=False, allow_blank=True)
    dre_expiry = serializers.DateField(required=False, allow_null=True)
    membership_type = serializers.ChoiceField(
        choices=WorkspaceMembership.MEMBERSHIP_TYPES,
        default="member",
    )
    assignments = WorkspaceMemberAssignmentInputSerializer(many=True, required=False, default=list)
    send_invite = serializers.BooleanField(required=False, default=True)
    password = serializers.CharField(max_length=255, required=False, allow_blank=True, write_only=True)


class WorkspaceMemberUpdateSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=15, required=False, allow_blank=True)
    nmls_id = serializers.CharField(max_length=15, required=False, allow_blank=True)
    business_address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    dre_number = serializers.CharField(max_length=15, required=False, allow_blank=True)
    dre_expiry = serializers.DateField(required=False, allow_null=True)
    membership_type = serializers.ChoiceField(
        choices=WorkspaceMembership.MEMBERSHIP_TYPES,
        required=False,
    )
    is_active = serializers.BooleanField(required=False)
    assignments = WorkspaceMemberAssignmentInputSerializer(many=True, required=False)


class WorkspaceInviteAcceptSerializer(serializers.Serializer):
    email = serializers.EmailField(required=False)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    password = serializers.CharField(max_length=255, required=False, allow_blank=True, write_only=True)
    enroll_mfa = serializers.BooleanField(required=False, default=False)


class WorkspaceInviteSerializer(serializers.ModelSerializer):
    workspace = WorkspaceSerializer(read_only=True)
    invited_by_email = serializers.EmailField(source="invited_by.email", read_only=True)
    invite_token = serializers.UUIDField(source="token", read_only=True)

    class Meta:
        model = WorkspaceInvite
        fields = [
            "id",
            "workspace",
            "email",
            "first_name",
            "last_name",
            "membership_type",
            "status",
            "invite_token",
            "invited_by_email",
            "expires_at",
            "accepted_at",
            "assignment_snapshot",
            "created_at",
            "updated_at",
        ]
