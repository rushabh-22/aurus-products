from django.urls import path

from .views import nexus_reconciliation_collection, nexus_workflow_collection, nexus_workflow_detail


urlpatterns = [
    path("", nexus_workflow_collection, name="nexus-workflow-collection"),
    path("reconciliation/", nexus_reconciliation_collection, name="nexus-reconciliation-collection"),
    path("<uuid:workflow_id>/", nexus_workflow_detail, name="nexus-workflow-detail"),
]
