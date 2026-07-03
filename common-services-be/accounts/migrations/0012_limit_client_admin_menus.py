from django.db import migrations


def limit_client_admin_menus(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    Menu = apps.get_model('accounts', 'Menu')

    client_admin = Role.objects.filter(name='client_admin').first()
    if not client_admin:
        return

    allowed_menu_names = [
        'Dashboard',
        'User Management',
        'Preferences',
        'Help & Support',
    ]

    # Remove client_admin from all menus first
    for menu in Menu.objects.all():
        menu.roles.remove(client_admin)

    # Add client_admin only to the allowed menus
    for menu_name in allowed_menu_names:
        menu = Menu.objects.filter(name=menu_name).first()
        if menu:
            menu.roles.add(client_admin)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0011_merge_client_account_verification'),
    ]

    operations = [
        migrations.RunPython(limit_client_admin_menus, migrations.RunPython.noop),
    ]
