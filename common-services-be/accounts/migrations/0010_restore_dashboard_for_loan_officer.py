from django.db import migrations


def restore_dashboard_for_loan_officer(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    Menu = apps.get_model('accounts', 'Menu')

    role = Role.objects.filter(name='loan_officer').first()
    if not role:
        return

    dashboard_menu = Menu.objects.filter(name='Dashboard').first()
    if not dashboard_menu:
        return

    dashboard_menu.roles.add(role)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0009_remove_dashboard_from_loan_officer'),
    ]

    operations = [
        migrations.RunPython(restore_dashboard_for_loan_officer, migrations.RunPython.noop),
    ]
