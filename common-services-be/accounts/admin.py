from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.forms import UserChangeForm, UserCreationForm
from django.contrib.auth.models import Group
from django.contrib.admin.sites import NotRegistered

from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from products.models import UserProductPreference, UserProductRoleAssignment, UserWorkspacePreference
from workspaces.models import WorkspaceMembership

from .models import CustomUser, Menu, Role, RoleMenu


admin.site.site_header = "Dokrunch Platform Admin"
admin.site.site_title = "Dokrunch Admin"
admin.site.index_title = "Platform Operations"


for model in (Group, OutstandingToken, BlacklistedToken):
    try:
        admin.site.unregister(model)
    except NotRegistered:
        pass


class CustomUserChangeForm(UserChangeForm):
    class Meta(UserChangeForm.Meta):
        model = CustomUser
        fields = "__all__"


class CustomUserCreationForm(UserCreationForm):
    class Meta(UserCreationForm.Meta):
        model = CustomUser
        fields = (
            "username",
            "email",
            "first_name",
            "middlename",
            "last_name",
            "phone",
            "roles",
        )

    def save(self, commit=True):
        user = super().save(commit=False)
        if commit:
            user.save()
            self.save_m2m()
        return user


class WorkspaceMembershipInline(admin.TabularInline):
    model = WorkspaceMembership
    extra = 0
    show_change_link = True
    fields = ("workspace", "membership_type", "is_active", "created_at", "updated_at")
    readonly_fields = ("created_at", "updated_at")


class UserProductRoleAssignmentInline(admin.TabularInline):
    model = UserProductRoleAssignment
    extra = 0
    show_change_link = True
    fields = ("workspace", "product", "role", "is_active", "created_at", "updated_at")
    readonly_fields = ("created_at", "updated_at")


class UserWorkspacePreferenceInline(admin.TabularInline):
    model = UserWorkspacePreference
    extra = 0
    show_change_link = True
    fields = ("workspace", "product", "access_mode", "role", "updated_at")
    readonly_fields = ("updated_at",)


class UserProductPreferenceInline(admin.TabularInline):
    model = UserProductPreference
    extra = 0
    show_change_link = True
    fields = ("workspace", "product", "access_mode", "preferred_landing_menu", "updated_at")
    readonly_fields = ("created_at", "updated_at")


@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    form = CustomUserChangeForm
    add_form = CustomUserCreationForm
    list_display = (
        "email",
        "username",
        "display_full_name",
        "display_roles",
        "is_staff",
        "is_active",
        "created_at",
    )
    list_filter = ("is_staff", "is_superuser", "is_active", "mfa_enabled", "roles")
    search_fields = ("email", "username", "first_name", "last_name", "phone")
    ordering = ("email",)
    filter_horizontal = ("roles",)
    readonly_fields = ("created_at", "updated_at", "password_last_reset", "last_login", "date_joined")
    inlines = [
        WorkspaceMembershipInline,
        UserProductRoleAssignmentInline,
        UserWorkspacePreferenceInline,
        UserProductPreferenceInline,
    ]
    fieldsets = (
        (None, {"fields": ("username", "password")}),
        (
            "Personal Info",
            {
                "fields": (
                    "first_name",
                    "middlename",
                    "last_name",
                    "email",
                    "phone",
                    "referred_by",
                )
            },
        ),
        (
            "Platform Access",
            {
                "fields": (
                    "roles",
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "mfa_enabled",
                )
            },
        ),
        (
            "Important Dates",
            {"fields": ("created_at", "updated_at", "password_last_reset", "last_login", "date_joined")},
        ),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": (
                    "username",
                    "email",
                    "first_name",
                    "middlename",
                    "last_name",
                    "phone",
                    "password1",
                    "password2",
                    "is_staff",
                    "is_superuser",
                    "roles",
                ),
            },
        ),
    )

    @admin.display(description="Full name")
    def display_full_name(self, obj):
        return obj.full_name() or obj.email

    @admin.display(description="Roles")
    def display_roles(self, obj):
        return ", ".join(obj.roles.values_list("name", flat=True)) or "-"


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ("name", "product", "code", "priority", "is_seed", "assignment_count")
    list_filter = ("product", "is_seed")
    search_fields = ("name", "code", "product__name")
    ordering = ("product__sort_order", "priority", "name")

    @admin.display(description="Users")
    def user_count(self, obj):
        return obj.users.count()

    @admin.display(description="Product assignments")
    def assignment_count(self, obj):
        return obj.product_assignments.count()

    @admin.display(description="Default preferences")
    def preference_count(self, obj):
        return obj.workspace_preferences.count()


@admin.register(Menu)
class MenuAdmin(admin.ModelAdmin):
    list_display = ("name", "product", "code", "url", "category", "order", "is_active")
    list_filter = ("product", "category", "is_active")
    search_fields = ("name", "code", "url", "product__name")
    ordering = ("product__sort_order", "category", "order", "name")


@admin.register(RoleMenu)
class RoleMenuAdmin(admin.ModelAdmin):
    list_display = ("role", "menu", "is_default_landing")
    list_filter = ("role__product", "is_default_landing")
    search_fields = ("role__name", "menu__name", "menu__code")
    list_select_related = ("role", "menu")
