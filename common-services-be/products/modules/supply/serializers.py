from rest_framework import serializers

from .models import SupplyWorkflow


class SupplyWorkflowSerializer(serializers.ModelSerializer):
    product_record_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = SupplyWorkflow
        fields = [
            "id",
            "workspace",
            "product_record_id",
            "title",
            "status",
            "data",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "product_record_id", "created_at", "updated_at"]
