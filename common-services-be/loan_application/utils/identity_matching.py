from django.core.exceptions import ObjectDoesNotExist

from ..tasks.loan_processing import IDENTITY_EXTRACTOR_MAP


def normalize_identity_name(value):
    if not value or not isinstance(value, str):
        return ''
    return ' '.join(value.strip().split()).lower()


def _normalize_doc_type_name(name):
    if not name:
        return ''
    return name.lower().replace(' ', '_').replace('-', '_').replace("'", '')


def extract_identity_name(document_type, data):
    if not document_type or not isinstance(data, dict):
        return ''
    normalized = _normalize_doc_type_name(document_type.name)
    extractor = IDENTITY_EXTRACTOR_MAP.get(normalized)
    if not extractor:
        return ''
    try:
        return extractor(data) or ''
    except Exception:
        return ''


def get_candidate_identity_names(uploaded_file, identity_name_by_id):
    candidate_names = set()

    for identity in uploaded_file.identities.all():
        normalized = normalize_identity_name(getattr(identity, 'name', ''))
        if normalized:
            candidate_names.add(normalized)

    loan_data = uploaded_file.loan_data
    if isinstance(loan_data, dict):
        identity_id = loan_data.get('identity_id')
        if identity_id is not None:
            try:
                identity_id = int(identity_id)
            except (TypeError, ValueError):
                identity_id = None
        if identity_id and identity_id in identity_name_by_id:
            candidate_names.add(identity_name_by_id[identity_id])

    if not candidate_names:
        try:
            extracted_data = uploaded_file.extracted.validated_data
        except ObjectDoesNotExist:
            extracted_data = None
        extracted_name = extract_identity_name(uploaded_file.document_type, extracted_data)
        normalized = normalize_identity_name(extracted_name)
        if normalized:
            candidate_names.add(normalized)

    return candidate_names


def get_matching_identity_names(uploaded_file, changed_names, identity_name_by_id):
    if not changed_names:
        return set()
    candidate_names = get_candidate_identity_names(uploaded_file, identity_name_by_id)
    return candidate_names & set(changed_names)


def file_matches_changed_identities(uploaded_file, changed_names, identity_name_by_id):
    return bool(get_matching_identity_names(uploaded_file, changed_names, identity_name_by_id))
