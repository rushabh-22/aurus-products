from django.urls import path

from .views import (
    list_workspaces,
    workspace_detail,
    workspace_invite_accept,
    workspace_invite_detail,
    workspace_invite_resolve,
    workspace_member_catalog_view,
    workspace_member_collection,
    workspace_member_detail,
)


urlpatterns = [
    path("", list_workspaces, name="workspace-list"),
    path("invites/resolve/", workspace_invite_resolve, name="workspace-invite-resolve"),
    path("invites/<uuid:token>/", workspace_invite_detail, name="workspace-invite-detail"),
    path("invites/<uuid:token>/accept/", workspace_invite_accept, name="workspace-invite-accept"),
    path("<uuid:workspace_id>/", workspace_detail, name="workspace-detail"),
    path("<uuid:workspace_id>/members/", workspace_member_collection, name="workspace-member-collection"),
    path("<uuid:workspace_id>/members/catalog/", workspace_member_catalog_view, name="workspace-member-catalog"),
    path("<uuid:workspace_id>/members/<int:user_id>/", workspace_member_detail, name="workspace-member-detail"),
]
