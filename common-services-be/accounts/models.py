# accounts/models.py
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.core.cache import cache
from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils import timezone
from django.utils.text import slugify
import os
import uuid
import base64
import hashlib
from cryptography.fernet import Fernet
from dotenv import load_dotenv

load_dotenv()
VERIFICATION_STATUS_CHOICES = [
    ('pending', 'Pending'),
    ('approved', 'Approved'),
    ('rejected', 'Rejected'),
]

class Role(models.Model):
    product = models.ForeignKey(
        'products.Product',
        on_delete=models.CASCADE,
        related_name='roles',
        null=True,
        blank=True,
    )
    code = models.SlugField(max_length=80, blank=True)
    name = models.CharField(max_length=80)
    priority = models.PositiveIntegerField(default=100)
    is_seed = models.BooleanField(default=False)

    class Meta:
        ordering = ['product__sort_order', 'priority', 'name']
        constraints = [
            models.UniqueConstraint(
                fields=['product', 'code'],
                name='accounts_role_product_code_unique',
            )
        ]

    def __str__(self):
        if self.product_id:
            return f"{self.product.slug}:{self.name}"
        return self.name

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = slugify(self.name) or f"role-{uuid.uuid4().hex[:8]}"
        super().save(*args, **kwargs)

    @classmethod
    def get_valid_role_names(cls, use_cache=True):
        """Return a list of all valid role names with optional caching"""
        if not use_cache:
            return list(cls.objects.values_list('name', flat=True).distinct())
        
        cached_roles = cache.get('valid_roles')
        if cached_roles is None:
            cached_roles = list(cls.objects.values_list('name', flat=True).distinct())
            cache.set('valid_roles', cached_roles, 3600)  # Cache for 1 hour
        return cached_roles
    
    @classmethod
    def is_valid_role(cls, role_name, use_cache=True):
        """Check if a role name is valid"""
        return role_name in cls.get_valid_role_names(use_cache=use_cache)

# TODO: After creating/updating/deleting roles
# cache.delete('valid_roles')

class Menu(models.Model):
    product = models.ForeignKey(
        'products.Product',
        on_delete=models.CASCADE,
        related_name='menus',
        null=True,
        blank=True,
    )
    code = models.SlugField(max_length=100, blank=True)
    name = models.CharField(max_length=100)
    url = models.CharField(max_length=200)
    parent = models.ForeignKey('self', on_delete=models.CASCADE, null=True, blank=True, related_name='children')
    order = models.IntegerField(default=0)
    roles = models.ManyToManyField(Role, related_name='menus', blank=True)
    category = models.CharField(max_length=100, blank=True)
    icon = models.CharField(max_length=50, default='circle')
    is_active = models.BooleanField(default=True)
    
    class Meta:
        ordering = ['product__sort_order', 'category', 'order', 'name']
        verbose_name_plural = 'Menus'
        constraints = [
            models.UniqueConstraint(
                fields=['product', 'code'],
                name='accounts_menu_product_code_unique',
            )
        ]
    
    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = slugify(self.name) or f"menu-{uuid.uuid4().hex[:8]}"
        super().save(*args, **kwargs)


class RoleMenu(models.Model):
    role = models.ForeignKey(Role, on_delete=models.CASCADE, related_name='role_menus')
    menu = models.ForeignKey(Menu, on_delete=models.CASCADE, related_name='role_menus')
    is_default_landing = models.BooleanField(default=False)

    class Meta:
        unique_together = ('role', 'menu')
        ordering = ['role__product__sort_order', 'role__priority', 'menu__order', 'menu__name']

    def __str__(self):
        return f"{self.role} -> {self.menu}"

    def clean(self):
        super().clean()
        if self.role.product_id and self.menu.product_id and self.role.product_id != self.menu.product_id:
            raise ValidationError("Role and menu must belong to the same product.")


class ClientAccount(models.Model):
    client_id = models.CharField(max_length=100, unique=True)
    name = models.CharField(max_length=150)
    user_limit = models.PositiveIntegerField(default=4)
    logo_url = models.URLField(blank=True, null=True)
    is_active = models.BooleanField(default=True)
    verification_status = models.CharField(max_length=20, choices=VERIFICATION_STATUS_CHOICES, default='approved')
    verification_note = models.TextField(blank=True, null=True, help_text="Admin notes for verification decisions")
    verified_at = models.DateTimeField(blank=True, null=True, help_text="Timestamp when verification status was last updated")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        if self.verification_status == 'approved' and self.verified_at is None:
            self.verified_at = timezone.now()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} ({self.client_id})"

class CustomUser(AbstractUser):
    middlename = models.CharField(max_length=150, blank=True, null=True)
    client_id = models.CharField(max_length=100, blank=True, null=True)
    company_logo = models.URLField(blank=True, null=True)
    phone = models.CharField(max_length=15, blank=True, null=True)
    mfa_enabled = models.BooleanField(default=False)
    password_last_reset = models.DateTimeField(blank=True, null=True, default=None)
    roles = models.ManyToManyField(Role, related_name='users', blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    referred_by = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='referrals')

    def __str__(self):
        return self.username

    def full_name(self):
        parts = [self.first_name, self.middlename, self.last_name]
        return ' '.join(filter(None, parts))

class LoanOfficerProfile(models.Model):
    VERIFICATION_STATUS_CHOICES = VERIFICATION_STATUS_CHOICES
    
    user = models.OneToOneField(CustomUser, on_delete=models.CASCADE, related_name='loan_officer_profile')
    dre_number = models.CharField(max_length=15, blank=True, null=True)
    dre_expiry = models.DateField(blank=True, null=True)  # You might want this too
    nmls_id = models.CharField(max_length=15, blank=True, null=True)
    business_address = models.CharField(max_length=255, blank=True, null=True)
    company_name = models.CharField(max_length=150, blank=True, null=True)
    referral_code = models.CharField(max_length=255, unique=True, blank=True, null=True)
    verification_status = models.CharField(max_length=20, choices=VERIFICATION_STATUS_CHOICES, default='pending')
    verification_note = models.TextField(blank=True, null=True, help_text="Admin notes for rejection reason or additional comments")
    verified_at = models.DateTimeField(blank=True, null=True, help_text="Timestamp when verification status was last updated")

    def save(self, *args, **kwargs):
        if not self.referral_code:
            self.referral_code = self.generate_referral_code()
        if self.verification_status == 'approved' and self.verified_at is None:
            self.verified_at = timezone.now()
        super().save(*args, **kwargs)
    
    def generate_referral_code(self):
        """Generate an encrypted referral code"""
        unique_id = f"{self.user.id}_{uuid.uuid4().hex[:8]}"
        return self.encrypt_code(unique_id)
    
    @staticmethod
    def get_fernet_key():
        """Generate Fernet key from Django SECRET_KEY"""
        # Hash the Django SECRET_KEY and take first 32 bytes for Fernet
        hashed = hashlib.sha256(settings.SECRET_KEY.encode()).digest()
        return base64.urlsafe_b64encode(hashed)
    
    @staticmethod
    def encrypt_code(data):
        """Encrypt the referral data"""
        key = LoanOfficerProfile.get_fernet_key()
        f = Fernet(key)
        encrypted_data = f.encrypt(data.encode())
        return encrypted_data.decode()
    
    @staticmethod
    def decrypt_code(encrypted_code):
        """Decrypt the referral code to get user ID"""
        try:
            key = LoanOfficerProfile.get_fernet_key()
            f = Fernet(key)
            decrypted_data = f.decrypt(encrypted_code.encode()).decode()
            user_id = decrypted_data.split('_')[0]
            return int(user_id)
        except Exception:
            return None
    
    def get_referral_url(self):
        """Get the full referral URL"""
        base_url = os.getenv('REF_BASE_URL', 'https://dokrunch-frontend-production.up.railway.app')
        return f"{base_url}?ref={self.referral_code}"
    
    def __str__(self):
        return f"Loan Officer: {self.user.full_name()}"

    class Meta:
        verbose_name = "Loan Officer Profile"
        verbose_name_plural = "Loan Officer Profiles"


# class Notification(models.Model):
#     sender = models.ForeignKey(
#         CustomUser,
#         on_delete=models.CASCADE,
#         related_name='sent_notifications',
#     )
#     recipient = models.ForeignKey(
#         CustomUser,
#         on_delete=models.CASCADE,
#         related_name='received_notifications',
#     )
#     message = models.TextField()
#     created_at = models.DateTimeField(auto_now_add=True)
#     is_read = models.BooleanField(default=False)

#     class Meta:
#         ordering = ['-created_at']

#     def __str__(self):
#         return f"Notification to {self.recipient.email}"
class NotificationEvent(models.Model):
    EVENT_CHOICES = [
        ('loan_submitted', "Your loan application has been successfully received. We'll begin processing shortly."),
        ('docs_completed', 'All required documents have been received and are under review.'),
        ('docs_missing', 'We need additional documents or corrections. Please review and upload the requested items.'),
        ('data_processed', 'Your documents have been processed and structured successfully.'),
        ('validation_passed', 'All submitted information is consistent and verified across documents.'),
        ('validation_failed', 'Discrepancies detected across documents. Review required.'),
        ('underwriting_started', 'Your application is now under underwriting review.'),
        ('conditional_approval', 'Your loan is conditionally approved. Please fulfill the listed conditions.'),
        ('conditions_cleared', 'All conditions have been satisfied. Your loan is moving to final approval.'),
        ('loan_approved', 'Congratulations! Your loan has been approved.'),
        ('closing_generated', 'Your closing disclosure is ready. Please review and acknowledge.'),
        ('loan_funded', 'Your loan has been successfully funded.'),
        ('audit_triggered', 'Loan file moved to audit for compliance verification.'),
        ('audit_failed', 'Post-funding discrepancies identified. Action required.'),
    ]

    code = models.CharField(max_length=100, choices=EVENT_CHOICES, unique=True)
    description = models.TextField(blank=True)

    def __str__(self):
        return self.code

class NotificationTemplate(models.Model):
    CHANNEL_CHOICES = [
        ('system', 'In App'),
        ('email', 'Email'),
    ]

    event = models.ForeignKey(NotificationEvent, on_delete=models.CASCADE)
    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES)

    subject = models.CharField(max_length=255, blank=True, null=True)  # for email
    body = models.TextField()

    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.event.code} - {self.channel}"
    

class Notification(models.Model):
    CHANNEL_CHOICES = [
        ('system', 'System'),
        ('email', 'Email'),
    ]

    TYPE_CHOICES = [
        ('event', 'Event'),
        ('broadcast', 'Broadcast'),
        ('manual', 'Manual'),
    ]

    sender = models.ForeignKey(
        CustomUser,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='sent_notifications',
    )

    recipient = models.ForeignKey(
        CustomUser,
        on_delete=models.CASCADE,
        related_name='received_notifications',
    )

    event = models.ForeignKey(NotificationEvent, null=True, blank=True, on_delete=models.SET_NULL)

    message = models.TextField()

    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default='system')
    type = models.CharField(max_length=20, choices=TYPE_CHOICES)

    # Targeting metadata
    role_targets = models.ManyToManyField(
    Role,
    blank=True,
    related_name='notifications'
    )
    client_id = models.CharField(max_length=100, null=True, blank=True)

    # Delivery tracking
    is_sent = models.BooleanField(default=False)
    is_read = models.BooleanField(default=False)
    sent_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
