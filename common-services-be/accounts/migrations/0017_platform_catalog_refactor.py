from django.db import migrations, models
import django.db.models.deletion
from django.utils.text import slugify


def populate_role_and_menu_codes(apps, schema_editor):
    Role = apps.get_model("accounts", "Role")
    Menu = apps.get_model("accounts", "Menu")

    for role in Role.objects.all().order_by("id"):
        if not role.code:
            base_code = slugify(role.name) or f"role-{role.id}"
            role.code = base_code
            role.save(update_fields=["code"])

    for menu in Menu.objects.all().order_by("id"):
        if not menu.code:
            base_code = slugify(menu.name) or f"menu-{menu.id}"
            menu.code = base_code
            menu.save(update_fields=["code"])


class Migration(migrations.Migration):
    dependencies = [
        ("products", "0001_initial"),
        ("accounts", "0016_merge_20260324_1816"),
    ]

    operations = [
        migrations.AddField(
            model_name="role",
            name="product",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="roles",
                to="products.product",
            ),
        ),
        migrations.AddField(
            model_name="role",
            name="code",
            field=models.SlugField(blank=True, max_length=80),
        ),
        migrations.AddField(
            model_name="role",
            name="priority",
            field=models.PositiveIntegerField(default=100),
        ),
        migrations.AddField(
            model_name="role",
            name="is_seed",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="menu",
            name="product",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="menus",
                to="products.product",
            ),
        ),
        migrations.AddField(
            model_name="menu",
            name="code",
            field=models.SlugField(blank=True, max_length=100),
        ),
        migrations.AddField(
            model_name="menu",
            name="is_active",
            field=models.BooleanField(default=True),
        ),
        migrations.AlterField(
            model_name="role",
            name="name",
            field=models.CharField(max_length=80),
        ),
        migrations.AlterModelOptions(
            name="role",
            options={"ordering": ["product__sort_order", "priority", "name"]},
        ),
        migrations.AlterModelOptions(
            name="menu",
            options={
                "ordering": ["product__sort_order", "category", "order", "name"],
                "verbose_name_plural": "Menus",
            },
        ),
        migrations.RunPython(populate_role_and_menu_codes, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="role",
            constraint=models.UniqueConstraint(
                fields=("product", "code"),
                name="accounts_role_product_code_unique",
            ),
        ),
        migrations.AddConstraint(
            model_name="menu",
            constraint=models.UniqueConstraint(
                fields=("product", "code"),
                name="accounts_menu_product_code_unique",
            ),
        ),
        migrations.CreateModel(
            name="RoleMenu",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("is_default_landing", models.BooleanField(default=False)),
                (
                    "menu",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="role_menus",
                        to="accounts.menu",
                    ),
                ),
                (
                    "role",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="role_menus",
                        to="accounts.role",
                    ),
                ),
            ],
            options={
                "ordering": ["role__product__sort_order", "role__priority", "menu__order", "menu__name"],
                "unique_together": {("role", "menu")},
            },
        ),
    ]

