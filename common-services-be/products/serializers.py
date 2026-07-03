from rest_framework import serializers

from .models import Product


class ProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = [
            "id",
            "slug",
            "name",
            "status",
            "sort_order",
            "is_demo_enabled",
            "default_landing_route",
            "demo_landing_route",
            "config",
        ]
