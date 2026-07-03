from django.db import migrations


def assign_admin_menu_roles(apps, schema_editor):
    Role = apps.get_model('accounts', 'Role')
    Menu = apps.get_model('accounts', 'Menu')

    role_names = ['client_admin', 'dokrunch_admin']
    roles = [Role.objects.filter(name=role_name).first() for role_name in role_names]
    roles = [role for role in roles if role]
    if not roles:
        return

    menu_names = [
        'Dashboard',
        'Loan Queue',
        'Document Vault',
        'Document Verification',
        'Data Reconciliation',
        'Share Invites',
        'Cortus Config',
        'Preferences',
        'Help & Support',
    ]

    for menu_name in menu_names:
        menu = Menu.objects.filter(name=menu_name).first()
        if not menu:
            continue
        for role in roles:
            menu.roles.add(role)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0004_allow_user_delete_company_fk'),
    ]

    operations = [
        migrations.RunPython(assign_admin_menu_roles, migrations.RunPython.noop),
    ]
