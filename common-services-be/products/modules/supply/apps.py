from django.apps import AppConfig


class SupplyProductConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "products.modules.supply"
    label = "supply_product"
    verbose_name = "Products - Supply"
