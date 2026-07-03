import re
from typing import Any, Dict, List

from sqlalchemy import Column, ForeignKey, JSON, String, Table
from sqlalchemy.orm import Session, relationship

from app.core.database import Base

# Mirror the Django `documents` catalog so the worker and backend share one
# source of truth for document typing and Azure model selection.
document_type_category = Table(
    'documents_documenttype_categories',
    Base.metadata,
    Column('id', String(36), primary_key=True),
    Column('documenttype_id', String(36), ForeignKey('documents_documenttype.id'), nullable=False),
    Column('documentcategory_id', String(36), ForeignKey('documents_documentcategory.id'), nullable=False)
)

class DocumentCategory(Base):
    __tablename__ = 'documents_documentcategory'
    
    id = Column(String(36), primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    icon = Column(String(50), nullable=False, default='file-alt')
    
    # Relationship to document types
    document_types = relationship(
        "DocumentType",
        secondary=document_type_category,
        back_populates="categories"
    )
    
    def __repr__(self):
        return f"<DocumentCategory(name='{self.name}')>"

class DocumentType(Base):
    __tablename__ = 'documents_documenttype'
    
    id = Column(String(36), primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    model = Column(String(100), nullable=False)
    schema = Column(JSON, nullable=True)
    
    # Relationship to categories
    categories = relationship(
        "DocumentCategory",
        secondary=document_type_category,
        back_populates="document_types"
    )
    
    def __repr__(self):
        return f"<DocumentType(name='{self.name}')>"


BUILTIN_DOCUMENT_TYPE_NAMES = (
    "Other",
    "Purchase Order",
    "Goods Receipt Note",
    "Bill of Lading",
    "Bank Check",
    "Bank Statement",
    "Paystub",
    "Contract",
    "Driver's License",
    "Passport",
    "Identification Card",
    "Residency Permit",
    "Social Security Card",
    "Military ID",
    "Invoice",
    "Receipt",
    "US Tax Form W-2",
    "US Tax Form W-4",
    "US Tax Form 1040",
    "Loan Mortgage Statement",
)

DOCUMENT_TYPE_ALIASES = {
    "drivers license": "Driver's License",
    "driver license": "Driver's License",
    "pay stub": "Paystub",
    "pay stubs": "Paystub",
    "w2": "US Tax Form W-2",
    "w 2": "US Tax Form W-2",
    "us tax form w2": "US Tax Form W-2",
    "w4": "US Tax Form W-4",
    "w 4": "US Tax Form W-4",
    "us tax form w4": "US Tax Form W-4",
    "1040": "US Tax Form 1040",
    "tax form 1040": "US Tax Form 1040",
    "mortgage statement": "Loan Mortgage Statement",
    "loan mortgage statements": "Loan Mortgage Statement",
    "purchase order": "Purchase Order",
    "po": "Purchase Order",
    "invoice": "Invoice",
    "invoices": "Invoice",
    "inv": "Invoice",
    "goods receipt note": "Goods Receipt Note",
    "goods receipt notes": "Goods Receipt Note",
    "goods receipt": "Goods Receipt Note",
    "goods received note": "Goods Receipt Note",
    "goods received notes": "Goods Receipt Note",
    "goods received": "Goods Receipt Note",
    "grn": "Goods Receipt Note",
    "bill of lading": "Bill of Lading",
    "bill of ladings": "Bill of Lading",
    "billoflading": "Bill of Lading",
    "bol": "Bill of Lading",
}


def normalize_document_type_label(value: str) -> str:
    if not value:
        return ""
    normalized = re.sub(r"[^a-z0-9]+", " ", str(value).strip().lower())
    return " ".join(normalized.split())


def compact_document_type_label(value: str) -> str:
    return normalize_document_type_label(value).replace(" ", "")


def resolve_builtin_document_type_name(name: str) -> str:
    normalized_label = normalize_document_type_label(name)
    if not normalized_label:
        return ""

    alias_target = DOCUMENT_TYPE_ALIASES.get(normalized_label)
    if alias_target:
        return alias_target

    compact_label = compact_document_type_label(name)
    for candidate in BUILTIN_DOCUMENT_TYPE_NAMES:
        if normalize_document_type_label(candidate) == normalized_label:
            return candidate
        if compact_document_type_label(candidate) == compact_label:
            return candidate
    return ""


def _merge_document_type_names(names: List[str]) -> List[str]:
    merged = []
    seen = set()
    for candidate in list(names or []) + list(BUILTIN_DOCUMENT_TYPE_NAMES):
        normalized = normalize_document_type_label(candidate)
        if not normalized or normalized in seen:
            continue
        merged.append(str(candidate).strip())
        seen.add(normalized)
    return merged


def resolve_document_type_by_name(db: Session, name: str) -> DocumentType:
    normalized_name = str(name or "").strip()
    if not normalized_name:
        return None

    direct = db.query(DocumentType).filter(DocumentType.name == normalized_name).first()
    if direct:
        return direct

    case_insensitive = db.query(DocumentType).filter(DocumentType.name.ilike(normalized_name)).first()
    if case_insensitive:
        return case_insensitive

    normalized_label = normalize_document_type_label(normalized_name)
    compact_label = compact_document_type_label(normalized_name)
    alias_target = resolve_builtin_document_type_name(normalized_name)

    for candidate in db.query(DocumentType).all():
        if normalize_document_type_label(candidate.name) == normalized_label:
            return candidate
        if compact_document_type_label(candidate.name) == compact_label:
            return candidate
        if alias_target and candidate.name.lower() == alias_target.lower():
            return candidate

    if alias_target:
        alias_match = db.query(DocumentType).filter(DocumentType.name.ilike(alias_target)).first()
        if alias_match:
            return alias_match
        return DocumentType(
            id=f"builtin:{compact_document_type_label(alias_target)}",
            name=alias_target,
            model="",
        )

    return None

# Service functions to interact with the models
def get_doc_types(db: Session) -> str:
    """
    Returns:
        str: A formatted string with names of document types from the database.
        This matches your original Django function exactly.
    """
    # Fetch all document types from the database
    document_types = db.query(DocumentType).all()

    # Extract the names and create a JSON-compatible string representation
    type_names = _merge_document_type_names([doc_type.name for doc_type in document_types])
    type_names_str = str(type_names).replace("'", '"')
    
    return type_names_str

def get_doc_types_list(db: Session) -> List[str]:
    """
    Returns:
        List[str]: List of document type names
    """
    document_types = db.query(DocumentType).all()
    return _merge_document_type_names([doc_type.name for doc_type in document_types])

def get_doc_types_with_details(db: Session) -> List[Dict[str, Any]]:
    """
    Returns:
        List[Dict]: List of document types with full details including categories
    """
    document_types = db.query(DocumentType).all()
    
    result = []
    for doc_type in document_types:
        # Load categories for this document type
        categories = [
            {
                "id": category.id,
                "name": category.name,
                "icon": category.icon
            }
            for category in doc_type.categories
        ]
        
        result.append({
            "id": doc_type.id,
            "name": doc_type.name,
            "model": doc_type.model,
            "schema": doc_type.schema,
            "categories": categories
        })
    
    return result

def get_doc_type_by_name(db: Session, name: str) -> DocumentType:
    """
    Get a specific document type by name
    """
    return db.query(DocumentType).filter(DocumentType.name == name).first()

def get_doc_types_by_category(db: Session, category_name: str) -> List[DocumentType]:
    """
    Get all document types belonging to a specific category
    """
    return (
        db.query(DocumentType)
        .join(DocumentType.categories)
        .filter(DocumentCategory.name == category_name)
        .all()
    )

def get_all_categories(db: Session) -> List[Dict[str, Any]]:
    """
    Get all document categories with their document types
    """
    categories = db.query(DocumentCategory).all()
    
    result = []
    for category in categories:
        doc_types = [
            {
                "id": doc_type.id,
                "name": doc_type.name,
                "model": doc_type.model
            }
            for doc_type in category.document_types
        ]
        
        result.append({
            "id": category.id,
            "name": category.name,
            "icon": category.icon,
            "document_types": doc_types
        })
    
    return result

def get_doc_type_schema(db: Session, doc_type_name: str) -> Dict[str, Any]:
    """
    Get the schema for a specific document type
    """
    doc_type = db.query(DocumentType).filter(DocumentType.name == doc_type_name).first()
    if doc_type:
        return {
            "name": doc_type.name,
            "model": doc_type.model,
            "schema": doc_type.schema
        }
    return None
