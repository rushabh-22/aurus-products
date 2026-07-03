import os

import django


os.environ.setdefault("DJANGO_SETTINGS_MODULE", "dokrunch_platform.settings")
django.setup()

from django.apps import apps
from django.db import connection


CORE_INITIAL_MIGRATION = ("core", "0001_initial")
DOCUMENTS_INITIAL_MIGRATION = ("documents", "0001_initial")
DOC_SERVICE_SHADOW_TABLES = (
    "core_documenttype_category",
    "core_documenttype",
    "core_documentcategory",
    "processing_tasks",
)
CORE_REQUIRED_TABLES = DOC_SERVICE_SHADOW_TABLES + (
    "core_uploadedfile",
    "core_extracteddata",
    "core_extractionlog",
)
DOCUMENTS_BOOTSTRAP_TABLES = (
    "documents_documenttype_categories",
    "documents_documenttype",
    "documents_documentcategory",
    "documents_processingtask",
    "documents_uploadeddocument",
)
PRICING_LEGACY_FIELDS = {
    ("pricing", "Customer"): ("created_by",),
    ("pricing", "PricingPlan"): ("created_by",),
    ("pricing", "PricingSettings"): ("trial_plan", "updated_by"),
    ("pricing", "Subscription"): ("created_by",),
    ("pricing", "Invoice"): ("created_by",),
    ("pricing", "AuditLog"): ("plan", "customer", "subscription", "invoice", "user"),
}


def _get_table_names(cursor):
    return set(connection.introspection.table_names(cursor))


def _migration_applied(cursor, app_label, migration_name):
    cursor.execute(
        """
        SELECT 1
        FROM django_migrations
        WHERE app = %s AND name = %s
        LIMIT 1
        """,
        [app_label, migration_name],
    )
    return cursor.fetchone() is not None


def _get_column_names(cursor, table_name):
    return {
        column.name
        for column in connection.introspection.get_table_description(cursor, table_name)
    }


def _get_column_type(cursor, table_name, column_name):
    cursor.execute(
        """
        SELECT data_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = %s AND column_name = %s
        """,
        [table_name, column_name],
    )
    row = cursor.fetchone()
    return row[0] if row else None


def _ensure_model_field(cursor, schema_editor, model, field_name):
    table_names = _get_table_names(cursor)
    table_name = model._meta.db_table
    if table_name not in table_names:
        return False

    field = model._meta.get_field(field_name)
    if field.column in _get_column_names(cursor, table_name):
        return False

    remote_field = getattr(field, "remote_field", None)
    related_model = getattr(remote_field, "model", None)
    if related_model is not None and related_model._meta.db_table not in table_names:
        print(
            "Schema bootstrap: skipping missing column",
            f"{table_name}.{field.column}",
            f"until related table {related_model._meta.db_table} exists.",
        )
        return False

    print("Schema bootstrap: adding missing column", f"{table_name}.{field.column}")
    schema_editor.add_field(model, field)
    return True


def cleanup_partial_core_bootstrap():
    with connection.cursor() as cursor:
        table_names = _get_table_names(cursor)
        if "django_migrations" not in table_names:
            migration_is_applied = False
        else:
            migration_is_applied = _migration_applied(cursor, *CORE_INITIAL_MIGRATION)

        if migration_is_applied:
            print("Schema bootstrap: core initial migration already recorded.")
            return

        shadow_tables_present = [name for name in DOC_SERVICE_SHADOW_TABLES if name in table_names]
        missing_core_tables = [name for name in CORE_REQUIRED_TABLES if name not in table_names]

        if not shadow_tables_present or not missing_core_tables:
            print("Schema bootstrap: no partial core bootstrap cleanup needed.")
            return

        print(
            "Schema bootstrap: removing partial core tables created before Django migrations:",
            ", ".join(shadow_tables_present),
        )
        for table_name in DOC_SERVICE_SHADOW_TABLES:
            if table_name not in table_names:
                continue
            cursor.execute(f'DROP TABLE IF EXISTS "{table_name}" CASCADE')


def cleanup_partial_documents_bootstrap():
    with connection.cursor() as cursor:
        table_names = _get_table_names(cursor)
        if "django_migrations" not in table_names:
            migration_is_applied = False
        else:
            migration_is_applied = _migration_applied(cursor, *DOCUMENTS_INITIAL_MIGRATION)

        if migration_is_applied:
            print("Schema bootstrap: documents initial migration already recorded.")
            return

        existing_document_tables = [name for name in DOCUMENTS_BOOTSTRAP_TABLES if name in table_names]
        if not existing_document_tables:
            print("Schema bootstrap: no partial documents bootstrap cleanup needed.")
            return

        missing_document_tables = [name for name in DOCUMENTS_BOOTSTRAP_TABLES if name not in table_names]
        category_id_type = None
        if "documents_documentcategory" in table_names:
            category_id_type = _get_column_type(cursor, "documents_documentcategory", "id")

        document_type_id_type = None
        if "documents_documenttype" in table_names:
            document_type_id_type = _get_column_type(cursor, "documents_documenttype", "id")

        looks_like_legacy_partial_bootstrap = bool(missing_document_tables) or category_id_type != "uuid" or document_type_id_type != "uuid"
        if not looks_like_legacy_partial_bootstrap:
            print("Schema bootstrap: documents tables exist without migration record but do not look like partial legacy bootstrap.")
            return

        print(
            "Schema bootstrap: removing partial documents tables created before Django migrations:",
            ", ".join(existing_document_tables),
        )
        for table_name in DOCUMENTS_BOOTSTRAP_TABLES:
            if table_name not in table_names:
                continue
            cursor.execute(f'DROP TABLE IF EXISTS "{table_name}" CASCADE')


def normalize_legacy_pricing_schema():
    with connection.cursor() as cursor, connection.schema_editor() as schema_editor:
        repaired_any = False

        for model_key, field_names in PRICING_LEGACY_FIELDS.items():
            try:
                model = apps.get_model(*model_key)
            except LookupError:
                continue
            for field_name in field_names:
                repaired_any = _ensure_model_field(cursor, schema_editor, model, field_name) or repaired_any

        if not repaired_any:
            print("Schema bootstrap: no legacy pricing schema repairs needed.")


if __name__ == "__main__":
    cleanup_partial_core_bootstrap()
    cleanup_partial_documents_bootstrap()
    normalize_legacy_pricing_schema()
