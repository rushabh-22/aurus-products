from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('pricing', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='pricingplan',
            name='plan_features',
            field=models.JSONField(blank=True, default=list, help_text='Plan-specific feature entries. Use type=count or text and provide value.'),
        ),
    ]
