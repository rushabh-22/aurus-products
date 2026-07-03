from copy import deepcopy

from django.db.models import Q

from accounts.models import Menu, Role, RoleMenu
from products.models import Product


PLATFORM_PRODUCT_CATALOG = {
    "loan": {
        "roles": (
            {"code": "client-admin", "name": "client_admin", "priority": 10},
            {"code": "loan-officer", "name": "loan_officer", "priority": 20},
            {"code": "underwriter", "name": "underwriter", "priority": 30},
            {"code": "processor", "name": "processor", "priority": 40},
            {"code": "closer", "name": "closer", "priority": 50},
            {"code": "compliance-officer", "name": "compliance_officer", "priority": 60},
            {"code": "loan-assistant", "name": "loan_assistant", "priority": 70},
            {"code": "appraiser", "name": "appraiser", "priority": 80},
            {"code": "loan-applicant", "name": "loan_applicant", "priority": 90},
        ),
        "menus": (
            {
                "code": "loan-dashboard",
                "name": "Loan Dashboard",
                "url": "/dashboard",
                "order": 1,
                "category": "Loan",
                "icon": "layout-dashboard",
            },
            {
                "code": "loan-share-invites",
                "name": "Share Invites",
                "url": "/share-invites",
                "order": 2,
                "category": "Loan",
                "icon": "share",
            },
            {
                "code": "loan-underwriter",
                "name": "Underwriter",
                "url": "/underwriter",
                "order": 3,
                "category": "Loan",
                "icon": "shield-check",
            },
            {
                "code": "loan-processor",
                "name": "Processor Queue",
                "url": "/processor",
                "order": 4,
                "category": "Loan",
                "icon": "list-checks",
            },
            {
                "code": "loan-documents",
                "name": "Document Vault",
                "url": "/document-vault",
                "order": 5,
                "category": "Loan",
                "icon": "folder-open",
            },
            {
                "code": "loan-pricing",
                "name": "Loan Pricing",
                "url": "/subscription",
                "order": 6,
                "category": "Loan",
                "icon": "badge-dollar-sign",
            },
            {
                "code": "loan-team",
                "name": "Team & Roles",
                "url": "/client-admin",
                "order": 7,
                "category": "Loan",
                "icon": "users",
            },
            {
                "code": "loan-applicant",
                "name": "Loan Application",
                "url": "/1003-form",
                "order": 8,
                "category": "Loan",
                "icon": "user-round",
            },
        ),
        "role_menus": {
            "client-admin": (
                ("loan-dashboard", True),
                ("loan-share-invites", False),
                ("loan-documents", False),
                ("loan-pricing", False),
                ("loan-team", False),
            ),
            "loan-officer": (
                ("loan-dashboard", True),
                ("loan-share-invites", False),
                ("loan-documents", False),
                ("loan-pricing", False),
            ),
            "underwriter": (
                ("loan-underwriter", True),
                ("loan-documents", False),
                ("loan-pricing", False),
            ),
            "processor": (
                ("loan-processor", True),
                ("loan-documents", False),
            ),
            "closer": (
                ("loan-dashboard", True),
                ("loan-documents", False),
            ),
            "compliance-officer": (
                ("loan-dashboard", True),
                ("loan-documents", False),
                ("loan-pricing", False),
            ),
            "loan-assistant": (
                ("loan-dashboard", True),
                ("loan-documents", False),
            ),
            "appraiser": (
                ("loan-dashboard", True),
                ("loan-documents", False),
            ),
            "loan-applicant": (
                ("loan-applicant", True),
                ("loan-documents", False),
            ),
        },
        "demo_menus": (
            {
                "id": "demo-loan-home",
                "name": "Loan Demo Home",
                "url": "/products/loan/demo",
                "parent": None,
                "order": 1,
                "category": "Demo",
                "icon": "play-circle",
            },
            {
                "id": "demo-loan-sample",
                "name": "Sample Loan File",
                "url": "/products/loan/demo/sample-file",
                "parent": None,
                "order": 2,
                "category": "Demo",
                "icon": "folder-open",
            },
            {
                "id": "demo-loan-pricing",
                "name": "Loan Pricing",
                "url": "/products/loan/demo/pricing",
                "parent": None,
                "order": 3,
                "category": "Demo",
                "icon": "badge-dollar-sign",
            },
        ),
    },
    "nexus": {
        "roles": (
            {"code": "nexus-admin", "name": "nexus_admin", "priority": 10},
            {"code": "ap-manager", "name": "ap_manager", "priority": 20},
            {"code": "ap-clerk", "name": "ap_clerk", "priority": 30},
            {"code": "nexus-viewer", "name": "nexus_viewer", "priority": 40},
        ),
        "menus": (
            {
                "code": "nexus-dashboard",
                "name": "Nexus Dashboard",
                "url": "/products/nexus",
                "order": 1,
                "category": "Nexus",
                "icon": "layout-dashboard",
            },
            {
                "code": "nexus-vendors",
                "name": "Vendors",
                "url": "/products/nexus/vendors",
                "order": 2,
                "category": "Nexus",
                "icon": "building-2",
            },
            {
                "code": "nexus-payables",
                "name": "Payables",
                "url": "/products/nexus/payables",
                "order": 3,
                "category": "Nexus",
                "icon": "receipt-text",
            },
            {
                "code": "nexus-approvals",
                "name": "Approvals",
                "url": "/products/nexus/approvals",
                "order": 4,
                "category": "Nexus",
                "icon": "badge-check",
            },
            {
                "code": "nexus-documents",
                "name": "Documents",
                "url": "/products/nexus/documents",
                "order": 5,
                "category": "Nexus",
                "icon": "folder-open",
            },
            {
                "code": "nexus-team",
                "name": "Team & Roles",
                "url": "/products/nexus/team",
                "order": 6,
                "category": "Nexus",
                "icon": "users",
            },
            {
                "code": "nexus-settings",
                "name": "Nexus Settings",
                "url": "/products/nexus/settings",
                "order": 7,
                "category": "Nexus",
                "icon": "cog",
            },
        ),
        "role_menus": {
            "nexus-admin": (
                ("nexus-dashboard", True),
                ("nexus-vendors", False),
                ("nexus-payables", False),
                ("nexus-approvals", False),
                ("nexus-documents", False),
                ("nexus-team", False),
                ("nexus-settings", False),
            ),
            "ap-manager": (
                ("nexus-approvals", True),
                ("nexus-payables", False),
                ("nexus-vendors", False),
                ("nexus-documents", False),
            ),
            "ap-clerk": (
                ("nexus-payables", True),
                ("nexus-documents", False),
            ),
            "nexus-viewer": (
                ("nexus-dashboard", True),
                ("nexus-documents", False),
            ),
        },
        "demo_menus": (
            {
                "id": "demo-nexus-home",
                "name": "Nexus Demo Home",
                "url": "/products/nexus/demo",
                "parent": None,
                "order": 1,
                "category": "Demo",
                "icon": "play-circle",
            },
            {
                "id": "demo-nexus-vendors",
                "name": "Vendor Showcase",
                "url": "/products/nexus/demo/vendors",
                "parent": None,
                "order": 2,
                "category": "Demo",
                "icon": "building-2",
            },
            {
                "id": "demo-nexus-payables",
                "name": "Payables Snapshot",
                "url": "/products/nexus/demo/payables",
                "parent": None,
                "order": 3,
                "category": "Demo",
                "icon": "receipt-text",
            },
        ),
    },
    "provenza": {
        "roles": (
            {"code": "client-admin", "name": "client_admin", "priority": 10},
            {"code": "po-manager", "name": "po_manager", "priority": 20},
            {"code": "po-approver", "name": "po_approver", "priority": 30},
            {"code": "po-clerk", "name": "po_clerk", "priority": 40},
            {"code": "provenza-viewer", "name": "provenza_viewer", "priority": 50},
        ),
        "menus": (
            {
                "code": "provenza-dashboard",
                "name": "Provenza Dashboard",
                "url": "/products/provenza",
                "order": 1,
                "category": "Provenza",
                "icon": "layout-dashboard",
            },
            {
                "code": "provenza-workflows",
                "name": "PO Workflows",
                "url": "/products/provenza/workflows",
                "order": 2,
                "category": "Provenza",
                "icon": "workflow",
            },
            {
                "code": "provenza-documents",
                "name": "Documents",
                "url": "/products/provenza/documents",
                "order": 3,
                "category": "Provenza",
                "icon": "folder-open",
            },
            {
                "code": "provenza-approvals",
                "name": "Approvals",
                "url": "/products/provenza/approvals",
                "order": 4,
                "category": "Provenza",
                "icon": "badge-check",
            },
            {
                "code": "provenza-team",
                "name": "Team & Roles",
                "url": "/products/provenza/team",
                "order": 5,
                "category": "Provenza",
                "icon": "users",
            },
        ),
        "role_menus": {
            "client-admin": (
                ("provenza-dashboard", True),
                ("provenza-workflows", False),
                ("provenza-documents", False),
                ("provenza-approvals", False),
                ("provenza-team", False),
            ),
            "po-manager": (
                ("provenza-dashboard", True),
                ("provenza-workflows", False),
                ("provenza-documents", False),
                ("provenza-approvals", False),
            ),
            "po-approver": (
                ("provenza-approvals", True),
                ("provenza-documents", False),
            ),
            "po-clerk": (
                ("provenza-workflows", True),
                ("provenza-documents", False),
            ),
            "provenza-viewer": (
                ("provenza-dashboard", True),
                ("provenza-documents", False),
            ),
        },
        "demo_menus": (
            {
                "id": "demo-provenza-home",
                "name": "Provenza Demo Home",
                "url": "/products/provenza/demo",
                "parent": None,
                "order": 1,
                "category": "Demo",
                "icon": "play-circle",
            },
            {
                "id": "demo-provenza-workflows",
                "name": "PO Workflow Demo",
                "url": "/products/provenza/demo/workflows",
                "parent": None,
                "order": 2,
                "category": "Demo",
                "icon": "workflow",
            },
        ),
    },
}

PLATFORM_ROLE_SEEDS = {
    product_slug: tuple(deepcopy(catalog["roles"]))
    for product_slug, catalog in PLATFORM_PRODUCT_CATALOG.items()
}

PLATFORM_MENU_SEEDS = {
    product_slug: tuple(deepcopy(catalog["menus"]))
    for product_slug, catalog in PLATFORM_PRODUCT_CATALOG.items()
}

PLATFORM_ROLE_MENU_SEEDS = {
    product_slug: {
        role_code: tuple(menu_entries)
        for role_code, menu_entries in catalog["role_menus"].items()
    }
    for product_slug, catalog in PLATFORM_PRODUCT_CATALOG.items()
}

DEMO_MENU_SEEDS = {
    product_slug: tuple(deepcopy(catalog["demo_menus"]))
    for product_slug, catalog in PLATFORM_PRODUCT_CATALOG.items()
}


def get_platform_catalog(product_slug=None):
    if product_slug:
        return deepcopy(PLATFORM_PRODUCT_CATALOG.get(product_slug, {}))
    return deepcopy(PLATFORM_PRODUCT_CATALOG)


def get_product_catalog_entry(product_slug):
    return PLATFORM_PRODUCT_CATALOG.get(product_slug, {})


def get_catalog_roles(product_slug):
    return tuple(deepcopy(get_product_catalog_entry(product_slug).get("roles", ())))


def get_catalog_menus(product_slug):
    return tuple(deepcopy(get_product_catalog_entry(product_slug).get("menus", ())))


def get_catalog_role_menus(product_slug):
    role_menus = get_product_catalog_entry(product_slug).get("role_menus", {})
    return {
        role_code: tuple(menu_entries)
        for role_code, menu_entries in role_menus.items()
    }


def get_demo_menu_seeds(product):
    if product is None:
        return ()
    catalog = get_product_catalog_entry(product.slug)
    if catalog:
        return tuple(deepcopy(catalog.get("demo_menus", ())))
    return (
        {
            "id": f"demo-{product.slug}-home",
            "name": f"{product.name} Demo",
            "url": product.demo_landing_route,
            "parent": None,
            "order": 1,
            "category": "Demo",
            "icon": "play-circle",
        },
    )


def serialize_menu_item(menu):
    return {
        "id": menu.id,
        "code": menu.code,
        "name": menu.name,
        "url": menu.url,
        "parent": menu.parent_id,
        "order": menu.order,
        "category": menu.category,
        "icon": menu.icon,
    }


def get_primary_role(roles):
    ordered_roles = sorted(
        roles,
        key=lambda role: (role.priority, role.name.lower(), role.pk),
    )
    return ordered_roles[0] if ordered_roles else None


def get_default_product_admin_role(product):
    if product is None:
        return None

    product_admin_name = f"{product.slug}_admin"
    product_admin_code = f"{product.slug}-admin"
    admin_role = (
        Role.objects.filter(product=product)
        .filter(
            Q(name="client_admin")
            | Q(code="client-admin")
            | Q(name=product_admin_name)
            | Q(code=product_admin_code)
            | Q(name__iendswith="_admin")
            | Q(code__iendswith="-admin")
        )
        .order_by("priority", "name")
        .first()
    )
    if admin_role is not None:
        return admin_role

    return Role.objects.filter(product=product).order_by("priority", "name").first()


def get_live_menu_items(roles):
    role_ids = [role.id for role in roles if role is not None]
    if not role_ids:
        return []

    queryset = (
        Menu.objects.filter(role_menus__role_id__in=role_ids, is_active=True)
        .select_related("parent")
        .order_by("category", "order", "name")
        .distinct()
    )
    return [serialize_menu_item(menu) for menu in queryset]


def get_default_menu_for_roles(roles):
    role_ids = [role.id for role in roles if role is not None]
    if not role_ids:
        return None

    return (
        RoleMenu.objects.filter(
            role_id__in=role_ids,
            is_default_landing=True,
            menu__is_active=True,
        )
        .select_related("role", "menu")
        .order_by("role__priority", "menu__order", "menu__name")
        .first()
    )


def get_demo_menu_items(product):
    return [dict(item) for item in get_demo_menu_seeds(product)]


def get_menu_items_for_context(product, access_mode, *, roles=None):
    if access_mode == "live":
        return get_live_menu_items(roles or [])
    return get_demo_menu_items(product)


def ensure_platform_menus():
    role_map = {}
    menu_map = {}
    product_slugs = list(PLATFORM_PRODUCT_CATALOG.keys())
    products = {
        product.slug: product
        for product in Product.objects.filter(slug__in=product_slugs)
    }
    products_with_role_menus = {
        product_slug: RoleMenu.objects.filter(
            role__product=product,
            menu__product=product,
        ).exists()
        for product_slug, product in products.items()
    }

    for product_slug in product_slugs:
        product = products.get(product_slug)
        if product is None:
            continue

        for seed in get_catalog_roles(product_slug):
            role, created = Role.objects.get_or_create(
                product=product,
                code=seed["code"],
                defaults={
                    "name": seed["name"],
                    "priority": seed["priority"],
                    "is_seed": True,
                },
            )
            if not created:
                role_updates = []
                for field in ("name", "priority"):
                    if getattr(role, field) != seed[field]:
                        setattr(role, field, seed[field])
                        role_updates.append(field)
                if not role.is_seed:
                    role.is_seed = True
                    role_updates.append("is_seed")
                if role_updates:
                    role.save(update_fields=role_updates)
            role_map[(product_slug, seed["code"])] = role

        for seed in get_catalog_menus(product_slug):
            menu, created = Menu.objects.get_or_create(
                product=product,
                code=seed["code"],
                defaults={
                    "name": seed["name"],
                    "url": seed["url"],
                    "order": seed["order"],
                    "category": seed["category"],
                    "icon": seed["icon"],
                    "is_active": True,
                    "parent": None,
                },
            )
            if not created:
                menu_updates = []
                for field in ("name", "url", "order", "category", "icon"):
                    if getattr(menu, field) != seed[field]:
                        setattr(menu, field, seed[field])
                        menu_updates.append(field)
                if not menu.is_active:
                    menu.is_active = True
                    menu_updates.append("is_active")
                if menu.parent_id is not None:
                    menu.parent = None
                    menu_updates.append("parent")
                if menu_updates:
                    menu.save(update_fields=menu_updates)
            menu_map[(product_slug, seed["code"])] = menu

    role_menu_rows = []
    for product_slug in product_slugs:
        if products_with_role_menus.get(product_slug):
            continue

        for role_code, menu_entries in get_catalog_role_menus(product_slug).items():
            role = role_map.get((product_slug, role_code))
            if role is None:
                continue

            for menu_code, is_default in menu_entries:
                menu = menu_map.get((product_slug, menu_code))
                if menu is None:
                    continue
                role_menu, _ = RoleMenu.objects.get_or_create(
                    role=role,
                    menu=menu,
                    defaults={"is_default_landing": is_default},
                )
                role_menu_rows.append(role_menu)

    return role_menu_rows
