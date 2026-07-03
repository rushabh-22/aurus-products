import json
from decimal import Decimal
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase
from django.test import TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from accounts.models import Role
from loan_application.models import LoanApplication, LoanAppFormData, LoanAppPageStatus
from loan_application.utils.update_identities import process_identities_and_update_borrower_info
from loan_application.views import save_form_data


class _DummyFormData:
    def __init__(self, borrower_info_data):
        self.borrower_info_data = borrower_info_data
        self.saved_update_fields = None

    def save(self, update_fields=None):
        self.saved_update_fields = update_fields


class ProcessIdentitiesBorrowerInfoTests(SimpleTestCase):
    def test_revalidation_preserves_existing_saved_borrower_values(self):
        form_data = _DummyFormData({
            'fullName': 'John A Smith',
            'alternateNames': ['Johnny Smith'],
            'coBorrowerNames': ['Jane Smith'],
            'address': '123 Main St',
            'city': 'Dallas',
            'typeOfCredit': 'Joint',
            'numberOfBorrowers': 2,
        })
        loan = SimpleNamespace(form_data=form_data)

        process_identities_and_update_borrower_info(loan, [
            {'name': 'John A Smith', 'role': 'primary_borrower'},
            {'name': 'Jane Smith', 'role': 'co_borrower1'},
        ])

        self.assertEqual(form_data.borrower_info_data['fullName'], 'John A Smith')
        self.assertEqual(form_data.borrower_info_data['alternateNames'], ['Johnny Smith'])
        self.assertEqual(form_data.borrower_info_data['coBorrowerNames'], ['Jane Smith'])
        self.assertEqual(form_data.borrower_info_data['address'], '123 Main St')
        self.assertEqual(form_data.borrower_info_data['city'], 'Dallas')
        self.assertEqual(form_data.saved_update_fields, ['borrower_info_data', 'updated_at'])

    def test_revalidation_does_not_clear_saved_name_fields_when_no_matching_roles_returned(self):
        form_data = _DummyFormData({
            'fullName': 'John A Smith',
            'alternateNames': ['John Smith'],
            'coBorrowerNames': ['Jane Smith'],
            'typeOfCredit': 'Joint',
            'numberOfBorrowers': 2,
        })
        loan = SimpleNamespace(form_data=form_data)

        process_identities_and_update_borrower_info(loan, [
            {'name': 'John A Smith', 'role': 'unknown'},
        ])

        self.assertEqual(form_data.borrower_info_data['fullName'], 'John A Smith')
        self.assertEqual(form_data.borrower_info_data['alternateNames'], ['John Smith'])
        self.assertEqual(form_data.borrower_info_data['coBorrowerNames'], ['Jane Smith'])
        self.assertEqual(form_data.borrower_info_data['typeOfCredit'], 'Joint')
        self.assertEqual(form_data.borrower_info_data['numberOfBorrowers'], 2)


class SaveFormDataValidationLockTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        role = Role.objects.create(name='loan_applicant')
        self.user = get_user_model().objects.create_user(
            username='borrower-lock-test',
            password='test-pass-123',
        )
        self.user.roles.add(role)

        self.loan = LoanApplication.objects.create(
            loan_id='LOCK-TEST-1',
            amount=Decimal('250000.00'),
            user=self.user,
        )
        LoanAppFormData.objects.create(loan_application=self.loan)
        LoanAppPageStatus.objects.create(
            loan_application=self.loan,
            page_statuses={
                'document-upload': 'Completed',
                'borrower-info': 'In Progress',
                'validationLocks': {
                    'dob': {
                        'role:primary_borrower': True,
                        'John Smith': True,
                    }
                },
                'identityValidationRevision': 'old-revision',
                'identityValidationReadyFiles': {
                    '1': 'completed::pending:2026-03-01T00:00:00Z',
                },
            },
        )

    def test_save_form_data_respects_explicit_validation_lock_reset(self):
        request = self.factory.post('/save-form-data/', {
            'loan_id': self.loan.loan_id,
            'form_data': json.dumps({'borrower-info': {}}),
            'page_statuses': json.dumps({
                'document-upload': 'Completed',
                'borrower-info': 'In Progress',
                'validationLocks': {},
                'identityValidationRevision': 'new-revision',
                'identityValidationReadyFiles': {
                    '2': 'completed::approved:2026-03-02T00:00:00Z',
                },
            }),
            'identities': [],
            'files': [],
        }, format='json')
        force_authenticate(request, user=self.user)

        response = save_form_data(request)

        self.assertEqual(response.status_code, 200)

        self.loan.page_statuses.refresh_from_db()
        self.assertEqual(self.loan.page_statuses.page_statuses.get('validationLocks'), {})
        self.assertEqual(
            self.loan.page_statuses.page_statuses.get('identityValidationReadyFiles'),
            {'2': 'completed::approved:2026-03-02T00:00:00Z'},
        )

    def test_save_form_data_merges_partial_validation_lock_updates(self):
        request = self.factory.post('/save-form-data/', {
            'loan_id': self.loan.loan_id,
            'form_data': json.dumps({'borrower-info': {}}),
            'page_statuses': json.dumps({
                'document-upload': 'Completed',
                'borrower-info': 'In Progress',
                'validationLocks': {
                    'address': {
                        'role:co_borrower1': True,
                    }
                },
            }),
            'identities': [],
            'files': [],
        }, format='json')
        force_authenticate(request, user=self.user)

        response = save_form_data(request)

        self.assertEqual(response.status_code, 200)

        self.loan.page_statuses.refresh_from_db()
        self.assertEqual(
            self.loan.page_statuses.page_statuses.get('validationLocks'),
            {
                'dob': {
                    'role:primary_borrower': True,
                    'John Smith': True,
                },
                'address': {
                    'role:co_borrower1': True,
                },
            },
        )

    def test_save_form_data_replaces_section_locks_when_borrowers_are_removed(self):
        self.loan.page_statuses.page_statuses = {
            'document-upload': 'Completed',
            'borrower-info': 'In Progress',
            'validationLocks': {
                'address': {
                    'role:primary_borrower': True,
                    'role:co_borrower1': True,
                    'role:co_borrower2': True,
                },
                'dob': {
                    'role:primary_borrower': True,
                },
            },
        }
        self.loan.page_statuses.save(update_fields=['page_statuses'])

        request = self.factory.post('/save-form-data/', {
            'loan_id': self.loan.loan_id,
            'form_data': json.dumps({'borrower-info': {}}),
            'page_statuses': json.dumps({
                'document-upload': 'Completed',
                'borrower-info': 'In Progress',
                'validationLocks': {
                    'address': {
                        'role:primary_borrower': True,
                        'role:co_borrower1': True,
                    },
                },
            }),
            'identities': [],
            'files': [],
        }, format='json')
        force_authenticate(request, user=self.user)

        response = save_form_data(request)

        self.assertEqual(response.status_code, 200)

        self.loan.page_statuses.refresh_from_db()
        self.assertEqual(
            self.loan.page_statuses.page_statuses.get('validationLocks'),
            {
                'address': {
                    'role:primary_borrower': True,
                    'role:co_borrower1': True,
                },
                'dob': {
                    'role:primary_borrower': True,
                },
            },
        )
