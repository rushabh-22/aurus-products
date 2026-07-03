from django.db import migrations


def remove_dashboard_from_loan_officer(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    Menu = apps.get_model('accounts', 'Menu')

    role = Role.objects.filter(name='loan_officer').first()
    if not role:
        return

    dashboard_menu = Menu.objects.filter(name='Dashboard').first()
    if not dashboard_menu:
        return

    dashboard_menu.roles.remove(role)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0008_add_staff_roles_and_menus'),
    ]

    operations = [
        migrations.RunPython(remove_dashboard_from_loan_officer, migrations.RunPython.noop),
    ]
