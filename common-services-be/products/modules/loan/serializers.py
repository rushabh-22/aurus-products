from rest_framework import serializers

from .models import LoanApplication


class LoanApplicationSerializer(serializers.ModelSerializer):
    product_record_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = LoanApplication
        fields = [
            "id",
            "workspace",
            "product_record_id",
            "applicant",
            "created_by",
            "loan_id",
            "amount",
            "status",
            "data",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "product_record_id", "created_by", "created_at", "updated_at"]
