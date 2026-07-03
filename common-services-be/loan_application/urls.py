from django.urls import path
from . import views

urlpatterns = [
    path('get-loans/', views.get_loans, name='get_loans'),
    path('get-loan/', views.get_loan, name='get_loan'),
    path('generate-loan-xml/', views.generate_loan_xml, name='generate_loan_xml'),
    path('save-form-data/', views.save_form_data, name='save_form_data'),
    path('update-loan-dates/', views.update_loan_dates, name='update_loan_dates'),
    path('trigger-loan-event/', views.trigger_loan_event, name='trigger_loan_event'),
    path('update-lifecycle-stage/', views.update_loan_lifecycle_stage, name='update_loan_lifecycle_stage'),
    path('verify-identities/', views.verify_loan_identities, name='verify_identities'),
    path('archive-loan/', views.archive_loan, name='archive_loan'),
    path('parse-employer-address/', views.parse_employer_address_view, name='parse_employer_address'),
]
