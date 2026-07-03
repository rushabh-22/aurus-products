from django.db import migrations, models


def _get_table_column_names(schema_editor, table_name):
    with schema_editor.connection.cursor() as cursor:
        return {
            column.name
            for column in schema_editor.connection.introspection.get_table_description(
                cursor,
                table_name,
            )
        }


def _ensure_pricing_settings_columns(PricingSettings, schema_editor):
    column_names = _get_table_column_names(schema_editor, PricingSettings._meta.db_table)
    for field_name in ("trial_plan", "updated_by"):
        field = PricingSettings._meta.get_field(field_name)
        if field.column in column_names:
            continue
        schema_editor.add_field(PricingSettings, field)
        column_names.add(field.column)


def copy_global_headers_to_catalogs(apps, schema_editor):
    PricingCatalog = apps.get_model("pricing", "PricingCatalog")
    PricingSettings = apps.get_model("pricing", "PricingSettings")
    db_alias = schema_editor.connection.alias

    _ensure_pricing_settings_columns(PricingSettings, schema_editor)
    settings = (
        PricingSettings.objects.using(db_alias)
        .values("manage_plan_header_title", "manage_plan_header_subtitle")
        .first()
    )
    title = "Manage your subscription"
    subtitle = "Choose the plan that fits your team and usage."

    if settings is not None:
        if settings.get("manage_plan_header_title", ""):
            title = settings["manage_plan_header_title"]
        if settings.get("manage_plan_header_subtitle", ""):
            subtitle = settings["manage_plan_header_subtitle"]

    PricingCatalog.objects.using(db_alias).all().update(
        manage_plan_header_title=title,
        manage_plan_header_subtitle=subtitle,
    )


class Migration(migrations.Migration):

    dependencies = [
        ("pricing", "0003_pricing_catalogs_and_matrix"),
    ]

    operations = [
        migrations.AddField(
            model_name="pricingcatalog",
            name="manage_plan_header_subtitle",
            field=models.TextField(
                blank=True,
                default="Choose the plan that fits your team and usage.",
                help_text="Frontend subtitle shown when this catalog is active.",
            ),
        ),
        migrations.AddField(
            model_name="pricingcatalog",
            name="manage_plan_header_title",
            field=models.CharField(
                default="Manage your subscription",
                help_text="Frontend title shown when this catalog is active.",
                max_length=160,
            ),
        ),
        migrations.RunPython(copy_global_headers_to_catalogs, migrations.RunPython.noop),
    ]
