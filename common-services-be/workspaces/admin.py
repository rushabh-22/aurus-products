from django.contrib import admin

from products.models import WorkspaceProduct

from .models import Workspace, WorkspaceInvite, WorkspaceMembership


class WorkspaceMembershipInline(admin.TabularInline):
    model = WorkspaceMembership
    extra = 0
    show_change_link = True
    fields = ("user", "membership_type", "is_active", "created_at", "updated_at")
    readonly_fields = ("created_at", "updated_at")


class WorkspaceProductInline(admin.TabularInline):
    model = WorkspaceProduct
    extra = 0
    show_change_link = True
    fields = ("product", "is_enabled", "created_by", "created_at", "updated_at")
    readonly_fields = ("created_at", "updated_at")


class WorkspaceInviteInline(admin.TabularInline):
    model = WorkspaceInvite
    extra = 0
    show_change_link = True
    fields = (
        "email",
        "membership_type",
        "status",
        "token",
        "invited_by",
        "expires_at",
        "accepted_at",
        "created_at",
        "updated_at",
    )
    readonly_fields = ("token", "created_at", "updated_at", "accepted_at")


@admin.register(Workspace)
class WorkspaceAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "slug",
        "status",
        "created_by",
        "membership_total",
        "enabled_product_total",
        "updated_at",
    )
    list_filter = ("status",)
    search_fields = ("name", "slug", "created_by__email")
    ordering = ("name",)
    readonly_fields = ("created_at", "updated_at")
    inlines = [WorkspaceMembershipInline, WorkspaceProductInline, WorkspaceInviteInline]

    @admin.display(description="Members")
    def membership_total(self, obj):
        return obj.memberships.count()

    @admin.display(description="Enabled products")
    def enabled_product_total(self, obj):
        return obj.workspace_products.filter(is_enabled=True).count()


@admin.register(WorkspaceMembership)
class WorkspaceMembershipAdmin(admin.ModelAdmin):
    list_display = ("workspace", "user", "membership_type", "is_active", "updated_at")
    list_filter = ("membership_type", "is_active", "workspace")
    search_fields = ("workspace__name", "user__email", "user__username")
    ordering = ("workspace__name", "user__email")
    list_select_related = ("workspace", "user")
    readonly_fields = ("created_at", "updated_at")


@admin.register(WorkspaceInvite)
class WorkspaceInviteAdmin(admin.ModelAdmin):
    list_display = (
        "workspace",
        "email",
        "membership_type",
        "status",
        "invited_by",
        "expires_at",
        "accepted_at",
        "updated_at",
    )
    list_filter = ("status", "membership_type", "workspace")
    search_fields = ("workspace__name", "email", "invited_by__email")
    ordering = ("-created_at",)
    list_select_related = ("workspace", "user", "invited_by")
    readonly_fields = ("token", "created_at", "updated_at", "accepted_at")
