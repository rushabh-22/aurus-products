from django.apps import AppConfig


class LoanProductConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "products.modules.loan"
    label = "loan_product"
    verbose_name = "Products - Loan"
