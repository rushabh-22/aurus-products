from django.urls import path

from .views import supply_workflow_collection, supply_workflow_detail


urlpatterns = [
    path("", supply_workflow_collection, name="supply-workflow-collection"),
    path("<uuid:workflow_id>/", supply_workflow_detail, name="supply-workflow-detail"),
]
