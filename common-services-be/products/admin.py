from django.contrib import admin

from .models import (
    Product,
    ProductRecord,
    UserProductPreference,
    UserProductRoleAssignment,
    UserWorkspacePreference,
    WorkspaceProduct,
)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "slug",
        "status",
        "sort_order",
        "is_demo_enabled",
        "default_landing_route",
        "demo_landing_route",
        "updated_at",
    )
    list_filter = ("status", "is_demo_enabled")
    search_fields = ("name", "slug")
    ordering = ("sort_order", "name")
    readonly_fields = ("created_at", "updated_at")


@admin.register(WorkspaceProduct)
class WorkspaceProductAdmin(admin.ModelAdmin):
    list_display = ("workspace", "product", "is_enabled", "created_by", "updated_at")
    list_filter = ("is_enabled", "product", "workspace")
    search_fields = ("workspace__name", "product__name", "product__slug")
    list_select_related = ("workspace", "product", "created_by")
    readonly_fields = ("created_at", "updated_at")


@admin.register(UserProductRoleAssignment)
class UserProductRoleAssignmentAdmin(admin.ModelAdmin):
    list_display = ("user", "workspace", "product", "role", "is_active", "updated_at")
    list_filter = ("is_active", "product", "role", "workspace")
    search_fields = ("user__email", "workspace__name", "product__name", "role__name")
    list_select_related = ("user", "workspace", "product", "role")
    readonly_fields = ("created_at", "updated_at")


@admin.register(UserWorkspacePreference)
class UserWorkspacePreferenceAdmin(admin.ModelAdmin):
    list_display = ("user", "workspace", "product", "access_mode", "role", "updated_at")
    list_filter = ("access_mode", "product", "workspace")
    search_fields = ("user__email", "workspace__name", "product__name", "role__name")
    list_select_related = ("user", "workspace", "product", "role")
    readonly_fields = ("updated_at",)


@admin.register(UserProductPreference)
class UserProductPreferenceAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "workspace",
        "product",
        "access_mode",
        "preferred_landing_menu",
        "updated_at",
    )
    list_filter = ("access_mode", "product", "workspace")
    search_fields = ("user__email", "workspace__name", "product__name", "preferred_landing_menu__name")
    list_select_related = ("user", "workspace", "product", "preferred_landing_menu")
    readonly_fields = ("created_at", "updated_at")


@admin.register(ProductRecord)
class ProductRecordAdmin(admin.ModelAdmin):
    list_display = ("title", "product", "workspace", "status", "external_ref", "created_by", "updated_at")
    list_filter = ("product", "status", "workspace")
    search_fields = ("title", "external_ref", "workspace__name", "product__name")
    list_select_related = ("product", "workspace", "created_by")
    readonly_fields = ("created_at", "updated_at")
