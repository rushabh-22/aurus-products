from importlib import import_module

from django.conf import settings

from .models import Product


DEFAULT_PRODUCT_SEEDS = (
    {
        "slug": "loan",
        "name": "Loan",
        "status": "active",
        "sort_order": 10,
        "is_demo_enabled": True,
        "default_landing_route": "/products/loan",
        "demo_landing_route": "/products/loan/demo",
        "module_path": "products.modules.loan",
        "config": {
            "domain": "mortgage_lending",
            "source_product": "loan",
        },
    },
    {
        "slug": "nexus",
        "name": "Nexus",
        "status": "active",
        "sort_order": 20,
        "is_demo_enabled": True,
        "default_landing_route": "/products/nexus",
        "demo_landing_route": "/products/nexus/demo",
        "module_path": "products.modules.nexus",
        "config": {
            "domain": "finance_procurement",
            "source_product": "nexus",
        },
    },
    {
        "slug": "provenza",
        "name": "Provenza",
        "status": "active",
        "sort_order": 30,
        "is_demo_enabled": True,
        "default_landing_route": "/products/provenza",
        "demo_landing_route": "/products/provenza/demo",
        "module_path": "products.modules.supply",
        "config": {
            "domain": "purchase_order_workflow",
            "source_product": "provenza",
        },
    },
)


def _resolve_default_product_seeds():
    configured = getattr(settings, "COMMON_SERVICES_PRODUCT_SEEDS", None)
    if isinstance(configured, (list, tuple)):
        return configured
    return DEFAULT_PRODUCT_SEEDS


def ensure_default_products():
    created_products = []
    for seed in _resolve_default_product_seeds():
        product, _ = Product.objects.update_or_create(
            slug=seed["slug"],
            defaults=seed,
        )
        created_products.append(product)
    return created_products


def get_product_module(product_slug):
    from .services import normalize_product_slug

    product = Product.objects.get(slug=normalize_product_slug(product_slug))
    return import_module(product.resolved_module_path)


def get_document_adapter(product_slug):
    from .services import normalize_product_slug

    product = Product.objects.get(slug=normalize_product_slug(product_slug))
    module = import_module(f"{product.resolved_module_path}.document_adapter")
    return getattr(module, "apply_document_result")


def get_ingestion_record_hook(product_slug):
    from .services import normalize_product_slug

    product = Product.objects.get(slug=normalize_product_slug(product_slug))
    try:
        module = import_module(f"{product.resolved_module_path}.ingestion")
    except ModuleNotFoundError:
        return None
    return getattr(module, "ensure_ingestion_record", None)
